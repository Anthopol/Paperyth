import { z } from "zod";

const int = z.number().int().min(-1).max(1_000_000);
/** Partial entitlements: plans and per-user overrides. -1 = unlimited for numeric limits. */
export const entitlementsSchema = z
  .object({
    syntheses_per_day: int,
    syntheses_per_month: int,
    max_length: z.enum(["short", "medium", "long"]),
    podcast_mode: z.boolean(),
    quiz_generations_per_day: int,
    uploads_per_month: int,
    cloud_audio_mb: int,
    public_pages: z.boolean(),
    ai_requests_per_day: int,
    ai_tier: z.enum(["free_only", "paid_first"]),
  })
  .partial()
  .strict();

export const stepUpVerifySchema = z.object({ method: z.enum(["email", "recovery"]), code: z.string().trim().min(6).max(20) });

export const userPatchSchema = z
  .object({
    plan_id: z.string().min(1).max(40).optional(),
    overrides: entitlementsSchema.optional(),
    suspended: z.boolean().optional(),
    role: z.enum(["user", "admin"]).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: "Nothing to change" });

export const inviteSchema = z.object({ email: z.email().max(200).optional() });

const TASKS = ["plan", "note", "outline", "section", "quiz", "grade", "podcast", "tags", "test"] as const;
export const providerSchema = z.object({
  provider: z.string().trim().min(2).max(40).regex(/^[a-z0-9_-]+$/),
  model: z.string().trim().max(200).nullable().optional(),
  tasks: z.array(z.enum(TASKS)).max(TASKS.length).optional(),
  priority: z.number().int().min(0).max(10_000).optional(),
  enabled: z.boolean().optional(),
  is_paid: z.boolean().optional(),
  rpm: z.number().int().min(0).max(100_000).nullable().optional(),
  rpd: z.number().int().min(0).max(10_000_000).nullable().optional(),
  tpm: z.number().int().min(0).max(100_000_000).nullable().optional(),
  cost_in_per_m: z.number().min(0).max(1000).optional(),
  cost_out_per_m: z.number().min(0).max(1000).optional(),
  tiers: z.array(z.enum(["free_only", "paid_first"])).optional(),
});
export const providerPatchSchema = providerSchema.partial();

export const planSchema = z.object({
  id: z.string().trim().min(2).max(40).regex(/^[a-z0-9_-]+$/),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).nullable().optional(),
  entitlements: entitlementsSchema,
  is_public: z.boolean().optional(),
  sort: z.number().int().min(0).max(1000).optional(),
  active: z.boolean().optional(),
});
export const planPatchSchema = planSchema.omit({ id: true }).partial();

export const priceSchema = z.object({
  gateway: z.string().trim().min(2).max(40),
  currency: z.string().trim().length(3).transform((s) => s.toUpperCase()),
  interval: z.enum(["month", "year"]),
  amount_minor: z.number().int().min(0).max(1_000_000_000),
  gateway_plan_code: z.string().trim().max(100).nullable().optional(),
  active: z.boolean().optional(),
});
export const pricePatchSchema = priceSchema.partial();

/** Each setting has its own type. */
export const settingSchemas = {
  payments_enabled: z.boolean(),
  invite_only: z.boolean(),
  grace_days: z.number().int().min(0).max(60),
  invite_expiry_days: z.number().int().min(1).max(90),
  passkeys_enabled: z.boolean(),
  admin_email_fallback: z.boolean(),
  active_gateways: z.array(z.string().min(2).max(40)).max(10),
  default_level: z.enum(["beginner", "professional"]),
  default_length: z.enum(["short", "medium", "long"]),
  flag_podcast_mode: z.boolean(),
  flag_public_pages: z.boolean(),
  flag_uploads: z.boolean(),
  flag_semantic_search: z.boolean(),
} as const;
export const settingPatchSchema = z.object({ key: z.enum(Object.keys(settingSchemas) as [keyof typeof settingSchemas, ...(keyof typeof settingSchemas)[]]), value: z.unknown() });

export const unpublishSchema = z.object({ reason: z.string().trim().min(3).max(500) });
