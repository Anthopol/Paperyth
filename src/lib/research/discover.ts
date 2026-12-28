import "server-only";
import type { PaperRecord, PaperSource } from "@/lib/sources/types";
import { cornerstoneIds, snowballCounts } from "./rank";

export const MAX_CANDIDATES = 100;

/**
 * Runs the plan's queries against OpenAlex (+ CORE for full text), merges and
 * trims to ≤100 candidates (papers matched by several queries first), and
 * finds snowball cornerstones (works cited by ≥3 candidates).
 */
export async function discover(
  sources: {
    openalex: PaperSource;
    core: PaperSource & { fullTextByDois(dois: string[]): Promise<Map<string, PaperRecord>> };
  },
  input: { queries: string[]; yearFrom?: number | null; yearTo?: number | null },
): Promise<{ candidates: PaperRecord[]; cornerstoneCounts: Record<string, number> }> {
  const filters = { yearFrom: input.yearFrom, yearTo: input.yearTo, perPage: 100 };
  // Each query runs twice: as is, and limited to open-access works, so the pool is rich in papers
  // whose full text can be read. Both runs happen at the same time.
  const results = await Promise.allSettled([
    ...input.queries.map((q) => sources.openalex.search(q, filters)),
    ...input.queries.map((q) => sources.openalex.search(q, { ...filters, perPage: 50, openAccessOnly: true })),
  ]);
  const hits = new Map<string, { rec: PaperRecord; n: number }>();
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const rec of r.value) {
      const key = rec.openalexId ?? rec.doi ?? rec.title.toLowerCase();
      const cur = hits.get(key);
      if (cur) cur.n++;
      else hits.set(key, { rec, n: 1 });
    }
  }
  if (!hits.size && results.every((r) => r.status === "rejected")) {
    throw new Error("OpenAlex search failed for every query");
  }

  let candidates = [...hits.values()]
    .sort((a, b) => b.n - a.n || b.rec.citedByCount - a.rec.citedByCount)
    .slice(0, MAX_CANDIDATES - 10)
    .map((h) => h.rec);

  // CORE: full text for candidates with DOIs, plus a few extra full-text papers for the first queries.
  const dois = candidates.map((c) => c.doi).filter((d): d is string => Boolean(d));
  const [ft, extra] = await Promise.all([
    sources.core.fullTextByDois(dois).catch(() => new Map<string, PaperRecord>()),
    Promise.allSettled(input.queries.slice(0, 2).map((q) => sources.core.search(q, { ...filters, perPage: 10 }))),
  ]);
  candidates = candidates.map((c) => {
    const f = c.doi ? ft.get(c.doi) : undefined;
    if (!f) return c;
    // CORE may hold the text itself, or a PDF link where OpenAlex had none.
    return { ...c, hasFulltext: c.hasFulltext || f.hasFulltext, fulltext: f.fulltext ?? c.fulltext, oaUrl: c.oaUrl ?? f.oaUrl, coreId: f.coreId };
  });
  const known = new Set(candidates.map((c) => c.doi).filter(Boolean));
  for (const r of extra) {
    if (r.status !== "fulfilled") continue;
    for (const rec of r.value) {
      if (candidates.length >= MAX_CANDIDATES - 5) break;
      if ((rec.hasFulltext || rec.oaUrl) && rec.abstract && !(rec.doi && known.has(rec.doi))) {
        candidates.push(rec);
        if (rec.doi) known.add(rec.doi);
      }
    }
  }

  // Snowball: works cited by ≥3 candidates. Fetch the ones we don't have yet.
  const counts = snowballCounts(candidates);
  const corner = cornerstoneIds(counts);
  const have = new Set(candidates.map((c) => c.openalexId).filter(Boolean));
  const missing = corner.filter((id) => !have.has(id)).slice(0, 8);
  if (missing.length) {
    try {
      const fetched = await sources.openalex.getByIds(missing);
      candidates.push(...fetched.slice(0, MAX_CANDIDATES - candidates.length));
    } catch {
      // best-effort
    }
  }
  const cornerstoneCounts: Record<string, number> = {};
  for (const id of corner) cornerstoneCounts[id] = counts.get(id)!;
  return { candidates: candidates.slice(0, MAX_CANDIDATES), cornerstoneCounts };
}
