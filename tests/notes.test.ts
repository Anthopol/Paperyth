import { beforeEach, describe, expect, it, vi } from "vitest";
import { llm } from "@/lib/llm";
import { ensurePaperNote, ensureDocumentNote } from "@/lib/research/notes";
import { noteSchema } from "@/lib/llm/prompts/note";
import { POST as notesRoute } from "@/app/api/research/[id]/notes/route";
import { resetDb, signIn, state } from "./helpers/state";
import { installEntitlements, NOTE } from "./helpers/consume";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

vi.mock("@/lib/llm", () => ({ llm: vi.fn() }));
const llmMock = vi.mocked(llm);

const CID = "11111111-1111-4111-8111-111111111111";
let db: FakeSupabase;

beforeEach(() => {
  llmMock.mockReset();
  llmMock.mockResolvedValue({ data: { ...NOTE, basis: "abstract_only" }, model: "m", provider: "groq" } as never);
  db = resetDb({
    papers: [
      { id: "pa", title: "A", authors: [{ name: "Ada Lovelace" }], year: 2019, abstract: "Abstract A", has_fulltext: true, fulltext: "Full text A", openalex_id: "W1", referenced_works: ["W2"] },
      { id: "pb", title: "B", authors: [], year: 2001, abstract: "Abstract B", has_fulltext: false, fulltext: null, openalex_id: "W2", referenced_works: [] },
      { id: "pc", title: "C", authors: [], year: 2001, abstract: null, has_fulltext: false, fulltext: null, openalex_id: "W3", referenced_works: ["W1"] },
    ],
  });
  installEntitlements(db);
  signIn("user-1");
});

describe("paper notes", () => {
  it("generates once and then serves the global cache without calling the LLM", async () => {
    const first = await ensurePaperNote("pa", "user-1");
    expect(first.cached).toBe(false);
    expect(first.note.basis).toBe("full_text"); // the known basis wins over the model's claim
    const again = await ensurePaperNote("pa", "user-2");
    expect(again.cached).toBe(true);
    expect(llmMock).toHaveBeenCalledTimes(1);
    expect(db.table("paper_notes")).toHaveLength(1);
  });

  it("only counts AI usage on a cache miss", async () => {
    await ensurePaperNote("pa", "user-1");
    await ensurePaperNote("pa", "user-1");
    expect(db.table("usage_counters").find((r) => r.key === "ai_requests_per_day")?.used).toBe(1);
  });

  it("uses full text when present and marks abstract-only otherwise", async () => {
    await ensurePaperNote("pa", "user-1");
    expect(JSON.stringify(llmMock.mock.calls[0][0])).toContain("Basis: full text");
    await ensurePaperNote("pb", "user-1");
    expect(JSON.stringify(llmMock.mock.calls[1][0])).toContain("Basis: abstract only");
  });

  it("writes a stub note with no AI call when a paper has no text", async () => {
    const r = await ensurePaperNote("pc", "user-1");
    expect(llmMock).not.toHaveBeenCalled();
    expect(r.note.basis).toBe("abstract_only");
  });

  it("caches upload notes privately, never in the shared cache", async () => {
    db.table("user_documents").push({ id: "d1", user_id: "user-1", title: "Mine", text: "x".repeat(500) });
    const r = await ensureDocumentNote(state.user as never, "d1", "user-1");
    expect(r.note.basis).toBe("uploaded");
    expect(db.table("document_notes")[0]).toMatchObject({ document_id: "d1", user_id: "user-1" });
    expect(db.table("paper_notes")).toHaveLength(0);
  });

  it("validates the note schema", () => {
    expect(noteSchema.safeParse(NOTE).success).toBe(true);
    expect(noteSchema.safeParse({ ...NOTE, findings: [] }).success).toBe(false);
    expect(noteSchema.safeParse({ ...NOTE, basis: "guess" }).success).toBe(false);
  });
});

describe("notes batch runner", () => {
  beforeEach(() => {
    db.table("collections").push({ id: CID, user_id: "user-1", topic: "t", status: "writing", length: "short", level: "beginner" });
    db.table("jobs").push({ collection_id: CID, steps: [], status: "running" });
    for (const [alias, pid] of [["P1", "pa"], ["P2", "pb"], ["P3", "pc"]]) db.table("collection_papers").push({ collection_id: CID, alias, paper_id: pid, document_id: null, status: "kept" });
  });

  it("reads up to 3 papers per call in parallel, then finishes and writes cite links", async () => {
    let running = 0;
    let peak = 0;
    const impl = llmMock.getMockImplementation();
    llmMock.mockImplementation((async (...args: unknown[]) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 10));
      running--;
      return (impl as (...a: unknown[]) => unknown)(...args);
    }) as never);
    const r1 = await call(notesRoute as never, "POST", `/api/research/${CID}/notes`, {}, { id: CID });
    expect(r1.body).toEqual({ done: 3, total: 3, remaining: 0 });
    expect(peak).toBeGreaterThan(1); // not one after the other
    const r2 = await call(notesRoute as never, "POST", `/api/research/${CID}/notes`, {}, { id: CID });
    expect(r2.body).toEqual({ done: 3, total: 3, remaining: 0 });
    const steps = db.table("jobs")[0].steps as { name: string; status: string }[];
    expect(steps.find((s) => s.name === "notes")?.status).toBe("done");
    const links = db.table("paper_links").map((l) => `${l.source_id}->${l.target_id}`).sort();
    expect(links).toEqual(["pa->pb", "pc->pa"]);
  });

  it("pauses the step when the shared AI quota is exhausted", async () => {
    const { QuotaExhaustedError } = await import("@/lib/errors");
    llmMock.mockRejectedValue(new QuotaExhaustedError(new Date("2030-01-01T10:00:00Z")));
    const r = await call(notesRoute as never, "POST", `/api/research/${CID}/notes`, {}, { id: CID });
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ error: "quota_exhausted", retryAfter: "2030-01-01T10:00:00.000Z" });
    expect(db.table("jobs")[0]).toMatchObject({ status: "paused", paused_until: "2030-01-01T10:00:00.000Z" });
  });
});
