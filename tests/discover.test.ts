import { describe, expect, it } from "vitest";
import { discover } from "@/lib/research/discover";
import type { PaperRecord, PaperSource } from "@/lib/sources/types";

function rec(id: string, p: Partial<PaperRecord> = {}): PaperRecord {
  return { openalexId: id, doi: null, title: id, authors: [], year: 2020, venue: null, abstract: "a", citedByCount: 0, referencedWorks: [], oaUrl: null, coreId: null, hasFulltext: false, fulltext: null, source: "openalex", ...p };
}

describe("discover", () => {
  it("merges queries, adds CORE full text, and snowballs missing cornerstones", async () => {
    const fetched: string[][] = [];
    const openalex: PaperSource = {
      id: "openalex",
      search: async (q) =>
        q === "a"
          ? [rec("W1", { doi: "10.1/one", referencedWorks: ["W99"] }), rec("W2", { referencedWorks: ["W99"] })]
          : [rec("W2", { referencedWorks: ["W99"] }), rec("W3", { referencedWorks: ["W99"] })],
      getByIds: async (ids) => {
        fetched.push(ids);
        return ids.map((i) => rec(i, { year: 1970 }));
      },
    };
    const coreSrc = {
      id: "core",
      search: async () => [],
      getByIds: async () => [],
      fullTextByDois: async () => new Map([["10.1/one", rec("x", { hasFulltext: true, fulltext: "FT", coreId: "c1" })]]),
    };
    const r = await discover({ openalex, core: coreSrc }, { queries: ["a", "b"] });
    const ids = r.candidates.map((c) => c.openalexId);
    expect(ids[0]).toBe("W2"); // matched by both queries
    expect(ids).toContain("W99");
    expect(fetched).toEqual([["W99"]]);
    expect(r.cornerstoneCounts).toEqual({ W99: 3 });
    expect(r.candidates.find((c) => c.openalexId === "W1")).toMatchObject({ hasFulltext: true, coreId: "c1" });
  });

  it("fails when every OpenAlex query fails", async () => {
    const bad: PaperSource = { id: "o", search: async () => { throw new Error("down"); }, getByIds: async () => [] };
    const coreSrc = { id: "c", search: async () => [], getByIds: async () => [], fullTextByDois: async () => new Map() };
    await expect(discover({ openalex: bad, core: coreSrc }, { queries: ["a"] })).rejects.toThrow(/OpenAlex/);
  });
});
