export type EmailMessage = { to: string; subject: string; html: string; text: string };

/** Email adapter. Gmail SMTP now; a Resend (or similar) adapter once there is a domain. */
export interface EmailSender {
  id: string;
  send(msg: EmailMessage): Promise<void>;
}
