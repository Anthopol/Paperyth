import { beforeEach, describe, expect, it, vi } from "vitest";
import { llm } from "@/lib/llm";
import { sm2, qualityOf } from "@/lib/quiz/sm2";
import { cleanQuestions, citeText, parts, sectionChunks } from "@/lib/quiz/service";
import { gradeSchema, quizSchema, type QuizQuestion } from "@/lib/llm/prompts/quiz";
import type { AliasInfo, JSONNode } from "@/lib/citations/render";
import { GET as getQuiz, POST as genQuiz } from "@/app/api/research/[id]/quiz/route";
import { POST as grade } from "@/app/api/quiz/[qid]/grade/route";
import { GET as review } from "@/app/api/review/route";
import { resetDb, signIn } from "./helpers/state";
import { installEntitlements } from "./helpers/consume";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

vi.mock("@/lib/llm", () => ({ llm: vi.fn() }));
const llmMock = vi.mocked(llm);

const info = (alias: string): AliasInfo => ({
  alias,
  paperId: `paper-${alias}`,
  documentId: null,
  label: `Adeyemi (2019)`,
  surname: "Adeyemi",
  year: 2019,
  abstractOnly: false,
  uploaded: false,
});
const aliases = new Map([["P1", info("P1")]]);

function q(over: Partial<QuizQuestion> = {}): QuizQuestion {
  return {
    id: "1",
    type: "mcq",
    prompt: "Who argued X [[P1]]?",
    options: ["A", "B", "C", "D"],
    answer: "B",
    explanation: "See P1.",
    section_index: 0,
    aliases: ["P1"],
    difficulty: 2,
    ...over,
  };
}

describe("SM-2", () => {
  const start = { ease: 2.5, interval_days: 0, reps: 0 };
  const now = new Date("2026-01-01T00:00:00Z");
  it("brings a miss back tomorrow and lowers ease", () => {
    const r = sm2(start, 1, now);
    expect(r).toMatchObject({ reps: 0, interval_days: 1, due_at: "2026-01-02T00:00:00.000Z" });
    expect(r.ease).toBeLessThan(2.5);
  });
  it("spaces correct answers 1, 6, then interval × ease", () => {
    const a = sm2(start, 4, now);
    const b = sm2(a, 4, now);
    const c = sm2(b, 5, now);
    expect([a.interval_days, b.interval_days, c.interval_days]).toEqual([
      1,
      6,
      Math.round(6 * b.ease),
    ]);
  });
  it("never lets ease drop below 1.3", () => {
    let s = start;
    for (let i = 0; i < 20; i++) s = sm2(s, 0, now);
    expect(s.ease).toBe(1.3);
  });
  it("maps graded answers to quality", () => {
    expect(qualityOf({ correct: false, score: 0.1 })).toBe(1);
    expect(qualityOf({ correct: true, score: 1 })).toBe(5);
  });
});

describe("question bank", () => {
  it("accepts a valid quiz and rejects a broken MCQ", () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ ...q(), id: i }));
    expect(quizSchema.safeParse({ questions: five }).success).toBe(true);
    expect(
      quizSchema.safeParse({ questions: [...five.slice(1), { ...q(), answer: "Z" }] }).success,
    ).toBe(false);
    expect(
      gradeSchema.safeParse({ score: 0.5, correct: false, feedback: "Missed the date." }).success,
    ).toBe(true);
  });

  it("turns citation tokens into names and drops invented ones", () => {
    expect(citeText("Claim [[P1]] and [[P9]] or P9.", aliases)).toBe(
      "Claim (Adeyemi (2019)) and or.",
    );
    const [clean] = cleanQuestions([q({ aliases: ["p1", "P7"] })], aliases, 3, 0);
    expect(clean).toMatchObject({
      id: "q1",
      prompt: "Who argued X (Adeyemi (2019))?",
      aliases: ["P1"],
      explanation: "See Adeyemi (2019).",
    });
  });

  it("drops duplicates and MCQs whose answer isn't an option, clamps sections", () => {
    const out = cleanQuestions(
      [
        q(),
        q(),
        q({ prompt: "Other", answer: "E" }),
        q({ prompt: "Third", type: "short", options: null, section_index: 9 }),
      ],
      aliases,
      3,
      10,
    );
    expect(out.map((x) => x.id)).toEqual(["q11", "q12"]);
    expect(out[1].section_index).toBe(2);
  });

  it("splits long syntheses into up to four parts of similar size (about 6 questions per AI call)", () => {
    const para = (t: string): JSONNode => ({
      type: "paragraph",
      content: [{ type: "text", text: t }],
    });
    const h = (t: string): JSONNode => ({
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: t }],
    });
    const long: JSONNode = {
      type: "doc",
      content: [h("A"), para("x".repeat(8000)), h("B"), para("y".repeat(8000)), h("C"), para("z")],
    };
    expect(parts(sectionChunks(long)).map((p) => p.map((c) => c.heading))).toEqual([
      ["A"],
      ["B"],
      ["C"],
    ]);
    expect(parts(sectionChunks({ type: "doc", content: [h("A"), para("short")] }))).toHaveLength(1);
    const many: JSONNode = {
      type: "doc",
      content: "ABCDEFGHIJ".split("").flatMap((t) => [h(t), para(t.repeat(5000))]),
    };
    const split = parts(sectionChunks(many));
    expect(split).toHaveLength(4);
    expect(
      split
        .flat()
        .map((c) => c.heading)
        .join(""),
    ).toBe("ABCDEFGHIJ");
    // an unfinished older bank keeps its two-part split
    expect(parts(sectionChunks(many), 2)).toHaveLength(2);
  });
});

