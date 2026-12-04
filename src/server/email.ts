import "server-only";
import { Resend } from "resend";

/** Email sending is on once both the Resend key and the sender address are set. */
export function emailConfigured() {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

export type EmailMessage = { to: string; subject: string; html: string; text: string; idempotencyKey?: string };

/**
 * Send one email through Resend. Returns Resend's message id, or throws with Resend's reason.
 * The idempotency key makes Resend drop a repeat of the same message for 24 hours.
 */
export async function sendEmail(msg: EmailMessage): Promise<string> {
  if (!emailConfigured()) throw new Error("Email is not configured (RESEND_API_KEY / EMAIL_FROM)");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send(
    {
      from: process.env.EMAIL_FROM!,
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      ...(process.env.EMAIL_REPLY_TO ? { replyTo: process.env.EMAIL_REPLY_TO } : {}),
    },
    msg.idempotencyKey ? { idempotencyKey: msg.idempotencyKey } : undefined,
  );
  if (error || !data) throw new Error(error?.message ?? "Resend returned no message id");
  return data.id;
}
