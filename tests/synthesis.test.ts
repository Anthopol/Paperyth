import { beforeEach, describe, expect, it, vi } from "vitest";
import { llm } from "@/lib/llm";
import { sectionPrompt } from "@/lib/llm/prompts/section";
import { sourcesForSection, cleanOutline, type Source } from "@/lib/synthesis/service";
import { buildDoc, docAliases, docToText, wordCount, markdownToNodes, type AliasInfo } from "@/lib/citations/render";
import { suggestTags, timelineMarkdown } from "@/lib/synthesis/finalize";
import { POST as sectionRoute } from "@/app/api/research/[id]/section/route";
import { POST as finalizeRoute } from "@/app/api/research/[id]/finalize/route";
import { resetDb, signIn } from "./helpers/state";
import { installEntitlements } from "./helpers/consume";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

vi.mock("@/lib/llm", () => ({ llm: vi.fn() }));
const llmMock = vi.mocked(llm);

function info(alias: string, extra: Partial<AliasInfo> = {}): AliasInfo {
  return { alias, paperId: `paper-${alias}`, documentId: null, label: `Name${alias} (2019)`, surname: "Name", year: 2019, abstractOnly: false, uploaded: false, ...extra };
}
function source(alias: string, title: string): Source {
  return { ...info(alias), title, authors: [{ name: "A Name" }], basis: "full text", note: { main_argument: title, context: "", method: "", findings: [title], key_terms: [], position_in_debate: "", limitations: "", why_it_matters: "", basis: "full_text" }, venue: null, doi: null, oaUrl: null };
}

describe("section prompt", () => {
  it("lists only the section's valid aliases", () => {
    const sources = new Map([["P1", source("P1", "Bronzes looting")], ["P2", source("P2", "Museum ethics")], ["P3", source("P3", "Market prices")], ["P4", source("P4", "Other")]]);
    const outline = cleanOutline(
      { title: "T", sections: [{ heading: "Looting", purpose: "p", aliases: ["P1", "P2", "P3", "P99"] }], timeline: [] },
      new Set(sources.keys()),
    );
    expect(outline.sections[0].aliases).toEqual(["P1", "P2", "P3"]);
    const picked = sourcesForSection(outline.sections[0], sources);
    const msgs = sectionPrompt({ title: "T", n: 1, total: 1, heading: "Looting", purpose: "p", level: "beginner", sources: picked.map((p) => ({ alias: p.alias, surname: "Name", year: 2019, title: p.title, basis: p.basis, noteCompact: "{}" })), prevSummary: "", targetWords: 300 });
    const all = msgs.map((m) => m.content).join("\n");
    expect(all).toContain("Use ONLY the aliases listed below (P1, P2, P3)");
    expect(all).toContain("[[P1]] or [[P1,P2]]");
    expect(all).not.toMatch(/P4|P99/);
  });

  it("falls back to the best-matching notes when the outline gave too few aliases", () => {
    const sources = new Map([["P1", source("P1", "restitution claims")], ["P2", source("P2", "pottery glazes")], ["P3", source("P3", "restitution politics")], ["P4", source("P4", "restitution law")]]);
    const picked = sourcesForSection({ heading: "Restitution", purpose: "claims and politics", aliases: [] }, sources);
    expect(picked.map((p) => p.alias).slice(0, 3).sort()).toEqual(["P1", "P3", "P4"]);
  });
});

describe("rendering", () => {
  const aliases = new Map([["P1", info("P1")], ["P2", info("P2", { abstractOnly: true })]]);
  it("turns tokens into citation nodes inside formatted markdown", () => {
    const nodes = markdownToNodes("**Adeyemi** found X [[P1,P2]].\n\n- point [[P2]]", aliases);
    expect(nodes[0].content?.map((n) => n.type)).toEqual(["text", "text", "citation", "citation", "text"]);
    expect(nodes[0].content?.[2].attrs).toMatchObject({ alias: "P1", paperId: "paper-P1", label: "NameP1 (2019)" });
    expect(nodes[0].content?.[3].attrs?.abstractOnly).toBe(true);
    expect(nodes[1].type).toBe("bulletList");
  });
  it("builds a doc with h2 headings and walks it", () => {
    const doc = buildDoc([{ heading: "Overview", markdown: "One two three [[P1]]." }], aliases);
    expect(doc.content?.[0]).toMatchObject({ type: "heading", attrs: { level: 2 } });
    expect([...docAliases(doc)]).toEqual(["P1"]);
    expect(docToText(doc)).toBe("## Overview\n\nOne two three (NameP1 (2019)).");
    expect(wordCount(docToText(doc, "none"))).toBe(3);
  });
  it("makes tags and a timeline without AI", () => {
    expect(suggestTags({ concepts: ["Restitution", "Benin Bronzes"], academic_terms: ["a very long phrase with many words"], queries: ["q"], include_foundational: true, notes: "" }, ["mine"])).toEqual(["mine", "restitution", "benin bronzes"]);
    expect(timelineMarkdown({ title: "t", sections: [], timeline: [{ period: "1897", shift: "Looting", aliases: ["P1"] }] })).toBe("- **1897** — Looting [[P1]]");
  });
});

const CID = "11111111-1111-4111-8111-111111111111";
let db: FakeSupabase;

