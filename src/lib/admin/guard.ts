import "server-only";
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorResponse, requireUser, type AuthedContext } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSetting } from "@/lib/settings";
import { HttpError } from "@/lib/errors";
import { audit } from "./audit";

export type AdminCheck = { ok: true; via: "aal2" | "step_up" } | { ok: false; reason: "not_admin" | "mfa_required" };

/** Admin = role admin AND (aal2, or a live step-up bound to this session). */
export async function checkAdmin(user: { id: string; aal: string | null; sessionId: string | null }, role: string, db: SupabaseClient = createAdminClient(), now = new Date()): Promise<AdminCheck> {
  if (role !== "admin") return { ok: false, reason: "not_admin" };
  if (user.aal === "aal2") return { ok: true, via: "aal2" };
  if (user.sessionId) {
    const { data } = await db.from("admin_step_up").select("id").eq("user_id", user.id).eq("session_id", user.sessionId).gt("expires_at", now.toISOString()).limit(1);
    if ((data ?? []).length) return { ok: true, via: "step_up" };
  }
  return { ok: false, reason: "mfa_required" };
}

export type AdminContext<P> = AuthedContext<P> & {
  /** Service-role client (admin tables have no RLS policies). */
  db: SupabaseClient;
  audit: (action: string, target: string | null, details?: Record<string, unknown>) => Promise<void>;
};

/** Wraps an admin route: 404 for non-admins (the area isn't advertised), 403 mfa_required without the second factor. */
export function withAdmin<P = Record<string, never>>(handler: (ctx: AdminContext<P>) => Promise<Response>) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      const supabase = await createClient();
      const { user, profile } = await requireUser(supabase);
      const db = createAdminClient();
      const check = await checkAdmin(user, profile.role, db);
      if (!check.ok) {
        if (check.reason === "not_admin") throw new HttpError(404, "not_found");
        throw new HttpError(403, "mfa_required", "Verify with your passkey or authenticator app first", { emailFallback: await getSetting("admin_email_fallback") });
      }
      const params = context?.params ? await context.params : ({} as P);
      return await handler({ req, supabase, user, profile, params, db, audit: (action, target, details) => audit(db, user.id, action, target, details) });
    } catch (err) {
      return errorResponse(err);
    }
  };
}
