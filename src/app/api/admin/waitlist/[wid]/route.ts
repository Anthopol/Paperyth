import { json, parseParams, uuid } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/errors";
import { randomBytes } from "node:crypto";

/** Invite someone from the waitlist (creates an invite, emails it, removes them from the list). */
export const POST = withAdmin<{ wid: string }>(async ({ db, user, profile, params, audit }) => {
  const wid = parseParams(params.wid, uuid);
  const { data } = await db.from("waitlist").select("id, email").eq("id", wid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found");
  const email = (data as { email: string }).email.toLowerCase();
  const code = randomBytes(6).toString("base64url").toUpperCase().replace(/[^A-Z0-9]/g, "X").slice(0, 8);
  const { error } = await db.from("invites").insert({ email, code, invited_by: user.id });
  if (error) throw error;
  const sent = await sendEmail(email, "invite", { inviterName: profile.display_name ?? "The Paperyth team", code, signInUrl: `${env.appUrl()}/sign-in?invite=${code}` });
  await db.from("waitlist").delete().eq("id", wid);
  await audit("waitlist.invited", email, { emailed: sent.ok });
  return json({ ok: true, emailed: sent.ok, code });
});

export const DELETE = withAdmin<{ wid: string }>(async ({ db, params, audit }) => {
  const wid = parseParams(params.wid, uuid);
  const { data } = await db.from("waitlist").select("email").eq("id", wid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found");
  await db.from("waitlist").delete().eq("id", wid);
  await audit("waitlist.removed", (data as { email: string }).email);
  return json({ ok: true });
});
