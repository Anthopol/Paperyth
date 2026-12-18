import { z } from "zod";
import type { ChatMessage } from "../types";

export const questionSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    type: z.enum(["mcq", "short", "flashcard", "spoken"]),
    prompt: z.string().min(1),
    options: z.array(z.string()).nullable().optional().transform((v) => v ?? null),
    answer: z.string().min(1),
    explanation: z.string().default(""),
    section_index: z.number().int().min(0).default(0),
    aliases: z.array(z.string()).default([]),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  })
  .refine((q) => q.type !== "mcq" || (q.options?.length === 4 && q.options.includes(q.answer)), {
    message: "mcq needs exactly 4 options and the answer must be one of them",
  });
export type QuizQuestion = z.infer<typeof questionSchema>;

export const quizSchema = z.object({ questions: z.array(questionSchema).min(5).max(40) });

export function quizPrompt(i: { synthesisCompact: string; count?: number }): ChatMessage[] {
  return [
    { role: "system", content: "You write a rigorous quiz that tests real understanding of a synthesis, not trivia." },
    {
      role: "user",
      content: `Synthesis (section headings + text, with citation aliases): ${i.synthesisCompact}
Choose the best mix for this content: mostly "mcq", plus some "short", "flashcard" and "spoken".
Return JSON: { "questions": [{
  "id": string, "type": "mcq"|"short"|"flashcard"|"spoken",
  "prompt": string,
  "options": string[] | null,          // mcq only, 4 options
  "answer": string,                    // correct option text, model answer, or card back
  "explanation": string,
  "section_index": number,
  "aliases": string[],
  "difficulty": 1|2|3 }] }
Write ${i.count ?? 24} questions.`,
    },
  ];
}

export const gradeSchema = z.object({
  score: z.number().min(0).max(1),
  correct: z.boolean(),
  feedback: z.string().max(600),
});
export type GradeResult = z.infer<typeof gradeSchema>;

export function gradePrompt(i: { prompt: string; answer: string; learnerAnswer: string }): ChatMessage[] {
  return [
    { role: "system", content: "You mark a learner's answer fairly and kindly but strictly on substance." },
    {
      role: "user",
      content: `Question: ${i.prompt}
Model answer: ${i.answer}
Learner answer: ${i.learnerAnswer}   // may be a speech transcript; ignore filler words
Return JSON: { "score": number /*0–1*/, "correct": boolean, "feedback": string /*≤2 sentences: what was right, what was missing*/ }`,
    },
  ];
}
