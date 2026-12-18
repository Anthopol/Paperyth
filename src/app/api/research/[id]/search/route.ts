import { json, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { runStep } from "@/lib/research/step";
import { discover } from "@/lib/research/discover";
import { upsertPapers } from "@/lib/research/papers";
import { openAlex } from "@/lib/sources/openalex";
import { core } from "@/lib/sources/core";
import { createAdminClient } from "@/lib/supabase/admin";
import { HttpError } from "@/lib/errors";

export const maxDuration = 60;

/** Searches OpenAlex + CORE, caches papers, returns ≤100 candidates for the browser to embed. */
export const POST = withUser<{ id: string }>(async ({ supabase, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  if (!col.plan) throw new HttpError(409, "plan_missing", "Make the search plan first");

  const out = await runStep(supabase, id, "search", async () => {
    const { candidates, cornerstoneCounts } = await discover(
      { openalex: openAlex(), core: core() },
      { queries: col.plan!.queries, yearFrom: col.year_from, yearTo: col.year_to },
    );
    const rows = await upsertPapers(createAdminClient(), candidates);
    const result = rows.map((p) => ({
      id: p.id,
      title: p.title,
      abstract: (p.abstract ?? "").slice(0, 1500),
      year: p.year,
    }));
    return {
      result: { candidates: result, cornerstones: Object.keys(cornerstoneCounts).length },
      detail: `${rows.length} candidates · ${rows.filter((r) => r.has_fulltext).length} with full text`,
      data: { candidateIds: rows.map((r) => r.id), cornerstoneCounts },
    };
  });
  return json(out);
});

/** Candidate texts for the browser to embed again after a reload (resume before rank). */
export const GET = withUser<{ id: string }>(async ({ supabase, params }) => {
  const id = parseParams(params.id, uuid);
  await loadCollection(supabase, id);
  const { data: job } = await supabase.from("jobs").select("steps").eq("collection_id", id).maybeSingle();
  const ids = ((job as { steps?: { name: string; data?: { candidateIds?: string[] } }[] } | null)?.steps ?? []).find((s) => s.name === "search")?.data?.candidateIds ?? [];
  if (!ids.length) return json({ candidates: [] });
  const { data } = await supabase.from("papers").select("id, title, abstract, year").in("id", ids);
  const candidates = ((data ?? []) as { id: string; title: string; abstract: string | null; year: number | null }[]).map((p) => ({
    ...p,
    abstract: (p.abstract ?? "").slice(0, 1500),
  }));
  return json({ candidates });
});
