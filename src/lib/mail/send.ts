import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { getMailConfig, type MailConfig } from "./config";

let cached: { key: string; transporter: Transporter } | null = null;

function transporterFor(cfg: MailConfig): Transporter {
  const key = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}`;
  if (cached?.key === key) return cached.transporter;
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
    requireTLS: !cfg.secure && cfg.port === 587,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  cached = { key, transporter };
  return transporter;
}

export type OutgoingMail = {
  to: string;
  replyTo?: string | { name: string; address: string };
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  /** Extra headers, e.g. In-Reply-To / References for threaded replies. */
  headers?: Record<string, string>;
  messageId?: string;
};

export function mailConfigured(): boolean {
  return getMailConfig() !== null;
}

/** Sends one email from the business mailbox. Throws on failure. */
export async function sendMail(m: OutgoingMail): Promise<void> {
  const cfg = getMailConfig();
  if (!cfg) throw new Error("SMTP is not configured");
  await transporterFor(cfg).sendMail({
    from: { name: cfg.fromName, address: cfg.user },
    to: m.to,
    replyTo: m.replyTo,
    subject: m.subject,
    text: m.text,
    html: m.html,
    ...(m.headers ? { headers: m.headers } : {}),
    ...(m.messageId ? { messageId: m.messageId } : {}),
    ...(m.attachments?.length ? { attachments: m.attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })) } : {}),
  });
}

/**
 * Builds the complete message once, sends exactly those bytes and returns them,
 * so the same message can also be stored in the mailbox's Sent folder.
 */
export async function sendMailWithCopy(m: OutgoingMail): Promise<Buffer> {
  const cfg = getMailConfig();
  if (!cfg) throw new Error("SMTP is not configured");
  const node = new MailComposer({
    from: { name: cfg.fromName, address: cfg.user },
    to: m.to,
    replyTo: m.replyTo,
    subject: m.subject,
    text: m.text,
    html: m.html,
    date: new Date(),
    ...(m.headers ? { headers: m.headers } : {}),
    ...(m.messageId ? { messageId: m.messageId } : {}),
  }).compile();
  const raw = await new Promise<Buffer>((resolve, reject) => node.build((err, buf) => (err ? reject(err) : resolve(buf))));
  await transporterFor(cfg).sendMail({ envelope: { from: cfg.user, to: [m.to] }, raw });
  return raw;
}

export function ownerAddress(): string {
  return getMailConfig()?.to ?? "";
}
