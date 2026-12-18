import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { getSetting } from "@/lib/settings";

export type OnboardResult =
  | { ok: true; created: boolean; role: "user" | "admin" }
  | { ok: false; reason: "invite_required" | "suspended" };

export const INVITE_COOKIE = "paperyth_invite";

export function isBootstrapAdmin(email: string | null | undefined) {
  const boot = env.adminBootstrapEmail();
  return Boolean(boot && email && email.toLowerCase() === boot);
}

/**
 * Makes sure a signed-in auth user has a profile and a plan.
 * - Existing profile: blocks suspended users.
 * - New user: passes the invite gate (when invite_only is on) using an invite code,
 *   an invite addressed to their email, or ADMIN_BOOTSTRAP_EMAIL. Otherwise the
 *   auth user is removed so nothing lingers, and the caller shows "invite required".
 */
export async function ensureProfile(
  user: { id: string; email: string | null; name?: string | null },
  inviteCode?: string | null,
): Promise<OnboardResult> {
  const db = createAdminClient();
  const email = user.email?.toLowerCase() ?? null;
  const { data: existing } = await db.from("profiles").select("id, role, suspended").eq("id", user.id).maybeSingle();

  if (existing) {
    const p = existing as { role: "user" | "admin"; suspended: boolean };
    if (p.suspended) return { ok: false, reason: "suspended" };
    if (p.role !== "admin" && isBootstrapAdmin(email)) {
      await db.from("profiles").update({ role: "admin" }).eq("id", user.id);
      return { ok: true, created: false, role: "admin" };
    }
    return { ok: true, created: false, role: p.role };
  }

  const bootstrap = isBootstrapAdmin(email);
  let inviteId: string | null = null;
  if (!bootstrap && (await getSetting("invite_only"))) {
    const code = inviteCode?.trim().toUpperCase();
    if (code) {
      const { data } = await db.from("invites").select("id, email").eq("code", code).is("used_by", null).maybeSingle();
      const inv = data as { id: string; email: string | null } | null;
      if (inv && (!inv.email || inv.email.toLowerCase() === email)) inviteId = inv.id;
    }
    if (!inviteId && email) {
      const { data } = await db.from("invites").select("id").ilike("email", email).is("used_by", null).limit(1);
      inviteId = (data as { id: string }[] | null)?.[0]?.id ?? null;
    }
    if (!inviteId) {
      await db.auth.admin.deleteUser(user.id).catch(() => undefined);
      return { ok: false, reason: "invite_required" };
    }
  }

  const role = bootstrap ? "admin" : "user";
  const displayName = user.name?.trim() || (email ? email.split("@")[0] : "Researcher");
  const { error } = await db.from("profiles").insert({ id: user.id, email, display_name: displayName, role });
  if (error && !error.message.includes("duplicate")) throw error;
  await db.from("user_plans").upsert({ user_id: user.id, plan_id: "free", status: "active" }, { onConflict: "user_id", ignoreDuplicates: true });
  if (inviteId) {
    await db.from("invites").update({ used_by: user.id, used_at: new Date().toISOString() }).eq("id", inviteId);
  }
  return { ok: true, created: true, role };
}
