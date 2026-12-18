import { z } from "zod";

export const generateQuizSchema = z.object({
  /** Continue writing an unfinished bank (no new quiz is counted). */
  quizId: z.string().uuid().optional(),
  /** Write a new bank even if one exists. */
  fresh: z.boolean().optional(),
});

export const gradeSchemaBody = z
  .object({
    question_id: z.string().min(1).max(20),
    answer: z.string().trim().max(4000).optional(),
    rating: z.enum(["again", "hard", "good", "easy"]).optional(),
  })
  .refine((b) => b.answer !== undefined || b.rating !== undefined, { message: "Give an answer or a rating" });
