import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { getSetting } from "@/lib/settings";

export type OnboardResult =
  | { ok: true; created: boolean; role: "user" | "admin" }
  | { ok: false; reason: "invite_required" | "suspended" };

export const INVITE_COOKIE = "paperyth_invite";

type InviteRow = {
  id: string;
  email: string | null;
  used_by: string | null;
  expires_at?: string | null;
};

/** Unused and not past its expiry. (Invites from before expiry existed have none: still valid.) */
export function inviteUsable(inv: InviteRow, now = Date.now()): boolean {
  if (inv.used_by) return false;
  return !inv.expires_at || new Date(inv.expires_at).getTime() > now;
}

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
  const { data: existing } = await db
    .from("profiles")
    .select("id, role, suspended")
    .eq("id", user.id)
    .maybeSingle();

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
    const candidates: string[] = [];
    if (code) {
      const { data } = await db
        .from("invites")
        .select("*")
        .eq("code", code)
        .is("used_by", null)
        .maybeSingle();
      const inv = data as InviteRow | null;
      // A code sent to an email works only for that email.
      if (inv && inviteUsable(inv) && (!inv.email || inv.email.toLowerCase() === email))
        candidates.push(inv.id);
    }
    if (email) {
      const { data } = await db
        .from("invites")
        .select("*")
        .ilike("email", email)
        .is("used_by", null);
      for (const inv of (data ?? []) as InviteRow[])
        if (inviteUsable(inv) && !candidates.includes(inv.id)) candidates.push(inv.id);
    }
    // Claim it in one step that only succeeds while it is still unused: if two people
    // sign up with the same code at the same moment, exactly one of them gets it.
    for (const id of candidates) {
      const { data: claimed } = await db
        .from("invites")
        .update({ used_by: user.id, used_at: new Date().toISOString() })
        .eq("id", id)
        .is("used_by", null)
        .select("id");
      if ((claimed as unknown[] | null)?.length) {
        inviteId = id;
        break;
      }
    }
    if (!inviteId) {
      await db.auth.admin.deleteUser(user.id).catch(() => undefined);
      return { ok: false, reason: "invite_required" };
    }
  }

  const role = bootstrap ? "admin" : "user";
  const displayName = user.name?.trim() || (email ? email.split("@")[0] : "Researcher");
  const { error } = await db
    .from("profiles")
    .insert({ id: user.id, email, display_name: displayName, role });
  if (error && !error.message.includes("duplicate")) {
    // Give the invite back so the person can try again.
    if (inviteId)
      await db
        .from("invites")
        .update({ used_by: null, used_at: null })
        .eq("id", inviteId)
        .eq("used_by", user.id);
    throw error;
  }
  await db
    .from("user_plans")
    .upsert(
      { user_id: user.id, plan_id: "free", status: "active" },
      { onConflict: "user_id", ignoreDuplicates: true },
    );
  return { ok: true, created: true, role };
}
