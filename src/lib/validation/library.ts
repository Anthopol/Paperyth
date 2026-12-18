import { z } from "zod";

export const libraryQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(60).optional(),
  sort: z.enum(["created", "title", "opened", "papers"]).default("created"),
  dir: z.enum(["asc", "desc"]).default("desc"),
});

export const graphQuerySchema = z.object({
  tag: z.string().trim().max(60).optional(),
  from: z.coerce.number().int().min(1000).max(3000).optional(),
  to: z.coerce.number().int().min(1000).max(3000).optional(),
});
