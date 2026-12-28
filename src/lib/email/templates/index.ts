import { baseTemplate, button, escapeHtml } from "./base";
import type { EmailMessage } from "../types";

type Rendered = Omit<EmailMessage, "to">;

export const templates = {
  invite(o: { inviterName: string; code: string; signInUrl: string }): Rendered {
    return {
      subject: "You're invited to Paperyth",
      text: `${o.inviterName} invited you to Paperyth.\nYour invite code: ${o.code}\nSign in: ${o.signInUrl}`,
      html: baseTemplate({
        title: "Invitation",
        preheader: "Your invite code is inside",
        bodyHtml: `<p>${escapeHtml(o.inviterName)} invited you to <strong>Paperyth</strong>. Paperyth turns a research idea into a long, cited review of real papers, from any field.</p>
<p>Your invite code: <code style="font-size:18px;letter-spacing:.15em">${escapeHtml(o.code)}</code></p>${button(o.signInUrl, "Sign in")}`,
      }),
    };
  },
  adminCode(o: { code: string; minutes: number }): Rendered {
    return {
      subject: `Paperyth admin code: ${o.code}`,
      text: `Your admin verification code is ${o.code}. It expires in ${o.minutes} minutes. If this wasn't you, secure your account now.`,
      html: baseTemplate({
        title: "Admin verification",
        bodyHtml: `<p>Your admin verification code:</p><p style="font-family:Menlo,Consolas,monospace;font-size:28px;letter-spacing:.3em">${escapeHtml(o.code)}</p><p>It expires in ${o.minutes} minutes. If this wasn't you, secure your account now.</p>`,
      }),
    };
  },
  adminStepUpUsed(o: { when: string; method: string }): Rendered {
    return {
      subject: "Paperyth: admin access via fallback",
      text: `Admin access was granted using ${o.method} at ${o.when}. If this wasn't you, change your sign-in methods now.`,
      html: baseTemplate({
        title: "Security notice",
        bodyHtml: `<p>Admin access was granted using <strong>${escapeHtml(o.method)}</strong> at ${escapeHtml(o.when)}.</p><p>If this wasn't you, change your sign-in methods now.</p>`,
      }),
    };
  },
  moderation(o: { title: string; reason: string }): Rendered {
    return {
      subject: "Your public Paperyth page was unpublished",
      text: `Your page "${o.title}" was unpublished by a moderator. Reason: ${o.reason}`,
      html: baseTemplate({
        title: "Moderation",
        bodyHtml: `<p>Your page <em>${escapeHtml(o.title)}</em> was unpublished by a moderator.</p><p>Reason: ${escapeHtml(o.reason)}</p><p>It's still in your library and you can edit it.</p>`,
      }),
    };
  },
  receipt(o: { planName: string; amount: string; reference: string }): Rendered {
    return {
      subject: `Receipt: Paperyth ${o.planName}`,
      text: `Thanks. We received ${o.amount} for ${o.planName}. Reference: ${o.reference}`,
      html: baseTemplate({
        title: "Receipt",
        bodyHtml: `<p>Thanks. We received <strong>${escapeHtml(o.amount)}</strong> for <strong>${escapeHtml(o.planName)}</strong>.</p><p style="font-family:Menlo,Consolas,monospace;font-size:12px">Reference: ${escapeHtml(o.reference)}</p>`,
      }),
    };
  },
  notice(o: { subject: string; body: string }): Rendered {
    return {
      subject: o.subject,
      text: o.body,
      html: baseTemplate({ title: "Notice", bodyHtml: `<p>${escapeHtml(o.body)}</p>` }),
    };
  },
};

export type TemplateName = keyof typeof templates;
