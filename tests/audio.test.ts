import { beforeEach, describe, expect, it, vi } from "vitest";
import { llm } from "@/lib/llm";
import { chapterStarts, chunkText, docToChapters, paperChapters, speakInlines, toItems, type SpokenSource } from "@/lib/audio/narration";
import { podcastSchema } from "@/lib/llm/prompts/podcast";
import type { JSONNode } from "@/lib/citations/render";
import { POST as scriptRoute } from "@/app/api/audio/script/route";
import { GET as listAudio, POST as createAudio } from "@/app/api/audio/route";
import { DELETE as deleteAudio, PATCH as patchAudio } from "@/app/api/audio/[aid]/route";
import { resetDb, signIn } from "./helpers/state";
import { installEntitlements, NOTE } from "./helpers/consume";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";
import { clearSettingsCache } from "@/lib/settings";

vi.mock("@/lib/llm", () => ({ llm: vi.fn() }));
const llmMock = vi.mocked(llm);

const sources = new Map<string, SpokenSource>([
  ["P1", { surname: "Adeyemi", year: 2019 }],
  ["P2", { surname: "Okafor and Weiss", year: 2021 }],
  ["P3", { surname: "Smith et al.", year: null }],
]);
const t = (text: string) => ({ kind: "text" as const, text });
const c = (alias: string) => ({ kind: "cite" as const, alias });
const cite = (alias: string): JSONNode => ({ type: "citation", attrs: { alias, label: "x" } });
const txt = (text: string): JSONNode => ({ type: "text", text });

describe("citations spoken naturally", () => {
  it("says 'according to X, writing in Y' the first time in a paragraph, then the surname", () => {
    expect(speakInlines([t("Museums hold looted objects "), c("P1"), t(". Later work agreed "), c("P1"), t(".")], sources)).toBe(
      "Museums hold looted objects, according to Adeyemi, writing in 2019. Later work agreed, as Adeyemi notes.",
    );
  });

  it("groups adjacent citations and omits a missing year", () => {
    expect(speakInlines([t("Prices rose "), c("P2"), t(" "), c("P3"), t(".")], sources)).toBe("Prices rose, according to Okafor and Weiss, writing in 2021, and Smith et al.");
  });

  it("drops unknown aliases silently", () => {
    expect(speakInlines([t("Claim "), c("P9"), t(".")], sources)).toBe("Claim.");
  });

  it("resets 'first mention' for every paragraph and makes one chapter per heading", () => {
    const doc: JSONNode = {
      type: "doc",
      content: [
        { type: "paragraph", content: [txt("Intro "), cite("P1"), txt(".")] },
        { type: "heading", attrs: { level: 2 }, content: [txt("Looting")] },
        { type: "paragraph", content: [txt("First "), cite("P1"), txt(".")] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [txt("Point "), cite("P2"), txt(".")] }] }] },
      ],
    };
    const chapters = docToChapters(doc, sources, { title: "Benin Bronzes", commentary: { type: "doc", content: [{ type: "paragraph", content: [txt("I disagree.")] }] } });
    expect(chapters.map((ch) => ch.heading)).toEqual(["Benin Bronzes", "Looting", "Researcher's commentary"]);
    expect(chapters[0].segments.map((s) => s.text)).toEqual(["Benin Bronzes.", "Intro, according to Adeyemi, writing in 2019."]);
    expect(chapters[1].segments.map((s) => s.text)).toEqual(["Looting.", "First, according to Adeyemi, writing in 2019.", "Point, according to Okafor and Weiss, writing in 2021."]);
  });

  it("reads a paper brief as chapters", () => {
    const ch = paperChapters("Looted Art", "By A. Adeyemi, 2019", NOTE);
    expect(ch.map((x) => x.heading)).toEqual(["Overview", "Context", "Method", "Findings", "Why it matters", "Limitations"]);
  });
});

