export type Question = {
  id: string;
  type: "mcq" | "short" | "flashcard" | "spoken";
  prompt: string;
  options: string[] | null;
  answer: string;
  explanation: string;
  section_index: number;
  aliases: string[];
  difficulty: 1 | 2 | 3;
};

export type PlayItem = { quizId: string; question: Question; collectionId: string | null; title?: string };

export type GradeResult = { correct: boolean; score: number; feedback: string; answer: string; explanation: string; section_index: number; aliases: string[]; nextDue: string | null };

export type RefMap = Record<string, { label: string; paperId: string | null; documentId: string | null }>;
