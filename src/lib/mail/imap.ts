import "server-only";
import { connect, type TLSSocket } from "node:tls";

/**
 * Minimal read-only IMAP client (TLS, port 993) for the business mailbox.
 * Only what the agenda needs: log in, open INBOX, find new messages by UID
 * and download them without marking them as read (BODY.PEEK).
 *
 *   IMAP_HOST  imap.hostinger.com   (optional, default)
 *   IMAP_PORT  993                  (optional, default)
 * Login uses the same mailbox account as SMTP (SMTP_USER / SMTP_PASS).
 */

export type ImapConfig = { host: string; port: number; user: string; pass: string };

export function getImapConfig(env: NodeJS.ProcessEnv = process.env): ImapConfig | null {
  const user = (env.IMAP_USER || env.SMTP_USER)?.trim();
  const pass = env.IMAP_PASS || env.SMTP_PASS;
  if (!user || !pass) return null;
  const port = Number(env.IMAP_PORT || 993);
  return { host: env.IMAP_HOST?.trim() || "imap.hostinger.com", port: Number.isFinite(port) ? port : 993, user, pass };
}

type Response = { text: string; literals: Buffer[] };
type Pending = { tag: string; untagged: Response[]; resolve: (r: { status: string; text: string; untagged: Response[] }) => void; reject: (e: Error) => void };

export class ImapSession {
  private sock: TLSSocket | null = null;
  private buf = Buffer.alloc(0);
  private cur: Response | null = null;
  private pending: Pending | null = null;
  private greeting: ((ok: boolean) => void) | null = null;
  private greetingFail: ((e: Error) => void) | null = null;
  private cont: (() => void) | null = null;
  private seq = 0;
  private failed: Error | null = null;

  private cfg: ImapConfig;
  private timeoutMs: number;

  constructor(cfg: ImapConfig, timeoutMs = 20_000) {
    this.cfg = cfg;
    this.timeoutMs = timeoutMs;
  }

