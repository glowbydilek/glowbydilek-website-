/**
 * Small, dependency-free MIME reader for incoming customer emails.
 *
 * Input is the raw message as a "binary" string (one char per byte, as read
 * from IMAP). Output is plain text that is safe to show in the agenda: we
 * never render the sender's HTML, we only turn it into text.
 */

export type ParsedMail = {
  fromName: string;
  fromEmail: string;
  replyToEmail: string;
  subject: string;
  messageId: string;
  references: string;
  date: Date | null;
  text: string;
  /** True for newsletters, auto-replies, bounces and other automatic mail. */
  automated: boolean;
};

type Headers = Map<string, string[]>;

function decodeBytes(bin: string, charset: string): string {
  const bytes = Buffer.from(bin, "latin1");
  const cs = (charset || "utf-8").trim().toLowerCase().replace(/^"|"$/g, "");
  if (cs === "us-ascii" || cs === "ascii") return bytes.toString("latin1");
  try {
    return new TextDecoder(cs === "utf8" ? "utf-8" : cs, { fatal: false }).decode(bytes);
  } catch {
    // Unknown charset: utf-8 if it looks like it, otherwise latin1.
    const asUtf8 = bytes.toString("utf8");
    return asUtf8.includes("�") ? bytes.toString("latin1") : asUtf8;
  }
}

function decodeQP(s: string, header = false): string {
  const src = header ? s.replace(/_/g, " ") : s.replace(/=\r?\n/g, "");
  return src.replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function decodeB64(s: string): string {
  return Buffer.from(s.replace(/[^A-Za-z0-9+/=]/g, ""), "base64").toString("latin1");
}

/** RFC 2047 encoded words (=?utf-8?B?...?=), plus raw 8-bit utf-8 headers. */
export function decodeHeader(value: string): string {
  // Raw 8-bit bytes in a header are usually utf-8: decode them first (only when valid).
  let v = value;
  if (/[\x80-\xff]/.test(v) && !/[^\x00-\xff]/.test(v)) {
    const u = Buffer.from(v, "latin1").toString("utf8");
    if (!u.includes("\uFFFD")) v = u;
  }
  const joined = v.replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, "$1");
  return joined.replace(/=\?([^?*]+)(?:\*[^?]*)?\?([BbQq])\?([^?]*)\?=/g, (_, cs: string, enc: string, data: string) => {
    const bin = enc.toUpperCase() === "B" ? decodeB64(data) : decodeQP(data, true);
    return decodeBytes(bin, cs);
  });
}

function splitHeadBody(raw: string): [string, string] {
  const m = /\r?\n\r?\n/.exec(raw);
  if (!m) return [raw, ""];
  return [raw.slice(0, m.index), raw.slice(m.index + m[0].length)];
}

function parseHeaders(head: string): Headers {
  const h: Headers = new Map();
  const unfolded = head.replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    h.set(k, [...(h.get(k) ?? []), v]);
  }
  return h;
}

const first = (h: Headers, k: string) => h.get(k)?.[0] ?? "";

/** Value and parameters of a structured header such as Content-Type. */
export function headerParams(value: string): { value: string; params: Record<string, string> } {
  const parts = value.split(";");
  const params: Record<string, string> = {};
  for (const p of parts.slice(1)) {
    const i = p.indexOf("=");
    if (i < 0) continue;
    const k = p.slice(0, i).trim().toLowerCase().replace(/\*$/, "");
    let v = p.slice(i + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1).replace(/\\(.)/g, "$1");
    params[k] = v;
  }
  return { value: (parts[0] ?? "").trim().toLowerCase(), params };
}

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", euro: "€", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©" };

const codePoint = (n: number) => (Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head|title)[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|blockquote|table)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => codePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => codePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type Found = { plain?: string; html?: string };

function walk(head: Headers, body: string, found: Found, depth: number) {
  if (depth > 6) return;
  const ct = headerParams(first(head, "content-type") || "text/plain");
  const disp = headerParams(first(head, "content-disposition")).value;
  if (ct.value.startsWith("multipart/")) {
    const boundary = ct.params.boundary;
    if (!boundary) return;
    const parts = body.split(new RegExp(`(?:^|\\r?\\n)--${boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:--)?[ \\t]*(?=\\r?\\n|$)`));
    for (const part of parts.slice(1)) {
      const p = part.replace(/^\r?\n/, "");
      if (!p.trim()) continue;
      const [h, b] = splitHeadBody(p);
      walk(parseHeaders(h), b, found, depth + 1);
    }
    return;
  }
  if (disp === "attachment") return;
  if (ct.value !== "text/plain" && ct.value !== "text/html") return;
  const cte = first(head, "content-transfer-encoding").toLowerCase();
  const bin = cte === "base64" ? decodeB64(body) : cte === "quoted-printable" ? decodeQP(body) : body;
  const text = decodeBytes(bin, ct.params.charset ?? "utf-8");
  if (ct.value === "text/plain" && found.plain === undefined) found.plain = text;
  if (ct.value === "text/html" && found.html === undefined) found.html = text;
}

/** First address in a header: "Name <a@b.nl>" or "a@b.nl". */
export function parseAddress(value: string): { name: string; email: string } {
  const v = decodeHeader(value).trim();
  const angle = /<([^<>\s]+@[^<>\s]+)>/.exec(v);
  if (angle) {
    const name = v.slice(0, angle.index).trim().replace(/^"|"$/g, "").replace(/\\(.)/g, "$1").trim();
    return { name, email: angle[1].toLowerCase() };
  }
  const bare = /[^\s<>,;"]+@[^\s<>,;"]+/.exec(v);
  return { name: "", email: bare ? bare[0].toLowerCase() : "" };
}

export function parseMail(raw: string): ParsedMail {
  const [head, body] = splitHeadBody(raw);
  const h = parseHeaders(head);
  const from = parseAddress(first(h, "from"));
  const replyTo = parseAddress(first(h, "reply-to"));
  const found: Found = {};
  walk(h, body, found, 0);
  const plain = found.plain?.trim();
  const text = (plain ? plain.replace(/\r\n/g, "\n") : found.html ? htmlToText(found.html) : "").replace(/\n{3,}/g, "\n\n").trim();
  const dateRaw = first(h, "date");
  const date = dateRaw ? new Date(dateRaw) : null;
  const auto = first(h, "auto-submitted").toLowerCase();
  const prec = first(h, "precedence").toLowerCase();
  const automated =
    (auto !== "" && auto !== "no") ||
    ["bulk", "junk", "list", "auto_reply"].includes(prec) ||
    h.has("list-unsubscribe") ||
    h.has("list-id") ||
    h.has("x-autoreply") ||
    h.has("x-autorespond") ||
    /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce[^@]*)@/i.test(from.email);
  return {
    fromName: from.name,
    fromEmail: from.email,
    replyToEmail: replyTo.email,
    subject: decodeHeader(first(h, "subject")).replace(/\s+/g, " ").trim(),
    messageId: first(h, "message-id").trim(),
    references: first(h, "references").replace(/\s+/g, " ").trim(),
    date: date && !Number.isNaN(date.getTime()) ? date : null,
    text,
    automated,
  };
}
