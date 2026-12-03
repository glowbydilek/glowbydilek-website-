import { requireCan } from "@/lib/auth/session";
import Link from "next/link";
import { desc, ne } from "drizzle-orm";
import { Badge, Card, PageHeader } from "@/components/private/ui";
import { getDb } from "@/lib/db/client";
import { inquiries } from "@/lib/db/schema";
import { formatLocal } from "@/lib/time";
import { panelT } from "@/lib/private/panelLangServer";
import { allSentReplies, mailboxConfigured, mailboxState, syncMailboxIfStale } from "@/lib/mail/mailbox";
import { fetchMailAction } from "@/lib/private/agendaActions";

export const metadata = { title: "Berichten" };
const ST: Record<string, { label: string; tone: "pending" | "neutral" | "confirmed" | "done" }> = {
  new: { label: "Nieuw", tone: "pending" },
  read: { label: "Gelezen", tone: "neutral" },
  replied: { label: "Beantwoord", tone: "confirmed" },
  closed: { label: "Afgehandeld", tone: "done" },
};

export default async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await panelT();
  await requireCan("agenda", "agenda.manage");
  const sp = await searchParams;
  const all = sp.alle === "1";
  const showSent = sp.map === "verzonden";
  const db = getDb();
  const mailOn = mailboxConfigured();
  // Pick up new emails while the page opens (max a few seconds; the cron job also does this).
  if (mailOn && !sp.mail) await Promise.race([syncMailboxIfStale(db), new Promise((r) => setTimeout(r, 6000))]);
  const mbox = mailOn ? await mailboxState(db) : null;
  const rows = showSent ? [] : await db.select().from(inquiries).where(all ? undefined : ne(inquiries.status, "closed")).orderBy(desc(inquiries.createdAt)).limit(200);
  const sent = showSent ? await allSentReplies(db) : [];
  const tab = (on: boolean) => `inline-flex min-h-11 items-center rounded-full px-4 text-sm ${on ? "bg-ink text-paper" : "border border-ink/25"}`;
  return (
    <>
      <PageHeader title={t("Berichten")} subtitle={t(mailOn ? "Vragen via de website en e-mails aan hello@glowbydilek.nl. Je kunt ze hier lezen en beantwoorden." : "Vragen via het contactformulier. Je ontvangt ze ook per e-mail.")} actions={<Link href={all ? "/agenda/berichten" : "/agenda/berichten?alle=1"} className="text-sm text-accent-deep underline">{t(all ? "Alleen open berichten" : "Toon ook afgehandeld")}</Link>} />
      {mailOn ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
          <span className="text-muted">
            {sp.mail === "fout"
              ? t("E-mail ophalen lukte niet. Probeer het later opnieuw.")
              : sp.mail
                ? `${t("Nieuwe e-mails opgehaald:")} ${Number(sp.mail) || 0}`
                : mbox?.lastError
                  ? t("E-mail ophalen lukte niet. Probeer het later opnieuw.")
                  : mbox?.lastRunAt
                    ? `${t("Laatst gecontroleerd:")} ${formatLocal(new Date(mbox.lastRunAt), "nl", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                    : t("E-mails worden automatisch opgehaald.")}
          </span>
          <form action={fetchMailAction}>
            <button className="inline-flex min-h-11 items-center rounded-full border border-ink/25 px-4">{t("Nu e-mail ophalen")}</button>
          </form>
        </div>
      ) : null}
      <nav className="mb-4 flex flex-wrap gap-2" aria-label={t("Berichten")}>
        <Link href="/agenda/berichten" className={tab(!showSent)} aria-current={!showSent ? "page" : undefined}>
          {t("Ontvangen")}
        </Link>
        <Link href="/agenda/berichten?map=verzonden" className={tab(showSent)} aria-current={showSent ? "page" : undefined}>
          {t("Verzonden")}
        </Link>
      </nav>
      {showSent ? (
        <Card>
          {sent.length ? (
            <ul className="divide-y divide-line">
              {sent.map((r, i) => (
                <li key={`${r.inquiryId}-${i}`}>
                  <Link href={`/agenda/berichten/${r.inquiryId}`} className="flex min-h-14 items-start justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="block">
                        {t("Aan")} {r.name}
                        <span className="ml-2 text-xs text-muted">{r.email}</span>
                      </span>
                      <span className="block truncate text-sm text-muted">{r.text.slice(0, 140)}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-muted">
                      {formatLocal(new Date(r.at), "nl", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      {r.inMailbox ? <span className="mt-1 block">{t("Ook in mailbox")}</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">{t("Nog geen antwoorden verstuurd vanuit de agenda.")}</p>
          )}
        </Card>
      ) : (
      <Card>
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((m) => (
              <li key={m.id}>
                <Link href={`/agenda/berichten/${m.id}`} className="flex min-h-14 items-start justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className={`block ${m.status === "new" ? "font-semibold" : ""}`}>
                      {m.name}
                      {m.topic === "email" ? <span className="ml-2 text-xs font-normal text-muted">{t("e-mail")}</span> : null}
                    </span>
                    <span className="block truncate text-sm text-muted">{m.message.slice(0, 120)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <Badge tone={ST[m.status]?.tone}>{ST[m.status]?.label ?? m.status}</Badge>
                    <span className="mt-1 block text-xs text-muted">{formatLocal(m.createdAt, "nl", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t("Geen berichten.")}</p>
        )}
      </Card>
      )}
      {mailOn ? <p className="mt-4 text-xs text-muted">{t("Alle e-mails blijven ook bewaard in de mailbox van hello@glowbydilek.nl (Hostinger webmail). Er wordt daar niets verwijderd.")}</p> : null}
    </>
  );
}
