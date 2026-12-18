import { z } from "zod";

export const ownerSchema = z.object({
  ownerType: z.enum(["synthesis", "paper"]),
  ownerId: z.string().uuid(),
});

export const scriptSchema = ownerSchema.extend({
  mode: z.enum(["narrator", "podcast"]),
  /** Podcast mode writes one chapter per call. */
  chapter: z.number().int().min(0).max(200).optional(),
});

export const createAssetSchema = ownerSchema.extend({
  mode: z.enum(["narrator", "podcast"]),
  voice: z.string().max(60),
  size_bytes: z.number().int().positive().max(200 * 1024 * 1024),
  duration_s: z.number().int().min(0).max(24 * 3600),
  chapters: z.array(z.object({ heading: z.string().max(300), start: z.number().min(0) })).max(200),
});

export const updateAssetSchema = z.object({ position_s: z.number().min(0).max(24 * 3600) });