describe("chunks and chapters", () => {
  it("splits into whole sentences under the limit", () => {
    const text = "One short sentence. Another one here! A third? " + "word ".repeat(100).trim() + ".";
    const chunks = chunkText(text, 60);
    expect(chunks[0]).toBe("One short sentence. Another one here! A third?");
    expect(chunks.every((x) => x.length <= 61)).toBe(true);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe(text.replace(/\s+/g, " "));
  });

  it("maps chapters to start times", () => {
    const items = toItems([
      { heading: "A", segments: [{ speaker: "A", text: "One. Two." }] },
      { heading: "B", segments: [] },
      { heading: "C", segments: [{ speaker: "B", text: "Three." }] },
    ]);
    expect(items.map((i) => i.chapter)).toEqual([0, 2]);
    expect(chapterStarts(items, [4.5, 3], 3)).toEqual([0, 4.5, 4.5]);
  });
});

describe("podcast script schema", () => {
  it("accepts two speakers and rejects others", () => {
    expect(podcastSchema.safeParse({ chapters: [{ heading: "h", lines: [{ speaker: "A", text: "hi" }, { speaker: "B", text: "yo" }] }] }).success).toBe(true);
    expect(podcastSchema.safeParse({ chapters: [{ heading: "h", lines: [{ speaker: "C", text: "hi" }] }] }).success).toBe(false);
  });
});

const CID = "11111111-1111-4111-8111-111111111111";
const SID = "22222222-2222-4222-8222-222222222222";
const PID = "44444444-4444-4444-8444-444444444444";
const SCRIPT = "http://localhost:3000/api/audio/script";
let db: FakeSupabase;

beforeEach(() => {
  clearSettingsCache();
  llmMock.mockReset();
  db = resetDb({
    collections: [{ id: CID, user_id: "user-1", topic: "Benin", tags: [] }],
    papers: [{ id: PID, title: "Looted Art", authors: [{ name: "Tunde Adeyemi" }], year: 2019, has_fulltext: true }],
    paper_notes: [{ paper_id: PID, note: NOTE }],
    collection_papers: [{ collection_id: CID, alias: "P1", paper_id: PID, document_id: null, status: "kept", is_abstract_only: false }],
    syntheses: [
      {
        id: SID,
        collection_id: CID,
        user_id: "user-1",
        title: "Benin",
        commentary: null,
        commentary_position: "bottom",
        doc: {
          type: "doc",
          content: [
            { type: "heading", attrs: { level: 2 }, content: [txt("One")] },
            { type: "paragraph", content: [txt("Claim "), cite("P1"), txt(".")] },
            { type: "heading", attrs: { level: 2 }, content: [txt("Two")] },
            { type: "paragraph", content: [txt("More.")] },
          ],
        },
      },
    ],
    audio_assets: [],
    app_settings: [],
  });
  signIn();
  installEntitlements(db);
});

