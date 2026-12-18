import { beforeEach, describe, expect, it } from "vitest";
import { makeAnchor, resolveAnchor } from "@/lib/annotations/anchor";
import { sanitizeDoc } from "@/lib/synthesis/doc-guard";
import { diffBlocks } from "@/lib/synthesis/diff";
import type { AliasInfo, JSONNode } from "@/lib/citations/render";
import { GET as getSyn, PATCH as patchSyn } from "@/app/api/research/[id]/synthesis/route";
import { POST as revert } from "@/app/api/research/[id]/synthesis/revert/route";
import { GET as listAnn, POST as createAnn } from "@/app/api/syntheses/[sid]/annotations/route";
import { PATCH as patchAnn, DELETE as deleteAnn } from "@/app/api/annotations/[aid]/route";
import { resetDb, signIn } from "./helpers/state";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

function info(alias: string): AliasInfo {
  return { alias, paperId: `paper-${alias}`, documentId: null, label: `Name (${alias})`, surname: "Name", year: 2019, abstractOnly: false, uploaded: false };
}
const cite = (alias: string, attrs: Record<string, unknown> = {}): JSONNode => ({ type: "citation", attrs: { alias, paperId: "x", label: "fake", ...attrs } });
const para = (...content: JSONNode[]): JSONNode => ({ type: "paragraph", content });
const text = (t: string, marks?: { type: string }[]): JSONNode => ({ type: "text", text: t, ...(marks ? { marks } : {}) });

describe("annotation anchors", () => {
  const original = "Museums returned the bronzes in 2022. Critics said the bronzes belonged in Benin.";
  const from = original.indexOf("the bronzes belonged");
  const anchor = makeAnchor(original, from, from + "the bronzes belonged".length);

  it("resolves at the stored offsets when nothing changed", () => {
    expect(resolveAnchor(original, anchor)).toEqual({ from, to: anchor.to });
  });

  it("follows the quote after text is inserted before it", () => {
    const edited = "A new opening sentence. " + original;
    const r = resolveAnchor(edited, anchor)!;
    expect(edited.slice(r.from, r.to)).toBe("the bronzes belonged");
    expect(r.from).toBe(from + 24);
  });

  it("picks the occurrence whose context matches when the quote repeats", () => {
    const a = makeAnchor(original, original.indexOf("the bronzes"), original.indexOf("the bronzes") + 11);
    const edited = "Intro. Critics said the bronzes belonged in Benin. " + original;
    const r = resolveAnchor(edited, a)!;
    expect(edited.slice(r.from - 9, r.from)).toBe("returned ");
  });

  it("returns null when the quoted text was deleted", () => {
    expect(resolveAnchor("Completely rewritten.", anchor)).toBeNull();
  });
});

describe("document guard", () => {
  const aliases = new Map([["P1", info("P1")], ["P2", info("P2")]]);

  it("removes invented citations and rewrites the attributes of valid ones", () => {
    const doc: JSONNode = { type: "doc", content: [para(text("Claim "), cite("P1", { paperId: "evil", label: "Forged (1999)" }), text(" and "), cite("P9"), text("."))] };
    const { doc: clean, removed } = sanitizeDoc(doc, aliases);
    expect(removed).toEqual(["P9"]);
    const nodes = clean.content![0].content!;
    expect(nodes.filter((n) => n.type === "citation")).toHaveLength(1);
    expect(nodes[1].attrs).toMatchObject({ alias: "P1", paperId: "paper-P1", label: "Name (P1)" });
  });

  it("drops unknown nodes and marks but keeps their text", () => {
    const doc: JSONNode = { type: "doc", content: [{ type: "iframe", content: [text("kept", [{ type: "bold" }, { type: "evilMark" }])] }] };
    const { doc: clean } = sanitizeDoc(doc, aliases);
    expect(clean.content![0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "kept", marks: [{ type: "bold" }] }] });
  });
});

describe("compare with AI original", () => {
  it("diffs paragraphs", () => {
    expect(diffBlocks(["a", "b", "c"], ["a", "B", "c", "d"])).toEqual([
      { type: "same", text: "a" },
      { type: "removed", text: "b" },
      { type: "added", text: "B" },
      { type: "same", text: "c" },
      { type: "added", text: "d" },
    ]);
  });
});

const CID = "11111111-1111-4111-8111-111111111111";
const SID = "22222222-2222-4222-8222-222222222222";
const AID = "33333333-3333-4333-8333-333333333333";
const SURL = `http://localhost:3000/api/research/${CID}/synthesis`;
const original: JSONNode = { type: "doc", content: [para(text("Original text "), cite("P1"), text("."))] };
let db: FakeSupabase;

