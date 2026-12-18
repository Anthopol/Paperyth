import { json, withUser } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSetting } from "@/lib/settings";
import { CODE_MINUTES, issueEmailCode } from "@/lib/admin/codes";
import { audit } from "@/lib/admin/audit";
import { sendEmail } from "@/lib/email/send";
import { HttpError } from "@/lib/errors";

/** Emails a 6-digit admin code. Only when admin_email_fallback is on, only to admins. */
export const POST = withUser(async ({ user, profile }) => {
  if (profile.role !== "admin") throw new HttpError(404, "not_found");
  if (!(await getSetting("admin_email_fallback"))) throw new HttpError(403, "fallback_disabled", "Email codes are switched off. Use your passkey or authenticator app.");
  const to = profile.email ?? user.email;
  if (!to) throw new HttpError(400, "no_email", "Your account has no email address");
  const db = createAdminClient();
  const code = await issueEmailCode(db, user.id, "admin_step_up");
  const sent = await sendEmail(to, "adminCode", { code, minutes: CODE_MINUTES });
  await audit(db, user.id, "admin.step_up.code_sent", user.id, { ok: sent.ok });
  if (!sent.ok) throw new HttpError(502, "email_failed", "Couldn't send the email. Use your passkey or authenticator app.");
  return json({ ok: true, minutes: CODE_MINUTES });
});
