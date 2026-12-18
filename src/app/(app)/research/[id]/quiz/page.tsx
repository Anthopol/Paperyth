import type { Metadata } from "next";
import { QuizWorkspace } from "@/features/quiz/quiz-workspace";

export const metadata: Metadata = { title: "Quiz" };

export default async function QuizPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QuizWorkspace collectionId={id} />;
}
