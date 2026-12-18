import { z } from "zod";
import { planSchema } from "@/lib/llm/prompts/plan";

const year = z.number().int().min(1000).max(2100);

export const createResearchSchema = z
  .object({
    topic: z.string().trim().min(3, "Describe your idea in a few words").max(1000),
    thesis: z.string().trim().max(1500).optional().nullable(),
    yearFrom: year.optional().nullable(),
    yearTo: year.optional().nullable(),
    level: z.enum(["beginner", "professional"]),
    length: z.enum(["short", "medium", "long"]).default("long"),
  })
  .refine((v) => !v.yearFrom || !v.yearTo || v.yearFrom <= v.yearTo, { message: "From year must be before To year", path: ["yearTo"] });

export const planBodySchema = z.object({ plan: planSchema.optional() });

const vec = z.array(z.number().finite()).length(384);
export const rankBodySchema = z.object({
  intentEmbedding: vec.optional(),
  embeddings: z.record(z.string().uuid(), vec).optional(),
});

export const curateSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("keep"), alias: z.string().regex(/^P\d+$/) }),
  z.object({ action: z.literal("remove"), alias: z.string().regex(/^P\d+$/) }),
  z.object({ action: z.literal("restore"), alias: z.string().regex(/^P\d+$/) }),
  z.object({ action: z.literal("keep_all") }),
  z.object({ action: z.literal("confirm") }),
  z.object({ action: z.literal("add"), paperId: z.string().uuid() }),
  z.object({
    action: z.literal("upload"),
    title: z.string().trim().min(1).max(500),
    authors: z.string().trim().max(500).optional().nullable(),
    year: year.optional().nullable(),
    text: z.string().min(200, "The PDF had almost no extractable text").max(400_000),
    embedding: vec.optional(),
  }),
]);

export const searchMoreSchema = z.object({ query: z.string().trim().min(2).max(200) });
