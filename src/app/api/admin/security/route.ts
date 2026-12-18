import { json, withUser } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSetting } from "@/lib/settings";
import { checkAdmin } from "@/lib/admin/guard";
import { HttpError } from "@/lib/errors";

/** The admin's own security state (role only: this powers the verify screen and the wizard). */
export const GET = withUser(async ({ supabase, user, profile }) => {
  if (profile.role !== "admin") throw new HttpError(404, "not_found");
  const db = createAdminClient();
  const [{ data: factors }, { data: codes }, check, emailFallback] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    db.from("recovery_codes").select("id, used_at").eq("user_id", user.id),
    checkAdmin(user, profile.role, db),
    getSetting("admin_email_fallback"),
  ]);
  const verified = ((factors?.all ?? []) as { id: string; factor_type: string; status: string; friendly_name?: string; created_at?: string }[]).filter((f) => f.status === "verified");
  const rc = (codes ?? []) as { used_at: string | null }[];
  return json({
    aal: user.aal,
    verified: check.ok,
    via: check.ok ? check.via : null,
    factors: verified.map((f) => ({ id: f.id, type: f.factor_type, name: f.friendly_name ?? null, created_at: f.created_at ?? null })),
    recoveryCodes: { total: rc.length, remaining: rc.filter((r) => !r.used_at).length },
    emailFallback,
  });
});
