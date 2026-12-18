import { json, withUser } from "@/lib/api";
import { quizItems, type QuizRow, type StoredQuestion } from "@/lib/quiz/service";

type ReviewRow = { quiz_id: string; question_id: string; due_at: string; reps: number };
type QuizJoin = QuizRow & { syntheses: { title: string; collection_id: string } | { title: string; collection_id: string }[] | null };

/** Items due for review now, oldest first, with the question and where it came from. */
export const GET = withUser(async ({ supabase }) => {
  const now = new Date();
  const week = new Date(now.getTime() + 7 * 86_400_000).toISOString();
  const [{ data: due }, { count: upcoming }] = await Promise.all([
    supabase.from("review_items").select("quiz_id, question_id, due_at, reps").lte("due_at", now.toISOString()).order("due_at").limit(30),
    supabase.from("review_items").select("question_id", { count: "exact", head: true }).gt("due_at", now.toISOString()).lte("due_at", week),
  ]);
  const rows = (due ?? []) as ReviewRow[];
  const ids = [...new Set(rows.map((r) => r.quiz_id))];
  const { data: quizzes } = ids.length ? await supabase.from("quizzes").select("id, questions, syntheses(title, collection_id)").in("id", ids) : { data: [] };
  const byId = new Map(((quizzes ?? []) as QuizJoin[]).map((q) => [q.id, q]));
  const items = rows
    .map((r) => {
      const quiz = byId.get(r.quiz_id);
      const question = quiz && quizItems(quiz.questions).items.find((x: StoredQuestion) => x.id === r.question_id);
      if (!quiz || !question) return null;
      const syn = Array.isArray(quiz.syntheses) ? quiz.syntheses[0] : quiz.syntheses;
      return { quiz_id: r.quiz_id, due_at: r.due_at, reps: r.reps, title: syn?.title ?? "Research", collection_id: syn?.collection_id ?? null, question };
    })
    .filter(Boolean);
  return json({ items, upcoming: upcoming ?? 0 });
});