  async open(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const sock = connect({ host: this.cfg.host, port: this.cfg.port, servername: this.cfg.host });
      this.sock = sock;
      sock.setTimeout(this.timeoutMs);
      sock.on("timeout", () => this.fail(new Error("IMAP timeout")));
      sock.on("error", (e) => this.fail(e instanceof Error ? e : new Error("IMAP error")));
      sock.on("close", () => this.fail(new Error("IMAP connection closed")));
      sock.on("data", (d: Buffer) => this.onData(d));
      this.greeting = (ok) => (ok ? resolve() : reject(new Error("IMAP greeting refused")));
      this.greetingFail = reject;
    });
    this.greetingFail = null;
  }

  private fail(e: Error) {
    if (this.failed) return;
    this.failed = e;
    if (this.greeting && this.greetingFail) {
      this.greeting = null;
      this.greetingFail(e);
    }
    const p = this.pending;
    this.pending = null;
    p?.reject(e);
  }

  private onData(d: Buffer) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const nl = this.buf.indexOf("\r\n");
      if (nl < 0) return;
      const line = this.buf.subarray(0, nl).toString("latin1");
      const lit = /\{(\d+)\}$/.exec(line);
      if (lit) {
        const n = Number(lit[1]);
        if (this.buf.length < nl + 2 + n) return; // wait for the whole literal
        const data = Buffer.from(this.buf.subarray(nl + 2, nl + 2 + n));
        this.cur = this.cur ?? { text: "", literals: [] };
        this.cur.text += line;
        this.cur.literals.push(data);
        this.buf = this.buf.subarray(nl + 2 + n);
        continue;
      }
      this.buf = this.buf.subarray(nl + 2);
      const resp = this.cur ?? { text: "", literals: [] };
      resp.text += line;
      this.cur = null;
      this.handle(resp);
    }
  }

  private handle(r: Response) {
    if (this.greeting) {
      const ok = /^\* (OK|PREAUTH)/i.test(r.text);
      const g = this.greeting;
      this.greeting = null;
      g(ok);
      return;
    }
    if (r.text.startsWith("+") && this.cont) {
      const c = this.cont;
      this.cont = null;
      c();
      return;
    }
    const p = this.pending;
    if (!p) return;
    if (r.text.startsWith(`${p.tag} `)) {
      this.pending = null;
      const m = /^\S+ (OK|NO|BAD)\s?(.*)$/i.exec(r.text);
      p.resolve({ status: (m?.[1] ?? "BAD").toUpperCase(), text: m?.[2] ?? r.text, untagged: p.untagged });
    } else {
      p.untagged.push(r);
    }
  }

  /** Sends one command and waits for its tagged reply. Throws unless OK. */
  async cmd(command: string): Promise<Response[]> {
    if (this.failed) throw this.failed;
    const sock = this.sock;
    if (!sock) throw new Error("IMAP not connected");
    const tag = `G${++this.seq}`;
    const res = await new Promise<{ status: string; text: string; untagged: Response[] }>((resolve, reject) => {
      this.pending = { tag, untagged: [], resolve, reject };
      sock.write(`${tag} ${command}\r\n`);
    });
    if (res.status !== "OK") throw new Error(`IMAP ${command.split(" ")[0]} failed: ${res.text.slice(0, 80)}`);
    return res.untagged;
  }

  /** Finds the Sent folder (special-use \\Sent, else a folder named like "Sent"). */
  async sentFolder(): Promise<string> {
    const lines = await this.cmd('LIST "" "*"');
    const boxes = lines
      .map((l) => /^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (?:"((?:[^"\\]|\\.)*)"|(\S+))$/i.exec(l.text))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => ({ flags: m[1].toLowerCase(), name: m[2] !== undefined ? m[2].replace(/\\(.)/g, "$1") : m[3] }));
    const special = boxes.find((b) => b.flags.includes("\\sent"));
    if (special) return special.name;
    const named = boxes.find((b) => /(^|[./])(sent|sent items|sent messages|verzonden)$/i.test(b.name));
    return named?.name ?? "INBOX.Sent";
  }

  /** Stores a complete message in a folder (marked as read). */
  async append(folder: string, raw: Buffer): Promise<void> {
    if (this.failed) throw this.failed;
    const sock = this.sock;
    if (!sock) throw new Error("IMAP not connected");
    const tag = `G${++this.seq}`;
    const name = `"${folder.replace(/(["\\])/g, "\\$1")}"`;
    const res = await new Promise<{ status: string; text: string; untagged: Response[] }>((resolve, reject) => {
      this.pending = { tag, untagged: [], resolve, reject };
      this.cont = () => sock.write(Buffer.concat([raw, Buffer.from("\r\n")]));
      sock.write(`${tag} APPEND ${name} (\\Seen) {${raw.length}}\r\n`);
    });
    this.cont = null;
    if (res.status !== "OK") throw new Error(`IMAP APPEND failed: ${res.text.slice(0, 80)}`);
  }

  async login() {
    const q = (s: string) => {
      if (/[^\x20-\x7e]/.test(s)) throw new Error("IMAP login: unsupported characters");
      return `"${s.replace(/(["\\])/g, "\\$1")}"`;
    };
    await this.cmd(`LOGIN ${q(this.cfg.user)} ${q(this.cfg.pass)}`);
  }

  /** Opens INBOX read-only. Returns its UIDVALIDITY. */
  async examineInbox(): Promise<number> {
    const lines = await this.cmd("EXAMINE INBOX");
    for (const l of lines) {
      const m = /\[UIDVALIDITY (\d+)\]/i.exec(l.text);
      if (m) return Number(m[1]);
    }
    return 0;
  }

  async uidSearch(criteria: string): Promise<number[]> {
    const lines = await this.cmd(`UID SEARCH ${criteria}`);
    const out: number[] = [];
    for (const l of lines) {
      const m = /^\* SEARCH\s*(.*)$/i.exec(l.text);
      if (m) out.push(...m[1].split(/\s+/).filter(Boolean).map(Number).filter(Number.isFinite));
    }
    return [...new Set(out)].sort((a, b) => a - b);
  }

  /** Downloads one message (at most maxBytes) without setting \Seen. */
  async fetchRaw(uid: number, maxBytes = 300_000): Promise<{ raw: string; internalDate: Date | null } | null> {
    const lines = await this.cmd(`UID FETCH ${uid} (UID INTERNALDATE BODY.PEEK[]<0.${maxBytes}>)`);
    for (const l of lines) {
      const u = /\bUID (\d+)/i.exec(l.text);
      if (!u || Number(u[1]) !== uid || !l.literals.length) continue;
      const d = /INTERNALDATE "([^"]+)"/i.exec(l.text);
      const date = d ? new Date(d[1].replace(/^(\d{1,2})-(\w{3})-(\d{4})/, "$1 $2 $3")) : null;
      return { raw: l.literals[0].toString("latin1"), internalDate: date && !Number.isNaN(date.getTime()) ? date : null };
    }
    return null;
  }

  async close() {
    try {
      if (this.sock && !this.failed) await Promise.race([this.cmd("LOGOUT"), new Promise((r) => setTimeout(r, 2000))]);
    } catch {
      /* ignore */
    }
    this.failed = this.failed ?? new Error("closed");
    this.sock?.destroy();
    this.sock = null;
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** IMAP SEARCH date, e.g. 3-Dec-2026. */
export function imapDate(d: Date): string {
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
}