const CID = "11111111-1111-4111-8111-111111111111";
const SID = "22222222-2222-4222-8222-222222222222";
let db: FakeSupabase;
const bank = (n: number, start = 0) => ({
  data: {
    questions: [
      ...Array.from({ length: n - 2 }, (_, i) =>
        q({ id: String(start + i), prompt: `Question ${start + i}?` }),
      ),
      q({
        id: "s",
        type: "short",
        prompt: `Explain ${start}`,
        options: null,
        answer: "Because of looting.",
      }),
      q({ id: "f", type: "flashcard", prompt: `Card ${start}`, options: null, answer: "Back" }),
    ],
  },
  model: "m",
  provider: "gemini",
});

beforeEach(() => {
  llmMock.mockReset();
  const doc: JSONNode = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "One" }] },
      { type: "paragraph", content: [{ type: "text", text: "a".repeat(9000) }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Two" }] },
      { type: "paragraph", content: [{ type: "text", text: "b".repeat(9000) }] },
    ],
  };
  db = resetDb({
    collections: [{ id: CID, user_id: "user-1", topic: "Benin", tags: [] }],
    papers: [{ id: "paper-P1", title: "T", authors: [{ name: "Tunde Adeyemi" }], year: 2019 }],
    collection_papers: [
      {
        collection_id: CID,
        alias: "P1",
        paper_id: "paper-P1",
        document_id: null,
        status: "kept",
        is_abstract_only: false,
      },
    ],
    syntheses: [{ id: SID, collection_id: CID, user_id: "user-1", title: "Benin", doc }],
    quizzes: [],
    quiz_attempts: [],
    review_items: [],
  });
  signIn();
  installEntitlements(db);
});

const QURL = `http://localhost:3000/api/research/${CID}/quiz`;

async function makeQuiz() {
  llmMock.mockResolvedValueOnce(bank(12) as never).mockResolvedValueOnce(bank(12, 100) as never);
  const a = await call(genQuiz, "POST", QURL, {}, { id: CID });
  const b = await call(genQuiz, "POST", QURL, { quizId: a.body.quizId }, { id: CID });
  return { a, b, quizId: a.body.quizId as string };
}

