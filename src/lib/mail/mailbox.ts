import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import type { DB } from "../db/client";
import { inquiries, settings } from "../db/schema";
import { getSetting, setSetting } from "../db/settings";
import { paragraphsToHtml } from "../notifications/templates";
import { getMailConfig } from "./config";
import { getImapConfig, imapDate, ImapSession } from "./imap";
import { parseMail } from "./mime";
import { sendMailWithCopy } from "./send";

/**
 * Business mailbox ⇄ agenda.
 *
 * New emails in the hello@ INBOX become messages under Agenda → Berichten
 * (topic "email"), so Dilek reads and answers everything in one place. The
 * mailbox itself is never changed: messages stay unread there and nothing
 * is deleted. State lives in the settings table:
 *   mailbox:imap          { uidValidity, lastUid, lastRunAt, lastError }
 *   mailbox:mid:<sha1>    inquiry id (one per Message-ID, prevents duplicates)
 *   mailbox:msg:<id>      { messageId, references, subject } for threaded replies
 *   mailbox:replies:<id>  [{ at, text }] replies sent from the agenda
 */

export const EMAIL_TOPIC = "email";
const BACKFILL_DAYS = 14;
const MAX_PER_RUN = 25;
const MAX_TEXT = 12_000;

export type MailboxState = { uidValidity: number; lastUid: number; lastRunAt: string | null; lastError: string | null; imported: number };
const EMPTY: MailboxState = { uidValidity: 0, lastUid: 0, lastRunAt: null, lastError: null, imported: 0 };

export type MailMeta = { messageId: string; references: string; subject: string; replyTo: string };
export type SentReply = { at: string; text: string; to?: string; subject?: string; inMailbox?: boolean };

export function mailboxConfigured(): boolean {
  return getImapConfig() !== null;
}

export async function mailboxState(db: DB): Promise<MailboxState> {
  return getSetting<MailboxState>(db, "mailbox:imap", EMPTY);
}

export async function mailMeta(db: DB, inquiryId: number): Promise<MailMeta | null> {
  return getSetting<MailMeta | null>(db, `mailbox:msg:${inquiryId}`, null);
}

export async function sentReplies(db: DB, inquiryId: number): Promise<SentReply[]> {
  const v = await getSetting<SentReply[]>(db, `mailbox:replies:${inquiryId}`, []);
  return Array.isArray(v) ? v : [];
}

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

/** Claims a Message-ID once (primary key on settings.key). False when already imported. */
async function claim(db: DB, key: string): Promise<boolean> {
  try {
    await db.insert(settings).values({ key, value: 0 });
    return true;
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "ER_DUP_ENTRY") return false;
    const cause = err && typeof err === "object" && "cause" in err ? (err as { cause?: { code?: string } }).cause : undefined;
    if (cause?.code === "ER_DUP_ENTRY") return false;
    throw err;
  }
}

let running: Promise<{ imported: number }> | null = null;

/** Imports new INBOX emails as agenda messages. Safe to call often; never throws. */
export function syncMailbox(db: DB): Promise<{ imported: number; error?: string }> {
  if (!mailboxConfigured()) return Promise.resolve({ imported: 0, error: "not configured" });
  if (!running) running = runSync(db).finally(() => (running = null));
  return running.catch((err: unknown) => ({ imported: 0, error: err instanceof Error ? err.message : "error" }));
}

/** Like syncMailbox, but skips when the last run was less than `minAgeMs` ago. */
export async function syncMailboxIfStale(db: DB, minAgeMs = 60_000): Promise<{ imported: number; error?: string }> {
  const st = await mailboxState(db);
  if (st.lastRunAt && Date.now() - new Date(st.lastRunAt).getTime() < minAgeMs) return { imported: 0 };
  return syncMailbox(db);
}

async function runSync(db: DB): Promise<{ imported: number }> {
  const cfg = getImapConfig();
  if (!cfg) return { imported: 0 };
  const own = (getMailConfig()?.user ?? cfg.user).toLowerCase();
  const state = await mailboxState(db);
  const s = new ImapSession(cfg);
  let imported = 0;
  try {
    await s.open();
    await s.login();
    const validity = await s.examineInbox();
    const fresh = !state.uidValidity || state.uidValidity !== validity;
    const since = new Date(Date.now() - BACKFILL_DAYS * 86_400_000);
    const uids = (fresh ? await s.uidSearch(`SINCE ${imapDate(since)}`) : await s.uidSearch(`UID ${state.lastUid + 1}:*`)).filter((u) => fresh || u > state.lastUid);
    let lastUid = fresh ? 0 : state.lastUid;
    for (const uid of uids.slice(0, MAX_PER_RUN)) {
      const msg = await s.fetchRaw(uid);
      lastUid = Math.max(lastUid, uid);
      if (!msg) continue;
      const p = parseMail(msg.raw);
      const sender = p.replyToEmail && p.replyToEmail !== own ? p.replyToEmail : p.fromEmail;
      if (!sender || p.fromEmail === own || p.automated) continue;
      const midKey = `mailbox:mid:${sha1(p.messageId || `${uid}:${validity}:${p.subject}:${p.date?.toISOString() ?? ""}`)}`;
      if (!(await claim(db, midKey))) continue;
      const received = p.date ?? msg.internalDate ?? new Date();
      const body = p.text || "(Geen tekst in deze e-mail — open hem in je mailbox.)";
      const message = (p.subject ? `Onderwerp: ${p.subject}\n\n${body}` : body).slice(0, MAX_TEXT);
      const name = (p.fromName || sender.split("@")[0] || "Onbekend").slice(0, 80);
      const [res] = (await db.insert(inquiries).values({
        name,
        email: sender.slice(0, 190),
        phone: null,
        topic: EMAIL_TOPIC,
        message,
        locale: "nl",
        status: "new",
        consentAt: received,
        createdAt: received > new Date() ? new Date() : received,
      })) as unknown as [{ insertId: number }];
      await setSetting(db, midKey, res.insertId);
      await setSetting(db, `mailbox:msg:${res.insertId}`, { messageId: p.messageId, references: p.references, subject: p.subject, replyTo: sender } satisfies MailMeta);
      imported++;
    }
    await setSetting(db, "mailbox:imap", { uidValidity: validity, lastUid, lastRunAt: new Date().toISOString(), lastError: null, imported: (fresh ? 0 : state.imported) + imported } satisfies MailboxState);
    return { imported };
  } catch (err) {
    const msg = (err instanceof Error ? err.message : "error").slice(0, 160);
    console.error("[mailbox] sync failed:", msg);
    await setSetting(db, "mailbox:imap", { ...state, lastRunAt: new Date().toISOString(), lastError: msg }).catch(() => {});
    throw err;
  } finally {
    await s.close();
  }
}