function seedWriting() {
  db = resetDb({
    collections: [{ id: CID, user_id: "user-1", topic: "Benin", status: "writing", length: "short", level: "professional", thesis: null, plan: { concepts: ["restitution"], academic_terms: [], queries: ["q"], include_foundational: true, notes: "" }, tags: [] }],
    jobs: [{ collection_id: CID, steps: [], status: "running" }],
    papers: ["P1", "P2", "P3"].map((a) => ({ id: `paper-${a}`, title: `Title ${a}`, authors: [{ name: `Author ${a}` }], year: 2019, has_fulltext: true })),
    collection_papers: ["P1", "P2", "P3"].map((a) => ({ collection_id: CID, alias: a, paper_id: `paper-${a}`, document_id: null, status: "kept", is_abstract_only: false })),
    syntheses: [
      {
        id: "syn-1",
        collection_id: CID,
        user_id: "user-1",
        title: "Benin review",
        outline: { title: "Benin review", sections: [], timeline: [{ period: "1897", shift: "Expedition", aliases: ["P1", "P9"] }] },
        sections: [
          { index: 0, heading: "Overview", purpose: "intro", aliases: ["P1", "P2"], status: "pending" },
          { index: 1, heading: "Conclusion", purpose: "end", aliases: ["P3"], status: "pending" },
        ],
        validation_report: { sections: {} },
        ai_original: null,
        doc: null,
      },
    ],
  });
  installEntitlements(db);
  signIn("user-1");
}

describe("section + finalize routes", () => {
  beforeEach(() => {
    llmMock.mockReset();
    seedWriting();
  });

  it("writes one section per call and regenerates once when citations are bad", async () => {
    llmMock
      .mockResolvedValueOnce({ data: "Adeyemi found X [[P7]].\n---SUMMARY---\nbad", model: "m", provider: "gemini" } as never)
      .mockResolvedValueOnce({ data: "Adeyemi found X [[P1]]. Weiss argues Y [[P2]].\n---SUMMARY---\nGood summary.", model: "m", provider: "gemini" } as never);
    const r = await call(sectionRoute as never, "POST", `/api/research/${CID}/section`, {}, { id: CID });
    expect(r.body).toMatchObject({ done: 1, total: 2, remaining: 1, regenerated: true });
    expect(llmMock).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(llmMock.mock.calls[1][0].messages)).toContain("P7");
    const sec = (db.table("syntheses")[0].sections as { ai_text: string; summary: string }[])[0];
    expect(sec.ai_text).toBe("Adeyemi found X [[P1]]. Weiss argues Y [[P2]].");
    expect(sec.summary).toBe("Good summary.");
  });

  it("never saves an alias outside the section's allowed set, even after regeneration", async () => {
    llmMock.mockResolvedValue({ data: "Found it [[P5]] and [[P1]].", model: "m", provider: "gemini" } as never);
    await call(sectionRoute as never, "POST", `/api/research/${CID}/section`, {}, { id: CID });
    const sec = (db.table("syntheses")[0].sections as { ai_text: string; validation?: unknown }[])[0];
    expect(sec.ai_text).toBe("Found it and [[P1]]."); // P5 isn't in the collection
    expect(llmMock).toHaveBeenCalledTimes(2); // 50% invalid → one regeneration, then stop
  });

  it("finalize validates again, builds the doc and is idempotent", async () => {
    const syn = db.table("syntheses")[0];
    syn.sections = [
      { index: 0, heading: "Overview", purpose: "", aliases: ["P1"], status: "done", ai_text: "Adeyemi found X [[P1]]. Fake [[P42]]." },
      { index: 1, heading: "Conclusion", purpose: "", aliases: ["P3"], status: "done", ai_text: "In sum [[P3]]." },
    ];
    const r1 = await call(finalizeRoute as never, "POST", `/api/research/${CID}/finalize`, {}, { id: CID });
    expect(r1.status).toBe(200);
    const after = db.table("syntheses")[0];
    const headings = (after.doc as { content: { type: string; content?: { text?: string }[] }[] }).content.filter((n) => n.type === "heading").map((n) => n.content?.[0].text);
    expect(headings).toEqual(["Overview", "Timeline: how thinking changed", "Conclusion"]);
    expect(JSON.stringify(after.doc)).not.toContain("P42");
    expect(JSON.stringify(after.doc)).not.toContain("P9");
    expect((after.validation_report as { final: { removedAliases: string[]; uncitedPapers: string[] } }).final).toMatchObject({ removedAliases: ["P42", "P9"], uncitedPapers: ["P2"] });
    expect(db.table("collections")[0]).toMatchObject({ status: "ready", tags: ["restitution"] });

    // the researcher edits, then finalize runs again: nothing is overwritten
    after.doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "my edit" }] }] };
    const r2 = await call(finalizeRoute as never, "POST", `/api/research/${CID}/finalize`, {}, { id: CID });
    expect(r2.body).toMatchObject({ alreadyFinal: true });
    expect(JSON.stringify(db.table("syntheses")[0].doc)).toContain("my edit");
  });

  it("refuses to finalize while sections are still pending", async () => {
    const r = await call(finalizeRoute as never, "POST", `/api/research/${CID}/finalize`, {}, { id: CID });
    expect(r.status).toBe(500);
    expect((db.table("jobs")[0].steps as { name: string; status: string }[]).find((s) => s.name === "finalize")?.status).toBe("error");
  });
});
