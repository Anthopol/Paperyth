import { likelyReadablePdf } from "@/lib/research/fulltext";
import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { getJob, stepData, updateStep } from "@/lib/research/jobs";
import { runStep } from "@/lib/research/step";
import { rankBodySchema } from "@/lib/validation/research";
import { cosine, lexicalSimilarity, rankCandidates, type Candidate } from "@/lib/research/rank";
import { PAPER_PUBLIC_COLUMNS, type PaperRow } from "@/lib/research/papers";
import { createAdminClient } from "@/lib/supabase/admin";
import { HttpError } from "@/lib/errors";

export const maxDuration = 60;

/**
 * Scores candidates with the browser-computed embeddings (falls back to word
 * overlap), applies the hybrid source rule, era mix and snowball, and saves the
 * proposed set (aliases P1…Pn) with a reason for each paper.
 */
export const POST = withUser<{ id: string }>(async ({ req, supabase, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  const body = await parseBody(req, rankBodySchema);
  const job = await getJob(supabase, id);
  const search = stepData<{ candidateIds: string[]; cornerstoneCounts: Record<string, number> }>(job?.steps, "search");
  if (!search?.candidateIds?.length) throw new HttpError(409, "search_missing", "Run the search first");

  const admin = createAdminClient();
  const ranked = await runStep(supabase, id, "rank", async () => {
    const { data } = await admin.from("papers").select(PAPER_PUBLIC_COLUMNS).in("id", search.candidateIds);
    const papers = (data ?? []) as PaperRow[];

    if (body.embeddings) {
      const rows = Object.entries(body.embeddings)
        .filter(([pid]) => search.candidateIds.includes(pid))
        .map(([pid, e]) => ({ id: pid, embedding: JSON.stringify(e) }));
      if (rows.length) await admin.rpc("set_paper_embeddings", { p_rows: rows });
    }

    const intentText = [col.topic, col.thesis ?? "", ...(col.plan?.concepts ?? []), ...(col.plan?.academic_terms ?? [])].join(" ");
    const candidates: Candidate[] = papers.map((p) => {
      const e = body.embeddings?.[p.id];
      const similarity = body.intentEmbedding && e ? cosine(body.intentEmbedding, e) : lexicalSimilarity(intentText, `${p.title} ${p.abstract ?? ""}`);
      return {
        id: p.id,
        openalexId: p.openalex_id,
        title: p.title,
        year: p.year,
        citedByCount: p.cited_by_count,
        // Open access counts as full text: its PDF is read when the notes are written.
        hasFulltext: p.has_fulltext || likelyReadablePdf(p.oa_url),
        referencedWorks: p.referenced_works ?? [],
        similarity,
      };
    });
    const ranked = rankCandidates(candidates, {
      length: col.length,
      yearFrom: col.year_from,
      yearTo: col.year_to,
      includeFoundational: col.plan?.include_foundational ?? true,
      cornerstoneCounts: new Map(Object.entries(search.cornerstoneCounts ?? {})),
    });

    // Idempotent: replace previous search proposals, keep uploads and anything added by hand.
    await supabase.from("collection_papers").delete().eq("collection_id", id).not("paper_id", "is", null).in("status", ["proposed", "removed"]);
    const { data: keptRows } = await supabase.from("collection_papers").select("alias, paper_id").eq("collection_id", id);
    const kept = (keptRows ?? []) as { alias: string; paper_id: string | null }[];
    const used = new Set(kept.map((k) => k.paper_id));
    let n = kept.reduce((m, k) => Math.max(m, Number(k.alias.slice(1)) || 0), 0);
    const rows = ranked
      .filter((r) => !used.has(r.id))
      .map((r) => ({
        collection_id: id,
        paper_id: r.id,
        alias: `P${++n}`,
        status: "proposed",
        reason: r.reason,
        score: r.score,
        is_cornerstone: r.isCornerstone,
        is_abstract_only: r.isAbstractOnly,
      }));
    if (rows.length) {
      const { error } = await supabase.from("collection_papers").insert(rows);
      if (error) throw error;
    }
    await supabase.from("collections").update({ status: "curating" }).eq("id", id);
    return {
      result: ranked,
      detail: `${ranked.length} proposed · ${ranked.filter((r) => !r.isAbstractOnly).length} full text · ${ranked.filter((r) => r.isCornerstone).length} cornerstones`,
    };
  });
  await updateStep(supabase, id, "curate", { status: "waiting", detail: "Your choice: keep or remove papers" });
  return json({ proposed: ranked.length });
});
