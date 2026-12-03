import { requireCan } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { Card, PageHeader, SubmitButton } from "@/components/private/ui";
import { getDb } from "@/lib/db/client";
import { inquiries } from "@/lib/db/schema";
import { inquiryAction, replyInquiryAction } from "@/lib/private/agendaActions";
import { mailMeta, sentReplies } from "@/lib/mail/mailbox";
import { mailConfigured } from "@/lib/mail/send";
import { formatLocal } from "@/lib/time";
import { panelT } from "@/lib/private/panelLangServer";

export const metadata = { title: "Bericht" };
const TOPIC: Record<string, string> = { question: "Algemene vraag", treatment: "Vraag over een behandeling", appointment: "Afspraak", other: "Iets anders", email: "E-mail" };

export default async function Message({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await panelT();
  await requireCan("agenda", "agenda.manage");
  const id = Number((await params).id);
  const db = getDb();
  const [m] = await db.select().from(inquiries).where(eq(inquiries.id, id));
  if (!m) notFound();
  const sp = await searchParams;
  const [meta, replies] = await Promise.all([mailMeta(db, id), sentReplies(db, id)]);
  const canSend = mailConfigured();
  if (m.status === "new") await db.update(inquiries).set({ status: "read", readAt: new Date() }).where(eq(inquiries.id, id));
  const subject = encodeURIComponent(meta?.subject ? `Re: ${meta.subject}` : m.locale === "en" ? "Re: your question — Glow by Dilek" : "Re: je vraag — Glow by Dilek");
  const btn = "inline-flex min-h-11 items-center rounded-full border border-ink/25 px-4 text-sm";
  return (
    <>
      <PageHeader title={m.name} subtitle={`${t(TOPIC[m.topic] ?? m.topic)} · ${formatLocal(m.createdAt, "nl", { dateStyle: "long", timeStyle: "short" })}`} />
      <Card>
        <dl className="mb-4 grid grid-cols-[6rem_1fr] gap-2 text-sm">
          <dt className="text-muted">{t("E-mail")}</dt>
          <dd className="break-all">{m.email}</dd>
          <dt className="text-muted">{t("Telefoon")}</dt>
          <dd>{m.phone ?? "—"}</dd>
          <dt className="text-muted">{t("Taal")}</dt>
          <dd>{m.topic === "email" ? "—" : m.locale === "en" ? "Engels" : m.locale === "tr" ? "Turks" : "Nederlands"}</dd>
        </dl>
        <p className="whitespace-pre-wrap break-words rounded-xl bg-surface p-4 leading-relaxed">{m.message}</p>
        {replies.length ? (
          <div className="mt-4 space-y-3">
            {replies.map((r, i) => (
              <div key={i} className="rounded-xl border border-line p-4">
                <p className="mb-1 text-xs text-muted">
                  {t("Jouw antwoord")} · {formatLocal(new Date(r.at), "nl", { dateStyle: "medium", timeStyle: "short" })}
                </p>
                <p className="whitespace-pre-wrap break-words leading-relaxed">{r.text}</p>
              </div>
            ))}
          </div>
        ) : null}
        {sp.antwoord === "ok" ? <p className="mt-4 rounded-xl bg-surface p-3 text-sm">{t("Je antwoord is verstuurd vanaf hello@glowbydilek.nl.")}</p> : null}
        {sp.antwoord === "fout" ? <p className="mt-4 rounded-xl bg-surface p-3 text-sm font-medium text-accent-deep">{t("Versturen lukte niet. Probeer het opnieuw of antwoord via je mail-app.")}</p> : null}
        {sp.antwoord === "leeg" ? <p className="mt-4 rounded-xl bg-surface p-3 text-sm">{t("Schrijf eerst je antwoord.")}</p> : null}
        {canSend ? (
          <form action={replyInquiryAction} className="mt-5">
            <input type="hidden" name="id" value={m.id} />
            <label htmlFor="reply" className="mb-1 block text-sm font-medium">
              {t("Antwoord aan")} {m.name}
            </label>
            <textarea id="reply" name="reply" rows={6} maxLength={8000} required className="w-full rounded-xl border border-line bg-paper p-3 leading-relaxed" />
            <div className="mt-2">
              <SubmitButton>{t("Antwoord versturen")}</SubmitButton>
            </div>
          </form>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <a href={`mailto:${m.email}?subject=${subject}`} className={canSend ? btn : "inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm text-paper"}>{t("Beantwoorden per e-mail")}</a>
          {[["replied", "Markeer als beantwoord"], ["closed", "Afgehandeld"], ["new", "Markeer als ongelezen"]].map(([s, l]) => (
            <form key={s} action={inquiryAction}>
              <input type="hidden" name="id" value={m.id} />
              <input type="hidden" name="status" value={s} />
              <button className={btn}>{t(l)}</button>
            </form>
          ))}
          <form action={inquiryAction}>
            <input type="hidden" name="id" value={m.id} />
            <input type="hidden" name="status" value="delete" />
            <SubmitButton variant="danger" confirm="Dit bericht definitief verwijderen?">{t("Verwijderen")}</SubmitButton>
          </form>
        </div>
      </Card>
    </>
  );
}