describe("quiz routes", () => {
  it("writes the bank in two calls and counts one generation", async () => {
    const { a, b } = await makeQuiz();
    expect(a.body).toMatchObject({ complete: false, count: 12 });
    expect(b.body).toMatchObject({ complete: true, count: 24 });
    expect(llmMock).toHaveBeenCalledTimes(2);
    expect(db.table("usage_counters").find((u) => u.key === "quiz_generations_per_day")?.used).toBe(
      1,
    );
    // asking again returns the existing bank without AI
    const c = await call(genQuiz, "POST", QURL, {}, { id: CID });
    expect(c.body.complete).toBe(true);
    expect(llmMock).toHaveBeenCalledTimes(2);
    const g = await call(getQuiz, "GET", QURL, undefined, { id: CID });
    expect(g.body.quiz.questions).toHaveLength(24);
    expect(new Set(g.body.quiz.questions.map((x: { id: string }) => x.id)).size).toBe(24);
    expect(g.body.sections).toEqual(["One", "Two"]);
  });

  it("stops at the daily quiz limit", async () => {
    db.table("user_plans")[0].overrides = { quiz_generations_per_day: 0 };
    const r = await call(genQuiz, "POST", QURL, {}, { id: CID });
    expect(r.status).toBe(429);
    expect(r.body.error).toBe("limit_reached");
    expect(llmMock).not.toHaveBeenCalled();
  });

  it("scores MCQs on the server and queues misses for review", async () => {
    const { quizId } = await makeQuiz();
    const G = `http://localhost:3000/api/quiz/${quizId}/grade`;
    const right = await call(grade, "POST", G, { question_id: "q1", answer: "b" }, { qid: quizId });
    expect(right.body).toMatchObject({ correct: true, score: 1, nextDue: null });
    const wrong = await call(grade, "POST", G, { question_id: "q2", answer: "C" }, { qid: quizId });
    expect(wrong.body.correct).toBe(false);
    expect(wrong.body.nextDue).toBeTruthy();
    expect(db.table("review_items")).toHaveLength(1);
    expect(db.table("quiz_attempts")).toHaveLength(2);
  });

  it("marks short answers with the AI and rates flashcards", async () => {
    const { quizId } = await makeQuiz();
    const G = `http://localhost:3000/api/quiz/${quizId}/grade`;
    const qs = (await call(getQuiz, "GET", QURL, undefined, { id: CID })).body.quiz.questions as {
      id: string;
      type: string;
    }[];
    llmMock.mockResolvedValueOnce({
      data: { score: 0.3, correct: false, feedback: "You missed the looting." },
      model: "m",
      provider: "groq",
    } as never);
    const s = await call(
      grade,
      "POST",
      G,
      { question_id: qs.find((x) => x.type === "short")!.id, answer: "Because of trade" },
      { qid: quizId },
    );
    expect(s.body).toMatchObject({ correct: false, feedback: "You missed the looting." });
    expect(llmMock.mock.calls.at(-1)![0].task).toBe("grade");
    const f = await call(
      grade,
      "POST",
      G,
      { question_id: qs.find((x) => x.type === "flashcard")!.id, rating: "good" },
      { qid: quizId },
    );
    expect(f.body.correct).toBe(true);
    expect((await call(grade, "POST", G, { question_id: "q1" }, { qid: quizId })).status).toBe(400);
  });

  it("lists due review items with their question", async () => {
    const { quizId } = await makeQuiz();
    await call(
      grade,
      "POST",
      `http://localhost:3000/api/quiz/${quizId}/grade`,
      { question_id: "q3", answer: "A" },
      { qid: quizId },
    );
    db.table("review_items")[0].due_at = new Date(Date.now() - 1000).toISOString();
    const r = await call(review, "GET", "http://localhost:3000/api/review");
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ quiz_id: quizId, title: "Benin", collection_id: CID });
    expect(r.body.items[0].question.id).toBe("q3");
  });
});

describe("quiz: busy AI and instant marking", () => {
  it("a busy AI mid-bank keeps what's written; trying again continues the same bank and uses no second generation", async () => {
    const { QuotaExhaustedError } = await import("@/lib/errors");
    llmMock.mockResolvedValueOnce(bank(12) as never);
    const a = await call(genQuiz, "POST", QURL, {}, { id: CID });
    llmMock.mockRejectedValueOnce(new QuotaExhaustedError(new Date(Date.now() + 5000)) as never);
    const busy = await call(genQuiz, "POST", QURL, { quizId: a.body.quizId }, { id: CID });
    expect(busy.status).toBe(429);
    expect(busy.body.error).toBe("quota_exhausted");
    // the client's automatic retry
    llmMock.mockResolvedValueOnce(bank(12, 100) as never);
    const b = await call(genQuiz, "POST", QURL, { quizId: a.body.quizId }, { id: CID });
    expect(b.body).toMatchObject({ complete: true, count: 24, quizId: a.body.quizId });
    expect(db.table("quizzes")).toHaveLength(1);
    expect(db.table("usage_counters").find((u) => u.key === "quiz_generations_per_day")?.used).toBe(
      1,
    );
  });

  it("a written answer that matches the model answer is marked without the AI", async () => {
    const { quizId } = await makeQuiz();
    const calls = llmMock.mock.calls.length;
    const qs = (await call(getQuiz, "GET", QURL, undefined, { id: CID })).body.quiz.questions as {
      id: string;
      type: string;
    }[];
    const r = await call(
      grade,
      "POST",
      `http://localhost:3000/api/quiz/${quizId}/grade`,
      { question_id: qs.find((x) => x.type === "short")!.id, answer: "because of LOOTING" },
      { qid: quizId },
    );
    expect(r.body).toMatchObject({ correct: true, score: 1 });
    expect(llmMock.mock.calls.length).toBe(calls);
  });
});

describe("busy AI doesn't cost the user", () => {
  it("gives the daily AI request back when the free models were busy", async () => {
    const { QuotaExhaustedError } = await import("@/lib/errors");
    llmMock.mockRejectedValueOnce(new QuotaExhaustedError(new Date(Date.now() + 5000)) as never);
    const r = await call(genQuiz, "POST", QURL, {}, { id: CID });
    expect(r.status).toBe(429);
    expect(db.table("usage_counters").find((u) => u.key === "ai_requests_per_day")?.used ?? 0).toBe(
      0,
    );
  });
});
