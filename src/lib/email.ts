import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { logger } from "./logger";

export type Email = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
};

let transport: Transporter | null | undefined;

function getTransport(): Transporter | null {
  if (transport !== undefined) return transport;
  const url = process.env.SMTP_URL;
  const opts = { url, connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000 } as SMTPTransport.Options;
  transport = url ? nodemailer.createTransport(opts) : null;
  return transport;
}

/**
 * Sends via SMTP (`SMTP_URL`): Mailpit locally and in CI, a real provider in
 * production. Without SMTP outside production, the email is logged instead.
 */
export async function sendEmail(mail: Email): Promise<void> {
  const t = getTransport();
  if (!t) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP_URL is not configured");
    logger.warn({ to: mail.to, subject: mail.subject, text: mail.text }, "email (not sent: SMTP_URL unset)");
    return;
  }
  await t.sendMail({ from: process.env.EMAIL_FROM ?? "Velpo <no-reply@velpo.local>", ...mail });
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
