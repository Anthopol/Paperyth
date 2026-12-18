import { describe, expect, it } from "vitest";
import { invertedIndexToText, openAlex, shortId } from "@/lib/sources/openalex";
import { core, trimFulltext, FULLTEXT_MAX } from "@/lib/sources/core";
import { fixture } from "./fixtures/load";
import { jsonResponse, mockFetch } from "./helpers/fetch";

const noSleep = async () => undefined;

describe("OpenAlex client", () => {
  it("searches with per_page=100, the year filter and the API key, and maps works", async () => {
    const f = mockFetch((url) => {
      const u = new URL(url);
      expect(u.pathname).toBe("/works");
      expect(u.searchParams.get("per_page")).toBe("100");
      expect(u.searchParams.get("api_key")).toBe("k");
      expect(u.searchParams.get("filter")).toContain("from_publication_date:2016-01-01");
      expect(u.searchParams.get("filter")).toContain("to_publication_date:2024-12-31");
      return jsonResponse(fixture("openalex-search.json"));
    });
    const works = await openAlex({ apiKey: "k", sleep: noSleep }).search("benin bronzes", { yearFrom: 2016, yearTo: 2024 });
    expect(f).toHaveBeenCalledOnce();
    expect(works).toHaveLength(3);
    expect(works[0]).toMatchObject({
      openalexId: "W2001",
      doi: "10.1000/benin.2019",
      year: 2019,
      venue: "Journal of Museum Ethics",
      abstract: "This article examines the Benin Bronzes.",
      citedByCount: 120,
      referencedWorks: ["W9001", "W9002"],
      oaUrl: "https://example.org/benin.pdf",
      hasFulltext: false,
    });
    expect(works[0].authors).toEqual([{ name: "Tunde Adeyemi" }, { name: "Clara Weiss" }]);
    expect(works[2].abstract).toBeNull();
  });

  it("retries on 429 and 5xx, then succeeds", async () => {
    let n = 0;
    mockFetch(() => {
      n++;
      if (n === 1) return new Response("", { status: 429 });
      if (n === 2) return new Response("", { status: 503 });
      return jsonResponse(fixture("openalex-search.json"));
    });
    const works = await openAlex({ apiKey: "k", sleep: noSleep }).search("x");
    expect(n).toBe(3);
    expect(works.length).toBe(3);
  });

  it("does not retry a 400", async () => {
    let n = 0;
    mockFetch(() => {
      n++;
      return new Response("bad", { status: 400 });
    });
    await expect(openAlex({ apiKey: "k", sleep: noSleep }).search("x")).rejects.toThrow(/400/);
    expect(n).toBe(1);
  });

  it("looks up ids in batches of 50 with the openalex filter", async () => {
    const seen: string[] = [];
    mockFetch((url) => {
      seen.push(new URL(url).searchParams.get("filter")!);
      return jsonResponse(fixture("openalex-ids.json"));
    });
    const ids = Array.from({ length: 60 }, (_, i) => `https://openalex.org/W${i}`);
    await openAlex({ apiKey: "k", sleep: noSleep }).getByIds(ids);
    expect(seen).toHaveLength(2);
    expect(seen[0].startsWith("openalex:W0|W1")).toBe(true);
  });

  it("rebuilds abstracts and short ids", () => {
    expect(invertedIndexToText({ world: [1], hello: [0] })).toBe("hello world");
    expect(invertedIndexToText(null)).toBeNull();
    expect(shortId("https://openalex.org/W42")).toBe("W42");
  });
});

describe("CORE client", () => {
  it("keeps only real full texts, trimmed, keyed by lowercase DOI", async () => {
    mockFetch((url, init) => {
      const u = new URL(url);
      expect(u.pathname).toBe("/v3/search/works");
      expect(u.searchParams.get("q")).toContain('doi:"10.1000/benin.2019"');
      expect((init?.headers as Record<string, string>).authorization).toBe("Bearer ck");
      return jsonResponse(fixture("core-search.json"));
    });
    const map = await core({ apiKey: "ck", sleep: noSleep }).fullTextByDois(["10.1000/BENIN.2019"]);
    expect([...map.keys()]).toEqual(["10.1000/benin.2019"]);
    expect(map.get("10.1000/benin.2019")).toMatchObject({ hasFulltext: true, coreId: "555001" });
  });

  it("treats CORE failures as 'no full text' rather than an error", async () => {
    mockFetch(() => new Response("", { status: 500 }));
    const map = await core({ apiKey: "ck", sleep: noSleep }).fullTextByDois(["10.1/x"]);
    expect(map.size).toBe(0);
  });

  it("trims and rejects too-short texts", () => {
    expect(trimFulltext("short")).toBeNull();
    expect(trimFulltext("x".repeat(FULLTEXT_MAX + 500))!.length).toBe(FULLTEXT_MAX);
  });
});
