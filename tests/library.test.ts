import { beforeEach, describe, expect, it } from "vitest";
import { GET as library } from "@/app/api/library/route";
import { GET as graph } from "@/app/api/graph/route";
import { headlineParts } from "@/lib/library/headline";
import { resetDb, signIn } from "./helpers/state";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
let db: FakeSupabase;

beforeEach(() => {
  db = resetDb({
    collections: [
      { id: A, user_id: "user-1", topic: "Benin bronzes", tags: ["restitution", "africa"], status: "ready", created_at: "2026-01-01T00:00:00Z", last_opened_at: "2026-03-01T00:00:00Z" },
      { id: B, user_id: "user-1", topic: "Bauhaus pedagogy", tags: ["modernism"], status: "ready", created_at: "2026-02-01T00:00:00Z", last_opened_at: null },
      { id: C, user_id: "user-1", topic: "Ife heads", tags: ["africa"], status: "writing", created_at: "2026-03-01T00:00:00Z", last_opened_at: null },
    ],
    syntheses: [
      { id: "s-a", collection_id: A, user_id: "user-1", title: "Returning the Benin Bronzes", visibility: "public", word_count: 5000 },
      { id: "s-b", collection_id: B, user_id: "user-1", title: "Teaching at the Bauhaus", visibility: "private", word_count: 3000 },
    ],
    papers: [
      { id: "p1", title: "Looted", year: 2019 },
      { id: "p2", title: "Museums", year: 2020 },
      { id: "p3", title: "Gropius", year: 1990 },
    ],
    collection_papers: [
      { collection_id: A, paper_id: "p1", status: "kept", alias: "P1" },
      { collection_id: A, paper_id: "p2", status: "kept", alias: "P2" },
      { collection_id: A, paper_id: "p3", status: "removed", alias: "P3" },
      { collection_id: B, paper_id: "p3", status: "kept", alias: "P1" },
      { collection_id: C, paper_id: "p2", status: "kept", alias: "P1" },
    ],
    paper_links: [{ source_id: "p1", target_id: "p2", kind: "cites", weight: 1 }],
  });
  db.rpcs.search_library = (a) =>
    String(a.p_query).includes("bronze")
      ? [
          { synthesis_id: "s-a", collection_id: A, rank: 0.6, headline: "the <b>bronzes</b> were taken" },
          { synthesis_id: "s-b", collection_id: B, rank: 0.05, headline: "Bronze casting" },
        ]
      : [];
  db.rpcs.similar_paper_pairs = () => [
    { source_id: "p1", target_id: "p2", similarity: 0.9 },
    { source_id: "p2", target_id: "p3", similarity: 0.8 },
  ];
  signIn();
});

describe("library list", () => {
  it("lists newest first with paper counts, titles and tag counts", async () => {
    const r = await call(library, "GET", "http://localhost:3000/api/library");
    expect(r.body.items.map((i: { id: string }) => i.id)).toEqual([C, B, A]);
    const a = r.body.items.find((i: { id: string }) => i.id === A);
    expect(a).toMatchObject({ title: "Returning the Benin Bronzes", papers: 2, visibility: "public" });
    expect(r.body.items.find((i: { id: string }) => i.id === C).title).toBe("Ife heads");
    expect(r.body.tags[0]).toEqual({ tag: "africa", count: 2 });
  });

  it("sorts by title, papers or last opened", async () => {
    const t = await call(library, "GET", "http://localhost:3000/api/library?sort=title&dir=asc");
    expect(t.body.items.map((i: { title: string }) => i.title)).toEqual(["Ife heads", "Returning the Benin Bronzes", "Teaching at the Bauhaus"]);
    const o = await call(library, "GET", "http://localhost:3000/api/library?sort=opened");
    expect(o.body.items[0].id).toBe(A);
  });

  it("filters by tag", async () => {
    const r = await call(library, "GET", "http://localhost:3000/api/library?tag=africa");
    expect(r.body.items.map((i: { id: string }) => i.id).sort()).toEqual([A, C].sort());
  });

  it("searches and ranks the best match first", async () => {
    const r = await call(library, "GET", "http://localhost:3000/api/library?q=bronze");
    expect(r.body.items.map((i: { id: string }) => i.id)).toEqual([A, B]);
    expect(r.body.items[0].headline).toContain("<b>bronzes</b>");
  });

  it("also matches tags and topics", async () => {
    const r = await call(library, "GET", "http://localhost:3000/api/library?q=ife");
    expect(r.body.items.map((i: { id: string }) => i.id)).toEqual([C]);
  });

  it("validates the query", async () => {
    expect((await call(library, "GET", "http://localhost:3000/api/library?sort=bogus")).status).toBe(400);
  });
});

describe("knowledge map", () => {
  it("returns syntheses, papers and tags with typed edges", async () => {
    const r = await call(graph, "GET", "http://localhost:3000/api/graph");
    const nodes = r.body.nodes as { id: string; kind: string; href: string; size: number }[];
    expect(nodes.filter((n) => n.kind === "synthesis")).toHaveLength(3);
    expect(nodes.filter((n) => n.kind === "paper").map((n) => n.id).sort()).toEqual(["p:p1", "p:p2", "p:p3"]);
    expect(nodes.find((n) => n.id === "t:africa")).toMatchObject({ kind: "tag", href: "/library?tag=africa" });
    expect(nodes.find((n) => n.id === "p:p2")!.size).toBeGreaterThan(nodes.find((n) => n.id === "p:p1")!.size);
    const edges = r.body.edges as { source: string; target: string; kind: string }[];
    expect(edges.filter((e) => e.kind === "uses")).toHaveLength(4);
    expect(edges.filter((e) => e.kind === "cites")).toEqual([expect.objectContaining({ source: "p:p1", target: "p:p2" })]);
    // p1–p2 is already a citation: the similar pair isn't duplicated
    expect(edges.filter((e) => e.kind === "similar")).toEqual([expect.objectContaining({ source: "p:p2", target: "p:p3" })]);
    for (const e of edges) {
      expect(nodes.some((n) => n.id === e.source)).toBe(true);
      expect(nodes.some((n) => n.id === e.target)).toBe(true);
    }
  });

  it("filters by tag", async () => {
    const r = await call(graph, "GET", "http://localhost:3000/api/graph?tag=modernism");
    const ids = (r.body.nodes as { id: string }[]).map((n) => n.id);
    expect(ids).toContain(`s:${B}`);
    expect(ids).not.toContain(`s:${A}`);
    expect(ids).toEqual(expect.arrayContaining(["p:p3", "t:modernism"]));
  });
});

describe("search headline", () => {
  it("splits hits without rendering HTML", () => {
    expect(headlineParts("a <b>hit</b> and <script>x</script>")).toEqual([
      { text: "a ", hit: false },
      { text: "hit", hit: true },
      { text: " and <script>x</script>", hit: false },
    ]);
  });
});
