import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { gmailSmtpSender } from "./gmail-smtp";
import type { EmailSender } from "./types";
import { templates, type TemplateName } from "./templates";

let override: EmailSender | null = null;
/** Tests can swap the sender. */
export function setEmailSender(s: EmailSender | null) {
  override = s;
}

export function getEmailSender(): EmailSender | null {
  return override ?? gmailSmtpSender();
}

/** Renders a template, sends it and writes email_log. Never throws: returns ok=false on failure. */
export async function sendEmail<T extends TemplateName>(
  to: string,
  template: T,
  vars: Parameters<(typeof templates)[T]>[0],
): Promise<{ ok: boolean; error?: string }> {
  const sender = getEmailSender();
  const rendered = (templates[template] as (v: typeof vars) => { subject: string; html: string; text: string })(vars);
  let ok = false;
  let error: string | undefined;
  if (!sender) {
    error = "email not configured (SMTP_USER/SMTP_PASS)";
  } else {
    try {
      await sender.send({ to, ...rendered });
      ok = true;
    } catch (e) {
      error = (e as Error).message.slice(0, 500);
    }
  }
  try {
    await createAdminClient().from("email_log").insert({ to_email: to, template, status: ok ? "sent" : "failed", error: error ?? null });
  } catch {
    // logging must not break the caller
  }
  return { ok, error };
}
