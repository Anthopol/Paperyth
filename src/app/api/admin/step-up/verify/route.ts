import { json, parseBody, withUser } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSetting } from "@/lib/settings";
import { STEP_UP_MINUTES, grantStepUp, useRecoveryCode, verifyEmailCode } from "@/lib/admin/codes";
import { audit } from "@/lib/admin/audit";
import { sendEmail } from "@/lib/email/send";
import { stepUpVerifySchema } from "@/lib/validation/admin";
import { HttpError } from "@/lib/errors";

/** Email code (only if the fallback is on) or a recovery code → 15-minute admin step-up for this session. */
export const POST = withUser(async ({ req, user, profile }) => {
  if (profile.role !== "admin") throw new HttpError(404, "not_found");
  const body = await parseBody(req, stepUpVerifySchema);
  if (!user.sessionId) throw new HttpError(400, "no_session", "Sign in again");
  const db = createAdminClient();
  if (body.method === "email") {
    if (!(await getSetting("admin_email_fallback"))) throw new HttpError(403, "fallback_disabled", "Email codes are switched off");
    await verifyEmailCode(db, user.id, "admin_step_up", body.code);
  } else {
    await useRecoveryCode(db, user.id, body.code);
  }
  const method = body.method === "email" ? "email_code" : "recovery_code";
  await grantStepUp(db, user.id, user.sessionId, method);
  await audit(db, user.id, `admin.step_up.${method}`, user.id, { minutes: STEP_UP_MINUTES });
  const to = profile.email ?? user.email;
  if (to) await sendEmail(to, "adminStepUpUsed", { when: new Date().toUTCString(), method: method === "email_code" ? "an email code" : "a recovery code" });
  return json({ ok: true, minutes: STEP_UP_MINUTES });
});
