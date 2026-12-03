import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeHeader, htmlToText, parseAddress, parseMail } from "../src/lib/mail/mime.ts";

const bin = (s: string) => Buffer.from(s, "utf8").toString("latin1");

describe("incoming mail parser", () => {
  test("decodes RFC 2047 headers and addresses", () => {
    assert.equal(decodeHeader("=?UTF-8?B?QWZzcHJhYWsgbW9yZ2Vu?="), "Afspraak morgen");
    assert.equal(decodeHeader("=?iso-8859-1?Q?Caf=E9_vraag?="), "Café vraag");
    assert.deepEqual(parseAddress('"Ayşe Yılmaz" <Ayse@Example.NL>'), { name: "Ayşe Yılmaz", email: "ayse@example.nl" });
    assert.deepEqual(parseAddress("klant@example.nl"), { name: "", email: "klant@example.nl" });
  });

  test("plain utf-8 message", () => {
    const raw = bin("From: Ayşe <ayse@example.nl>\r\nSubject: Vraag over waxen\r\nMessage-ID: <abc@example.nl>\r\nDate: Thu, 03 Dec 2026 19:45:00 +0100\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nHoi Dilek,\r\nKan ik zaterdag komen?\r\n");
    const m = parseMail(raw);
    assert.equal(m.fromEmail, "ayse@example.nl");
    assert.equal(m.fromName, "Ayşe");
    assert.equal(m.subject, "Vraag over waxen");
    assert.equal(m.messageId, "<abc@example.nl>");
    assert.equal(m.text, "Hoi Dilek,\nKan ik zaterdag komen?");
    assert.equal(m.automated, false);
    assert.equal(m.date?.toISOString(), "2026-12-03T18:45:00.000Z");
  });

  test("multipart prefers text/plain, decodes base64 and skips attachments", () => {
    const b64 = Buffer.from("Merhaba, randevu almak istiyorum.", "utf8").toString("base64");
    const raw = [
      "From: a@b.nl",
      "Subject: =?utf-8?Q?Randevu_g=C3=BCn=C3=BC?=",
      'Content-Type: multipart/mixed; boundary="XX"',
      "",
      "--XX",
      'Content-Type: multipart/alternative; boundary="YY"',
      "",
      "--YY",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      b64,
      "--YY",
      "Content-Type: text/html; charset=UTF-8",
      "",
      "<p>HTML versie</p>",
      "--YY--",
      "--XX",
      'Content-Type: application/pdf; name="x.pdf"',
      "Content-Disposition: attachment",
      "Content-Transfer-Encoding: base64",
      "",
      "JVBERi0=",
      "--XX--",
      "",
    ].join("\r\n");
    const m = parseMail(raw);
    assert.equal(m.subject, "Randevu günü");
    assert.equal(m.text, "Merhaba, randevu almak istiyorum.");
  });

  test("html-only, quoted-printable", () => {
    const raw = "From: a@b.nl\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n<div>Hallo&nbsp;Dilek<br>Prijs =E2=82=AC 30?</div><style>p{}</style>\r\n";
    assert.equal(parseMail(raw).text, "Hallo Dilek\nPrijs € 30?");
    assert.equal(htmlToText("<ul><li>Een</li><li>Twee</li></ul>"), "• Een\n• Twee");
  });

  test("flags newsletters, auto-replies and bounces", () => {
    assert.equal(parseMail("From: news@shop.nl\r\nList-Unsubscribe: <x>\r\n\r\nhi").automated, true);
    assert.equal(parseMail("From: a@b.nl\r\nAuto-Submitted: auto-replied\r\n\r\nhi").automated, true);
    assert.equal(parseMail("From: MAILER-DAEMON@host.nl\r\n\r\nhi").automated, true);
    assert.equal(parseMail("From: noreply@pinterest.com\r\n\r\nhi").automated, true);
  });
});