describe("/api/audio/script", () => {
  it("narrator mode needs no AI", async () => {
    const r = await call(scriptRoute, "POST", SCRIPT, { ownerType: "synthesis", ownerId: SID, mode: "narrator" });
    expect(r.status).toBe(200);
    expect(r.body.chapters.map((ch: { heading: string }) => ch.heading)).toEqual(["Benin", "One", "Two"]);
    expect(JSON.stringify(r.body.chapters)).toContain("according to Adeyemi, writing in 2019");
    expect(llmMock).not.toHaveBeenCalled();
  });

  it("narrates a paper brief", async () => {
    const r = await call(scriptRoute, "POST", SCRIPT, { ownerType: "paper", ownerId: PID, mode: "narrator" });
    expect(r.body.chapters[0].segments[0].text).toBe("Looted Art. By Tunde Adeyemi, 2019.");
  });

  it("writes a podcast one chapter per call and caches it", async () => {
    llmMock.mockResolvedValue({ data: { chapters: [{ heading: "One", lines: [{ speaker: "A", text: "So, Adeyemi in 2019…" }, { speaker: "B", text: "Right." }] }] }, model: "m", provider: "groq" } as never);
    const head = await call(scriptRoute, "POST", SCRIPT, { ownerType: "synthesis", ownerId: SID, mode: "podcast" });
    expect(head.body.headings).toEqual(["Benin", "One", "Two"]);
    expect(head.body.chapters).toEqual([null, null, null]);
    const one = await call(scriptRoute, "POST", SCRIPT, { ownerType: "synthesis", ownerId: SID, mode: "podcast", chapter: 1 });
    expect(one.body.lines).toHaveLength(2);
    expect(llmMock).toHaveBeenCalledTimes(1);
    expect(llmMock.mock.calls[0][0].task).toBe("podcast");
    const again = await call(scriptRoute, "POST", SCRIPT, { ownerType: "synthesis", ownerId: SID, mode: "podcast", chapter: 1 });
    expect(again.body.lines).toHaveLength(2);
    expect(llmMock).toHaveBeenCalledTimes(1);
    expect(db.table("usage_counters").find((u) => u.key === "ai_requests_per_day")?.used).toBe(1);
  });

  it("refuses podcast mode when the plan doesn't include it", async () => {
    db.table("user_plans")[0].overrides = { podcast_mode: false };
    const r = await call(scriptRoute, "POST", SCRIPT, { ownerType: "synthesis", ownerId: SID, mode: "podcast", chapter: 0 });
    expect(r.status).toBe(403);
    expect(llmMock).not.toHaveBeenCalled();
  });

  it("validates the body", async () => {
    expect((await call(scriptRoute, "POST", SCRIPT, { ownerType: "synthesis", ownerId: "nope", mode: "narrator" })).status).toBe(400);
  });
});

describe("/api/audio (cloud recordings)", () => {
  const body = { ownerType: "synthesis", ownerId: SID, mode: "narrator", voice: "af_heart", size_bytes: 5 * 1024 * 1024, duration_s: 600, chapters: [{ heading: "One", start: 0 }] };

  it("reserves a recording in the user's folder and lists it with usage", async () => {
    const r = await call(createAudio, "POST", "http://localhost:3000/api/audio", body);
    expect(r.status).toBe(201);
    expect(r.body.uploadPath).toMatch(/^user-1\/[0-9a-f-]+\.mp3$/);
    const l = await call(listAudio, "GET", `http://localhost:3000/api/audio?ownerType=synthesis&ownerId=${SID}`);
    expect(l.body.assets).toHaveLength(1);
    expect(l.body.usage).toEqual({ usedBytes: 5 * 1024 * 1024, limitBytes: 200 * 1024 * 1024 });
  });

  it("refuses when the cloud audio allowance would be exceeded", async () => {
    db.table("user_plans")[0].overrides = { cloud_audio_mb: 8 };
    expect((await call(createAudio, "POST", "http://localhost:3000/api/audio", body)).status).toBe(201);
    const r = await call(createAudio, "POST", "http://localhost:3000/api/audio", body);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("storage_full");
  });

  it("saves the position and deletes the file with the row", async () => {
    const r = await call(createAudio, "POST", "http://localhost:3000/api/audio", body);
    const id = r.body.asset.id as string;
    db.storageObjects[`audio/${r.body.uploadPath}`] = { size: 1 };
    expect((await call(patchAudio, "PATCH", `http://localhost:3000/api/audio/${id}`, { position_s: 42.5 }, { aid: id })).status).toBe(200);
    expect(db.table("audio_assets")[0].position_s).toBe(42.5);
    await call(deleteAudio, "DELETE", `http://localhost:3000/api/audio/${id}`, undefined, { aid: id });
    expect(db.table("audio_assets")).toHaveLength(0);
    expect(db.storageObjects[`audio/${r.body.uploadPath}`]).toBeUndefined();
  });
});
