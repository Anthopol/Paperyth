import { randomBytes } from "node:crypto";
import { json, parseBody } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { inviteSchema } from "@/lib/validation/admin";
import { getSetting } from "@/lib/settings";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";

function inviteCode() {
  return randomBytes(6).toString("base64url").toUpperCase().replace(/[^A-Z0-9]/g, "X").slice(0, 8);
}

/** Invites, waitlist and the invite-only switch. */
export const GET = withAdmin(async ({ db }) => {
  const [{ data: invites }, { data: waitlist }, inviteOnly] = await Promise.all([
    db.from("invites").select("*").order("created_at", { ascending: false }).limit(300),
    db.from("waitlist").select("*").order("created_at", { ascending: false }).limit(300),
    getSetting("invite_only"),
  ]);
  return json({ invites: invites ?? [], waitlist: waitlist ?? [], inviteOnly });
});

/** Creates an invite code; emails it when an address is given. */
export const POST = withAdmin(async ({ req, db, user, profile, audit }) => {
  const body = await parseBody(req, inviteSchema);
  const code = inviteCode();
  const email = body.email?.toLowerCase() ?? null;
  const { data, error } = await db.from("invites").insert({ email, code, invited_by: user.id }).select("*").single();
  if (error) throw error;
  let emailed = false;
  if (email) emailed = (await sendEmail(email, "invite", { inviterName: profile.display_name ?? "The Paperyth team", code, signInUrl: `${env.appUrl()}/sign-in?invite=${code}` })).ok;
  await audit("invite.created", email ?? code, { emailed });
  return json({ invite: data, emailed }, 201);
});
