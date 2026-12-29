import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { getSetting } from "@/lib/settings";

/** Within this window a repeat invite to the same address is treated as a double click: no second email. */
export const REINVITE_QUIET_MS = 10 * 60_000;

export function inviteCode() {
  return randomBytes(6)
    .toString("base64url")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "X")
    .slice(0, 8);
}

type Invite = {
  id: string;
  email: string | null;
  code: string;
  created_at: string;
  used_at: string | null;
  expires_at?: string | null;
};

/** When an invite sent now stops working (admin setting invite_expiry_days, default 14). */
export async function inviteExpiry(now = new Date()): Promise<string> {
  const days = Math.max(1, Number(await getSetting("invite_expiry_days")) || 14);
  return new Date(now.getTime() + days * 86_400_000).toISOString();
}

/**
 * Inserts an invite with its expiry. If the database doesn't have the expires_at
 * column yet (migration 0004 not applied), it still creates the invite rather than fail.
 */
export async function insertInvite(
  db: SupabaseClient,
  row: Record<string, unknown>,
  now = new Date(),
) {
  const first = await db
    .from("invites")
    .insert({ ...row, expires_at: await inviteExpiry(now) })
    .select("*")
    .single();
  if (first.error && /expires_at/.test(first.error.message ?? ""))
    return db.from("invites").insert(row).select("*").single();
  return first;
}

/**
 * Invites an email address exactly once. An open (unused) invite for the same
 * address is reused: within REINVITE_QUIET_MS nothing is sent again (a double
 * click or a retried request); later, the same code is emailed again as a
 * reminder. The database also allows only one open invite per address
 * (invites_one_open_per_email), so two requests at the same moment can't both insert.
 */
export async function inviteByEmail(
  db: SupabaseClient,
  opts: { email: string; invitedBy: string; inviterName: string; now?: Date },
): Promise<{ invite: Invite; emailed: boolean; status: "created" | "duplicate" | "resent" }> {
  const email = opts.email.trim().toLowerCase();
  const now = opts.now ?? new Date();
  const findOpen = async () => {
    const { data } = await db
      .from("invites")
      .select("*")
      .eq("email", email)
      .is("used_at", null)
      .order("created_at", { ascending: false })
      .limit(1);
    return ((data ?? []) as Invite[])[0] ?? null;
  };
  const send = async (code: string) =>
    (
      await sendEmail(email, "invite", {
        inviterName: opts.inviterName,
        code,
        signInUrl: `${env.appUrl()}/sign-in?invite=${code}`,
      })
    ).ok;

  const open = await findOpen();
  if (open) {
    if (now.getTime() - new Date(open.created_at).getTime() < REINVITE_QUIET_MS)
      return { invite: open, emailed: false, status: "duplicate" };
    // A reminder renews the code's expiry.
    const expires_at = await inviteExpiry(now);
    const { error: renewErr } = await db.from("invites").update({ expires_at }).eq("id", open.id);
    const emailed = await send(open.code);
    return { invite: renewErr ? open : { ...open, expires_at }, emailed, status: "resent" };
  }
  const { data, error } = await insertInvite(
    db,
    { email, code: inviteCode(), invited_by: opts.invitedBy, created_at: now.toISOString() },
    now,
  );
  if (error) {
    // Lost a race with an identical request: the other one sends the email.
    if ((error as { code?: string }).code === "23505") {
      const other = await findOpen();
      if (other) return { invite: other, emailed: false, status: "duplicate" };
    }
    throw error;
  }
  const invite = data as Invite;
  return { invite, emailed: await send(invite.code), status: "created" };
}
