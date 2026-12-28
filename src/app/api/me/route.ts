import { z } from "zod";
import { json, parseBody, withUser } from "@/lib/api";
import { getEntitlements, lengthAllowed } from "@/lib/entitlements";
import { HttpError } from "@/lib/errors";

export const GET = withUser(async ({ user, profile }) => {
  const entitlements = await getEntitlements(user.id);
  return json({ profile, entitlements });
});

const patch = z.object({
  display_name: z.string().trim().min(1).max(80).optional(),
  username: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{3,30}$/, "3–30 lowercase letters, numbers or _")
    .nullable()
    .optional(),
  bio: z.string().max(500).nullable().optional(),
  default_level: z.enum(["beginner", "professional"]).optional(),
  default_length: z.enum(["short", "medium", "long"]).optional(),
});

export const PATCH = withUser(async ({ req, supabase, user }) => {
  const body = await parseBody(req, patch);
  if (body.default_length) {
    const ent = await getEntitlements(user.id);
    if (!lengthAllowed(ent, body.default_length)) {
      throw new HttpError(403, "feature_disabled", `Your plan allows up to "${ent.max_length}" length`, { feature: "max_length" });
    }
  }
  const { error } = await supabase.from("profiles").update(body).eq("id", user.id);
  if (error) {
    if (error.code === "23505") throw new HttpError(409, "username_taken", "That username is taken");
    throw error;
  }
  return json({ ok: true });
});
