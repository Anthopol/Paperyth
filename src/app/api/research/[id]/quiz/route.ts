import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { generateQuizSchema } from "@/lib/validation/quiz";
import { loadCollection } from "@/lib/research/collection";
import { loadSources } from "@/lib/synthesis/service";
import {
  BANK_SIZE,
  cleanQuestions,
  compact,
  loadOwnSynthesis,
  parts,
  quizItems,
  sectionChunks,
  type QuizRow,
} from "@/lib/quiz/service";
import { quizPrompt, quizSchema } from "@/lib/llm/prompts/quiz";
import { aiForUser } from "@/lib/llm/user-call";
import { consumeOrThrow } from "@/lib/entitlements";
import { HttpError } from "@/lib/errors";

export const maxDuration = 60;
type P = { id: string };

/** The latest question bank for this synthesis, with what the user already answered. */
export const GET = withUser<P>(async ({ supabase, params }) => {
  const id = parseParams(params.id, uuid);
  const syn = await loadOwnSynthesis(supabase, id);
  const { data } = await supabase
    .from("quizzes")
    .select("*")
    .eq("synthesis_id", syn.id)
    .order("created_at", { ascending: false })
    .limit(1);
  const row = (data ?? [])[0] as QuizRow | undefined;
  const sources = await loadSources(supabase, id);
  const references = Object.fromEntries(
    [...sources].map(([a, s]) => [
      a,
      { label: s.label, paperId: s.paperId, documentId: s.documentId },
    ]),
  );
  const sections = sectionChunks(syn.doc).map((c) => c.heading);
  if (!row) return json({ quiz: null, references, sections, title: syn.title });
  const q = quizItems(row.questions);
  const { data: attempts } = await supabase
    .from("quiz_attempts")
    .select("question_id, correct, created_at")
    .eq("quiz_id", row.id)
    .order("created_at");
  const last: Record<string, boolean | null> = {};
  for (const a of (attempts ?? []) as { question_id: string; correct: boolean | null }[])
    last[a.question_id] = a.correct;
  return json({
    quiz: {
      id: row.id,
      created_at: row.created_at,
      questions: q.items,
      complete: q.done >= q.parts,
    },
    last,
    references,
    sections,
    title: syn.title,
  });
});

/**
 * Writes the bank in at most two short AI calls. The first call counts one
 * quiz generation; the browser calls again with quizId until complete.
 */
export const POST = withUser<P>(async ({ req, supabase, user, params }) => {
  const id = parseParams(params.id, uuid);
  const body = await parseBody(req, generateQuizSchema);
  await loadCollection(supabase, id);
  const syn = await loadOwnSynthesis(supabase, id);
  const chunks = sectionChunks(syn.doc);
  if (!chunks.length) throw new HttpError(409, "empty", "The synthesis has no text to quiz on");
  const plan = parts(chunks);

  let row: QuizRow | undefined;
  if (body.quizId) {
    const { data } = await supabase
      .from("quizzes")
      .select("*")
      .eq("id", body.quizId)
      .eq("synthesis_id", syn.id)
      .maybeSingle();
    if (!data) throw new HttpError(404, "not_found", "Quiz not found");
    row = data as QuizRow;
  } else if (!body.fresh) {
    const { data } = await supabase
      .from("quizzes")
      .select("*")
      .eq("synthesis_id", syn.id)
      .order("created_at", { ascending: false })
      .limit(1);
    row = (data ?? [])[0] as QuizRow | undefined;
    if (row) {
      const q = quizItems(row.questions);
      if (q.done >= q.parts)
        return json({
          quizId: row.id,
          complete: true,
          count: q.items.length,
          parts: q.parts,
          done: q.done,
        });
    }
  }
  if (!row) {
    await consumeOrThrow(user.id, "quiz_generations_per_day");
    const { data, error } = await supabase
      .from("quizzes")
      .insert({
        synthesis_id: syn.id,
        user_id: user.id,
        questions: { items: [], parts: plan.length, done: 0 },
      })
      .select("*")
      .single();
    if (error) throw error;
    row = data as QuizRow;
  }

  const state = quizItems(row.questions);
  if (state.done >= state.parts)
    return json({
      quizId: row.id,
      complete: true,
      count: state.items.length,
      parts: state.parts,
      done: state.done,
    });
  // Same split the bank was started with (older banks used two parts).
  const split = state.parts === plan.length ? plan : parts(chunks, state.parts);
  const part = split[Math.min(state.done, split.length - 1)];
  const sources = await loadSources(supabase, id);
  const r = await aiForUser(user.id, {
    task: "quiz",
    messages: quizPrompt({
      synthesisCompact: compact(part),
      count: Math.round(BANK_SIZE / state.parts),
    }),
    schema: quizSchema,
    maxTokens: 6000,
  });
  const fresh = cleanQuestions(r.data.questions, sources, chunks.length, state.items.length);
  const next = { items: [...state.items, ...fresh], parts: state.parts, done: state.done + 1 };
  await supabase.from("quizzes").update({ questions: next }).eq("id", row.id);
  return json({
    quizId: row.id,
    complete: next.done >= next.parts,
    count: next.items.length,
    parts: next.parts,
    done: next.done,
  });
});