beforeEach(() => {
  db = resetDb({
    collections: [{ id: CID, user_id: "user-1", topic: "Benin", status: "done", length: "short", level: "professional", tags: [] }],
    papers: ["P1", "P2"].map((a) => ({ id: `paper-${a}`, title: `Title ${a}`, authors: [{ name: `Author ${a}` }], year: 2019, has_fulltext: true })),
    collection_papers: ["P1", "P2"].map((a) => ({ collection_id: CID, alias: a, paper_id: `paper-${a}`, document_id: null, status: "kept", is_abstract_only: false })),
    syntheses: [{ id: SID, collection_id: CID, user_id: "user-1", title: "T", doc: original, ai_original: original, commentary: null, commentary_position: "bottom", visibility: "private" }],
    annotations: [],
  });
  signIn();
});

describe("synthesis routes", () => {
  it("returns the synthesis with references and the AI original", async () => {
    const r = await call(getSyn, "GET", SURL, undefined, { id: CID });
    expect(r.status).toBe(200);
    expect(r.body.references.map((x: { alias: string }) => x.alias)).toEqual(["P1", "P2"]);
    const o = await call(getSyn, "GET", `${SURL}?original=1`, undefined, { id: CID });
    expect(o.body.synthesis.ai_original).toEqual(original);
  });

  it("saves edits, strips invented citations and keeps the AI original", async () => {
    const edited: JSONNode = { type: "doc", content: [para(text("Rewritten by me "), cite("P2"), text(" "), cite("P7"), text("."))] };
    const r = await call(patchSyn, "PATCH", SURL, { doc: edited, title: "My title" }, { id: CID });
    expect(r.status).toBe(200);
    expect(r.body.removedCitations).toEqual(["P7"]);
    const row = db.table("syntheses")[0];
    expect(row.title).toBe("My title");
    expect(JSON.stringify(row.doc)).not.toContain("P7");
    expect(row.plain_text).toContain("Rewritten by me");
    expect(row.word_count).toBe(3);
    expect(row.ai_original).toEqual(original);
  });

  it("saves commentary and its position", async () => {
    const r = await call(patchSyn, "PATCH", SURL, { commentary: { type: "doc", content: [para(text("I disagree."))] }, commentary_position: "top" }, { id: CID });
    expect(r.status).toBe(200);
    expect(db.table("syntheses")[0]).toMatchObject({ commentary_text: "I disagree.", commentary_position: "top" });
  });

  it("rejects bad bodies", async () => {
    expect((await call(patchSyn, "PATCH", SURL, { commentary_position: "middle" }, { id: CID })).status).toBe(400);
  });

  it("reverts to the AI original", async () => {
    await call(patchSyn, "PATCH", SURL, { doc: { type: "doc", content: [para(text("mine"))] } }, { id: CID });
    const r = await call(revert, "POST", `${SURL}/revert`, {}, { id: CID });
    expect(r.status).toBe(200);
    expect(db.table("syntheses")[0].doc).toEqual(original);
  });
});

describe("annotation routes", () => {
  const AURL = `http://localhost:3000/api/syntheses/${SID}/annotations`;
  const anchor = { from: 0, to: 8, quote: "Original", prefix: "", suffix: " text" };

  it("creates, lists, updates and deletes notes", async () => {
    const c = await call(createAnn, "POST", AURL, { kind: "note", anchor, body: "Check this" }, { sid: SID });
    expect(c.status).toBe(201);
    const id = c.body.annotation.id as string;
    expect((await call(listAnn, "GET", AURL, undefined, { sid: SID })).body.annotations).toHaveLength(1);
    const u = await call(patchAnn, "PATCH", `http://localhost:3000/api/annotations/${id}`, { body: "Updated" }, { aid: id });
    expect(u.body.annotation.body).toBe("Updated");
    expect((await call(deleteAnn, "DELETE", `http://localhost:3000/api/annotations/${id}`, undefined, { aid: id })).status).toBe(200);
    expect(db.table("annotations")).toHaveLength(0);
  });

  it("rejects empty anchors and audio outside the user's folder", async () => {
    expect((await call(createAnn, "POST", AURL, { kind: "highlight", anchor: { ...anchor, to: 0 } }, { sid: SID })).status).toBe(400);
    expect((await call(createAnn, "POST", AURL, { kind: "note", anchor, audio_url: "user-2/notes/x.webm" }, { sid: SID })).status).toBe(400);
  });

  it("deletes a voice note's clip from storage", async () => {
    db.table("annotations").push({ id: AID, synthesis_id: SID, user_id: "user-1", kind: "note", anchor, body: "x", audio_url: "user-1/notes/a.webm" });
    db.storageObjects["audio/user-1/notes/a.webm"] = { size: 10 };
    await call(deleteAnn, "DELETE", `http://localhost:3000/api/annotations/${AID}`, undefined, { aid: AID });
    expect(db.storageObjects["audio/user-1/notes/a.webm"]).toBeUndefined();
  });
});
