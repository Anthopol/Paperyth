import { z } from "zod";

export const anchorSchema = z.object({
  from: z.number().int().min(0),
  to: z.number().int().min(0),
  quote: z.string().min(1).max(5000),
  prefix: z.string().max(200),
  suffix: z.string().max(200),
});

export const createAnnotationSchema = z.object({
  kind: z.enum(["highlight", "note"]),
  anchor: anchorSchema,
  body: z.string().max(10_000).nullable().optional(),
  audio_url: z.string().max(500).nullable().optional(),
  color: z.enum(["yellow", "blue", "green", "pink"]).nullable().optional(),
});

export const updateAnnotationSchema = z.object({
  body: z.string().max(10_000).nullable().optional(),
  anchor: anchorSchema.optional(),
  color: z.enum(["yellow", "blue", "green", "pink"]).nullable().optional(),
});
