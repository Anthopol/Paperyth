/**
 * Ranking for the discovery step (pure, no I/O — fully unit tested).
 *
 * score = 0.6·similarity + 0.25·citations (log, normalised) + 0.15·full-text bonus
 * Then the hybrid source rule (ARCHITECTURE.md):
 *  1. target N by length
 *  2. fill with full-text papers in the date range, best first
 *  3. only if short of N, add abstract-only papers, best first
 *  4. era mix: ≥ ~25% foundational (older or highly cited) when wanted and the range allows
 *  5. snowball: papers cited by ≥3 candidates are cornerstones (count toward N)
 */

export type Length = "short" | "medium" | "long";

export const TARGET: Record<Length, number> = { short: 7, medium: 11, long: 18 };
export const SNOWBALL_MIN_CITES = 3;

export type Candidate = {
  id: string;
  openalexId: string | null;
  title: string;
  year: number | null;
  citedByCount: number;
  hasFulltext: boolean;
  referencedWorks: string[];
  /** cosine similarity to the research intent, 0..1 */
  similarity: number;
};

export type Ranked = {
  id: string;
  score: number;
  reason: string;
  isCornerstone: boolean;
  isAbstractOnly: boolean;
  isFoundational: boolean;
};

export type RankOptions = {
  length: Length;
  yearFrom?: number | null;
  yearTo?: number | null;
  includeFoundational?: boolean;
  /** openalex ids cited by ≥3 candidates (from snowballCounts) */
  cornerstoneCounts?: Map<string, number>;
};

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

const STOP = new Set("the a an of and or in on for to with by from at as is are was were be this that these those its their into how why what".split(" "));
function words(s: string) {
  return s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

/** Fallback similarity when browser embeddings aren't available: word overlap (0..1). */
export function lexicalSimilarity(intent: string, text: string): number {
  const a = new Set(words(intent));
  if (!a.size) return 0;
  const b = new Set(words(text));
  let hit = 0;
  for (const w of a) if (b.has(w)) hit++;
  return Math.min(1, hit / Math.max(3, a.size * 0.6));
}

/** Counts how many candidates cite each work. */
export function snowballCounts(candidates: Pick<Candidate, "referencedWorks">[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of candidates) for (const w of new Set(c.referencedWorks)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return counts;
}

export function cornerstoneIds(counts: Map<string, number>, min = SNOWBALL_MIN_CITES): string[] {
  return [...counts.entries()].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export function inRange(year: number | null, from?: number | null, to?: number | null) {
  if (year === null) return !from && !to;
  if (from && year < from) return false;
  if (to && year > to) return false;
  return true;
}

export function scoreCandidate(c: Candidate, maxLogCites: number): number {
  const cites = maxLogCites > 0 ? Math.log1p(c.citedByCount) / maxLogCites : 0;
  return 0.6 * Math.max(0, c.similarity) + 0.25 * cites + 0.15 * (c.hasFulltext ? 1 : 0);
}

function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function rankCandidates(all: Candidate[], o: RankOptions): Ranked[] {
  const N = TARGET[o.length];
  const pool = all.filter((c) => inRange(c.year, o.yearFrom, o.yearTo));
  if (!pool.length) return [];

  const maxLog = Math.max(...pool.map((c) => Math.log1p(c.citedByCount)), 0);
  const scored = pool.map((c) => ({ c, score: scoreCandidate(c, maxLog) })).sort((a, b) => b.score - a.score);

  // Foundational: clearly older than the pool, or in the top fifth by citations.
  const years = pool.map((c) => c.year).filter((y): y is number => y !== null);
  const medYear = median(years);
  const citeCut = [...pool.map((c) => c.citedByCount)].sort((a, b) => b - a)[Math.max(0, Math.floor(pool.length * 0.2) - 1)] ?? Infinity;
  const isFoundational = (c: Candidate) =>
    (c.year !== null && medYear > 0 && c.year <= medYear - 10) || (c.citedByCount >= citeCut && c.citedByCount >= 50);

  const counts = o.cornerstoneCounts ?? new Map<string, number>();
  const isCornerstone = (c: Candidate) => Boolean(c.openalexId && (counts.get(c.openalexId) ?? 0) >= SNOWBALL_MIN_CITES);

  const chosen = new Map<string, { c: Candidate; score: number }>();
  const add = (x: { c: Candidate; score: number }) => {
    if (chosen.size < N && !chosen.has(x.c.id)) chosen.set(x.c.id, x);
  };

  // 5. cornerstones first (capped so they don't crowd everything out)
  const cornerCap = Math.max(1, Math.ceil(N * 0.3));
  scored.filter((x) => isCornerstone(x.c)).slice(0, cornerCap).forEach(add);
  // 2. full text first
  scored.filter((x) => x.c.hasFulltext).forEach(add);
  // 3. abstract-only only to fill the gap
  scored.filter((x) => !x.c.hasFulltext).forEach(add);

  // 4. era mix
  if (o.includeFoundational !== false) {
    const want = Math.ceil(N * 0.25);
    let have = [...chosen.values()].filter((x) => isFoundational(x.c)).length;
    const spare = scored
      .filter((x) => !chosen.has(x.c.id) && isFoundational(x.c))
      .sort((a, b) => Number(b.c.hasFulltext) - Number(a.c.hasFulltext) || b.score - a.score);
    while (have < want && spare.length) {
      const victims = [...chosen.values()]
        .filter((x) => !isFoundational(x.c) && !isCornerstone(x.c))
        .sort((a, b) => a.score - b.score);
      const victim = victims[0];
      if (!victim) break;
      const incoming = spare.shift()!;
      // Never swap a full-text paper out for an abstract-only one while a full-text option remains.
      if (!incoming.c.hasFulltext && victim.c.hasFulltext && spare.some((s) => s.c.hasFulltext)) continue;
      chosen.delete(victim.c.id);
      chosen.set(incoming.c.id, incoming);
      have++;
    }
  }

  return [...chosen.values()]
    .sort((a, b) => Number(isCornerstone(b.c)) - Number(isCornerstone(a.c)) || b.score - a.score)
    .map(({ c, score }) => ({
      id: c.id,
      score: Number(score.toFixed(4)),
      isCornerstone: isCornerstone(c),
      isAbstractOnly: !c.hasFulltext,
      isFoundational: isFoundational(c),
      reason: reasonFor(c, { cornerstone: isCornerstone(c), foundational: isFoundational(c), citedBy: c.openalexId ? counts.get(c.openalexId) : undefined }),
    }));
}

export function reasonFor(c: Candidate, f: { cornerstone: boolean; foundational: boolean; citedBy?: number }): string {
  const bits: string[] = [];
  if (f.cornerstone) bits.push(`Cornerstone: cited by ${f.citedBy} of the other candidates`);
  if (c.similarity >= 0.6) bits.push("Very close to your idea");
  else if (c.similarity >= 0.4) bits.push("Close to your idea");
  else if (!f.cornerstone) bits.push("Related angle on your idea");
  if (f.foundational && !f.cornerstone) bits.push(c.year ? `foundational work (${c.year})` : "foundational work");
  if (c.citedByCount >= 100) bits.push(`widely cited (${c.citedByCount})`);
  bits.push(c.hasFulltext ? "open access: full text" : "abstract only");
  const s = bits.join(" · ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
