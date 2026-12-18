import { describe, expect, it } from "vitest";
import { rankCandidates, snowballCounts, cornerstoneIds, lexicalSimilarity, cosine, TARGET, type Candidate } from "@/lib/research/rank";

let seq = 0;
function c(p: Partial<Candidate>): Candidate {
  seq++;
  return { id: `p${seq}`, openalexId: `W${seq}`, title: "t", year: 2020, citedByCount: 10, hasFulltext: true, referencedWorks: [], similarity: 0.5, ...p };
}

describe("ranking — hybrid source rule", () => {
  it("fills with full-text papers first and adds abstract-only only when needed", () => {
    const ft = Array.from({ length: 20 }, () => c({ hasFulltext: true, similarity: 0.3 }));
    const abs = Array.from({ length: 10 }, () => c({ hasFulltext: false, similarity: 0.95 }));
    const r = rankCandidates([...abs, ...ft], { length: "long", includeFoundational: false });
    expect(r).toHaveLength(TARGET.long);
    expect(r.every((x) => !x.isAbstractOnly)).toBe(true);
  });

  it("uses abstract-only papers to fill the gap, clearly marked", () => {
    const ft = Array.from({ length: 4 }, () => c({ hasFulltext: true }));
    const abs = Array.from({ length: 10 }, () => c({ hasFulltext: false }));
    const r = rankCandidates([...ft, ...abs], { length: "short", includeFoundational: false });
    expect(r).toHaveLength(TARGET.short);
    expect(r.filter((x) => !x.isAbstractOnly)).toHaveLength(4);
    expect(r.filter((x) => x.isAbstractOnly)).toHaveLength(3);
    expect(r.find((x) => x.isAbstractOnly)!.reason).toMatch(/abstract only/);
  });

  it("respects the date range", () => {
    const papers = [c({ year: 2010 }), c({ year: 2016 }), c({ year: 2024 }), c({ year: 2025 }), c({ year: null })];
    const r = rankCandidates(papers, { length: "short", yearFrom: 2016, yearTo: 2024 });
    const years = r.map((x) => papers.find((p) => p.id === x.id)!.year);
    expect(years.sort()).toEqual([2016, 2024]);
  });

  it("detects cornerstones cited by ≥3 candidates and puts them first", () => {
    const corner = c({ openalexId: "WCORNER", year: 1975, citedByCount: 900, hasFulltext: false, similarity: 0.2 });
    const citing = Array.from({ length: 12 }, () => c({ referencedWorks: ["WCORNER"] }));
    const counts = snowballCounts([...citing, corner]);
    expect(cornerstoneIds(counts)).toEqual(["WCORNER"]);
    const r = rankCandidates([...citing, corner], { length: "medium", cornerstoneCounts: counts });
    expect(r[0]).toMatchObject({ id: corner.id, isCornerstone: true });
    expect(r[0].reason).toMatch(/Cornerstone: cited by 12/);
  });

  it("is not a cornerstone with fewer than 3 citing candidates", () => {
    const counts = snowballCounts([c({ referencedWorks: ["WX"] }), c({ referencedWorks: ["WX", "WX"] })]);
    expect(cornerstoneIds(counts)).toEqual([]);
  });

  it("mixes in foundational work when wanted", () => {
    const recent = Array.from({ length: 30 }, (_, i) => c({ year: 2020 + (i % 4), citedByCount: 5, similarity: 0.8 }));
    const old = Array.from({ length: 6 }, () => c({ year: 1985, citedByCount: 300, similarity: 0.2 }));
    const r = rankCandidates([...recent, ...old], { length: "long", includeFoundational: true });
    expect(r.filter((x) => x.isFoundational).length).toBeGreaterThanOrEqual(Math.ceil(TARGET.long * 0.25));
    const none = rankCandidates([...recent, ...old], { length: "long", includeFoundational: false });
    expect(none.filter((x) => x.isFoundational).length).toBeLessThan(r.filter((x) => x.isFoundational).length);
  });

  it("returns nothing when no candidate is in range", () => {
    expect(rankCandidates([c({ year: 1900 })], { length: "short", yearFrom: 2000 })).toEqual([]);
  });

  it("has sane similarity helpers", () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(lexicalSimilarity("Benin bronzes restitution", "The restitution of the Benin bronzes")).toBeGreaterThan(0.5);
    expect(lexicalSimilarity("Benin bronzes", "Quantum chromodynamics")).toBe(0);
  });
});
