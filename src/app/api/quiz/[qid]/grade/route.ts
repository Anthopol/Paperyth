import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { gradeSchemaBody } from "@/lib/validation/quiz";
import { normalise, quizItems, type QuizRow } from "@/lib/quiz/service";
import { FLASH_RATINGS, qualityOf, sm2, type Sm2State } from "@/lib/quiz/sm2";
import { gradePrompt, gradeSchema } from "@/lib/llm/prompts/quiz";
import { aiForUser } from "@/lib/llm/user-call";
import { HttpError } from "@/lib/errors";

export const maxDuration = 30;
type P = { qid: string };

/**
 * Marks one answer. MCQ is checked here, flashcards are self-rated, short and
 * spoken answers are marked by the AI. Misses enter the Review queue (SM-2).
 */
export const POST = withUser<P>(async ({ req, supabase, user, params }) => {
  const qid = parseParams(params.qid, uuid);
  const body = await parseBody(req, gradeSchemaBody);
  const { data } = await supabase.from("quizzes").select("*").eq("id", qid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "Quiz not found");
  const q = quizItems((data as QuizRow).questions).items.find((x) => x.id === body.question_id);
  if (!q) throw new HttpError(404, "not_found", "Question not found");

  let correct: boolean;
  let score: number;
  let feedback: string;
  let quality: number;
  if (q.type === "flashcard") {
    if (!body.rating)
      throw new HttpError(400, "invalid_body", "Rate the card: again, hard, good or easy");
    quality = FLASH_RATINGS[body.rating];
    correct = body.rating !== "again";
    score = quality / 5;
    feedback = q.explanation;
  } else if (q.type === "mcq") {
    if (!body.answer) throw new HttpError(400, "invalid_body", "Pick an option");
    correct = normalise(body.answer) === normalise(q.answer);
    score = correct ? 1 : 0;
    feedback = q.explanation;
    quality = correct ? 4 : 1;
  } else {
    if (!body.answer) throw new HttpError(400, "invalid_body", "Write or say an answer");
    if (normalise(body.answer) === normalise(q.answer)) {
      // Word for word the model answer: no need to ask the AI.
      correct = true;
      score = 1;
      feedback = q.explanation;
      quality = 5;
    } else {
      const r = await aiForUser(user.id, {
        task: "grade",
        messages: gradePrompt({ prompt: q.prompt, answer: q.answer, learnerAnswer: body.answer }),
        schema: gradeSchema,
        maxTokens: 400,
      });
      ({ correct, score, feedback } = r.data);
      quality = qualityOf(r.data);
    }
  }

  await supabase
    .from("quiz_attempts")
    .insert({
      quiz_id: qid,
      user_id: user.id,
      question_id: q.id,
      answer: body.answer ?? body.rating ?? null,
      correct,
      score,
      feedback,
    });

  const { data: existing } = await supabase
    .from("review_items")
    .select("ease, interval_days, reps")
    .eq("quiz_id", qid)
    .eq("question_id", q.id)
    .maybeSingle();
  let nextDue: string | null = null;
  if (existing || quality < 3) {
    const next = sm2(
      (existing as Sm2State | null) ?? { ease: 2.5, interval_days: 0, reps: 0 },
      quality,
    );
    nextDue = next.due_at;
    await supabase
      .from("review_items")
      .upsert(
        { user_id: user.id, quiz_id: qid, question_id: q.id, ...next },
        { onConflict: "user_id,quiz_id,question_id" },
      );
  }
  return json({
    correct,
    score,
    feedback,
    answer: q.answer,
    explanation: q.explanation,
    section_index: q.section_index,
    aliases: q.aliases,
    nextDue,
  });
});
