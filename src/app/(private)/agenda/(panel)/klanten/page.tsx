import { requireCan } from "@/lib/auth/session";
import Link from "next/link";
import { CustomerAvatar } from "@/components/private/CustomerAvatar";
import { Card, Input, LinkButton, Notice, PageHeader } from "@/components/private/ui";
import { searchCustomers } from "@/lib/booking/service";
import { findDuplicates } from "@/lib/crm/service";
import { getDb } from "@/lib/db/client";
import { panelT } from "@/lib/private/panelLangServer";

export const metadata = { title: "Klanten" };

export default async function Customers({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await panelT();
  await requireCan("agenda", "customers.view");
  const q = ((await searchParams).q ?? "").slice(0, 80);
  const db = getDb();
  // Customer figures live in Finance; this screen is only for finding a customer quickly.
  const [rows, dups] = await Promise.all([searchCustomers(db, q, 50), findDuplicates(db, 20)]);
  return (
    <>
      <PageHeader title={t("Klanten")} actions={<LinkButton href="/agenda/afspraak/nieuw" variant="primary">＋ {t("Nieuwe afspraak")}</LinkButton>} />
      {dups.length > 0 && (
        <div className="mb-4">
          <Notice tone="warning">
            {dups.length} mogelijk dubbel{dups.length === 1 ? " profiel" : "e profielen"} gevonden. <Link href="/agenda/klanten/dubbel" className="underline">{t("Bekijken")}</Link>
          </Notice>
        </div>
      )}
      <form action="/agenda/klanten" role="search" className="mb-4 flex gap-2">
        <Input name="q" type="search" defaultValue={q} placeholder={t("Naam, telefoon of e-mail")} aria-label={t("Zoek klant")} autoComplete="off" />
        <button className="min-h-11 rounded-full bg-ink px-5 text-sm text-paper">{t("Zoeken")}</button>
      </form>
      <Card>
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={`/agenda/klanten/${c.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2">
                  <span className="flex min-w-0 items-center gap-3">
                    <CustomerAvatar size={36} />
                    <span className="min-w-0">
                    <span className="block font-medium">{c.firstName} {c.lastName}{c.blockedAt && <span className="ml-2 rounded-full bg-[#8e2f24]/10 px-2 py-0.5 text-xs text-[#8e2f24]">{t("Geblokkeerd")}</span>}</span>
                    <span className="block truncate text-sm text-muted">{[c.phone, c.email].filter(Boolean).join(" · ") || "—"}</span>
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-muted">›</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t(q ? "Geen klant gevonden." : "Nog geen klanten.")}</p>
        )}
      </Card>
    </>
  );
}