const reSubject = (s: string) => (/^\s*(re|aw|antw)\s*:/i.test(s) ? s : `Re: ${s}`);

/** Sends Dilek's answer to a message from the business address and records it. */
export async function replyToInquiry(db: DB, inquiryId: number, text: string): Promise<void> {
  const [m] = await db.select().from(inquiries).where(eq(inquiries.id, inquiryId));
  if (!m) throw new Error("Bericht niet gevonden");
  const body = text.replace(/\r\n/g, "\n").trim();
  if (!body) throw new Error("Leeg antwoord");
  const meta = await mailMeta(db, inquiryId);
  const to = meta?.replyTo || m.email;
  const subject = meta?.subject ? reSubject(meta.subject) : m.locale === "en" ? "Re: your question — Glow by Dilek" : m.locale === "tr" ? "Re: sorunuz — Glow by Dilek" : "Re: je vraag — Glow by Dilek";
  const quoted = m.message
    .split("\n")
    .slice(0, 40)
    .map((l) => `> ${l}`)
    .join("\n");
  const headers: Record<string, string> = {};
  if (meta?.messageId) {
    headers["In-Reply-To"] = meta.messageId;
    headers["References"] = `${meta.references ? `${meta.references} ` : ""}${meta.messageId}`.slice(-900);
  }
  const paragraphs = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const raw = await sendMailWithCopy({
    to,
    subject,
    text: `${body}\n\n${quoted}`,
    html: paragraphsToHtml(paragraphs),
    headers,
    messageId: `<${randomUUID()}@glowbydilek.nl>`,
  });
  // Keep a copy in the mailbox's Sent folder too, so every answer is also in Hostinger webmail.
  const inMailbox = await Promise.race([saveToSent(raw), new Promise<boolean>((r) => setTimeout(() => r(false), 12_000))]);
  const prev = await sentReplies(db, inquiryId);
  await setSetting(db, `mailbox:replies:${inquiryId}`, [...prev, { at: new Date().toISOString(), text: body.slice(0, 8000), to, subject, inMailbox } satisfies SentReply].slice(-20));
  await db.update(inquiries).set({ status: "replied", readAt: m.readAt ?? new Date() }).where(eq(inquiries.id, inquiryId));
}

/** Stores a sent message in the Sent folder of the mailbox. Never throws. */
async function saveToSent(raw: Buffer): Promise<boolean> {
  const cfg = getImapConfig();
  if (!cfg) return false;
  const s = new ImapSession(cfg);
  try {
    await s.open();
    await s.login();
    await s.append(await s.sentFolder(), raw);
    return true;
  } catch (err) {
    console.error("[mailbox] copy to Sent failed:", err instanceof Error ? err.message.slice(0, 120) : "error");
    return false;
  } finally {
    await s.close();
  }
}

export type SentItem = SentReply & { inquiryId: number; name: string; email: string };

/** Every answer sent from the agenda, newest first (for the "Gönderilen" view). */
export async function allSentReplies(db: DB, limit = 200): Promise<SentItem[]> {
  const rows = await db.select().from(settings).where(like(settings.key, "mailbox:replies:%"));
  const ids = rows.map((r) => Number(r.key.slice("mailbox:replies:".length))).filter((n) => Number.isInteger(n) && n > 0);
  const people = ids.length ? await db.select({ id: inquiries.id, name: inquiries.name, email: inquiries.email }).from(inquiries).where(inArray(inquiries.id, ids)) : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  const out: SentItem[] = [];
  for (const r of rows) {
    const id = Number(r.key.slice("mailbox:replies:".length));
    const who = byId.get(id);
    if (!who || !Array.isArray(r.value)) continue;
    for (const rep of r.value as SentReply[]) out.push({ ...rep, inquiryId: id, name: who.name, email: rep.to || who.email });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

/** Removes the stored mailbox data of a deleted message. */
export async function forgetMailboxData(db: DB, inquiryId: number) {
  await db.delete(settings).where(eq(settings.key, `mailbox:msg:${inquiryId}`));
  await db.delete(settings).where(eq(settings.key, `mailbox:replies:${inquiryId}`));
}
