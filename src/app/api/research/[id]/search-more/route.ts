import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { searchMoreSchema } from "@/lib/validation/research";
import { openAlex } from "@/lib/sources/openalex";
import { core } from "@/lib/sources/core";
import { upsertPapers } from "@/lib/research/papers";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 30;

/** Extra search during curation (no AI): OpenAlex results, with CORE full text where found. */
export const POST = withUser<{ id: string }>(async ({ req, supabase, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  const { query } = await parseBody(req, searchMoreSchema);
  let recs = await openAlex().search(query, { yearFrom: col.year_from, yearTo: col.year_to, perPage: 25 });
  const ft = await core().fullTextByDois(recs.map((r) => r.doi).filter((d): d is string => Boolean(d)));
  recs = recs.map((r) => {
    const f = r.doi ? ft.get(r.doi) : undefined;
    return f ? { ...r, hasFulltext: true, fulltext: f.fulltext, coreId: f.coreId } : r;
  });
  const rows = await upsertPapers(createAdminClient(), recs);
  const { data: inCol } = await supabase.from("collection_papers").select("paper_id, status").eq("collection_id", id);
  const status = new Map(((inCol ?? []) as { paper_id: string | null; status: string }[]).map((r) => [r.paper_id, r.status]));
  return json({
    results: rows.map((p) => ({
      id: p.id,
      title: p.title,
      authors: p.authors,
      year: p.year,
      venue: p.venue,
      cited_by_count: p.cited_by_count,
      has_fulltext: p.has_fulltext,
      abstract: (p.abstract ?? "").slice(0, 600),
      inCollection: status.get(p.id) ?? null,
    })),
  });
});
