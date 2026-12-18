import "server-only";
import nodemailer from "nodemailer";
import { env } from "@/lib/env";
import type { EmailSender } from "./types";

export function gmailSmtpSender(): EmailSender | null {
  const user = env.smtpUser();
  const pass = env.smtpPass();
  if (!user || !pass) return null;
  const port = env.smtpPort();
  const transport = nodemailer.createTransport({
    host: env.smtpHost(),
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  return {
    id: "gmail-smtp",
    async send(msg) {
      await transport.sendMail({
        from: `"${env.emailFromName()}" <${user}>`,
        to: msg.to,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      });
    },
  };
}
