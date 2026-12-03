import { Container } from "@/components/Container";
import { Faq } from "@/components/Faq";
import { AppointmentFormBlock } from "@/components/FormSections";
import { PreselectedNotice } from "@/components/forms/PreselectedNotice";
import { currentSnapshot } from "@/lib/cms/current";
import { getCatalogue, groupById, itemById, priceLabel, publicItems, sectionById } from "@/lib/catalogue";
import { BookingJourney } from "@/components/forms/BookingJourney";
import { BookingModes } from "@/components/forms/BookingModes";
import { emailDisplay } from "@/content/site";
import { onlineBookingStatus, requestCalendar } from "@/lib/booking/public";
import { amsterdamToday } from "@/lib/forms/validation";
import { withDbOrFallback } from "@/lib/db/client";
import { turnstileSiteKey } from "@/lib/forms/turnstile";
import { bookingAnchor, href, intlTag, pick } from "@/i18n/config";
import { PageHero } from "@/components/PageHero";
import { Icon } from "@/components/ui/Icon";
import { Photo } from "@/components/ui/Photo";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { hasPhoto } from "@/content/media";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

/**
 * Booking page. With online booking switched on, visitors choose between
 * picking a time (online-bookable treatments) and sending a request (every
 * published treatment, incl. massages and anything on request); without it,
 * only the request form is shown. Dilek confirms every appointment herself.
 */
export async function BookingPage({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  const t = dict.booking;
  // The availability-aware journey only when it is genuinely operational.
  // Closed weekdays and closed dates for the request form's calendar.
  const calendar = await withDbOrFallback((db) => requestCalendar(db, amsterdamToday()), { closedWeekdays: [], closedDates: [] });
  const online = await withDbOrFallback(async (db) => {
    const st = await onlineBookingStatus(db);
    return st.enabled ? st.bookable : null;
  }, null);

  return (
    <>
      <PageHero locale={locale} tone="rose" mark={dict.nav.booking} compact photo="experience" {...t.hero}>
        <PreselectedNotice
          names={Object.fromEntries(publicItems({ locale }).map((x) => [x.id, x.name[locale]]))}
          label={t.preselected}
          cta={t.toForm}
          anchor={bookingAnchor}
        />
        <ol className="grid gap-3 sm:grid-cols-3">
          {t.steps.map((s, i) => (
            <li key={s.title} className="lift rounded-[var(--radius-card)] border border-line bg-paper/80 p-4">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-ink font-serif text-sm tabular-nums text-paper">{i + 1}</span>
              <p className="mt-1 text-sm font-medium text-ink">{s.title}</p>
              <p className="mt-1 text-sm leading-snug text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </PageHero>

      <section id={bookingAnchor} className="section-tight scroll-mt-[var(--header-safe)] bg-surface">
        <Container className="grid gap-8 lg:grid-cols-[1.45fr_0.55fr] lg:gap-10">
          <div className="min-w-0 rounded-[1.75rem] bg-paper p-6 shadow-card sm:p-9 lg:p-11" data-reveal>
            <h2 className="display text-[2.2rem] sm:text-5xl">{t.formTitle}</h2>
            <div className="mt-8">
              {online && online.length ? (
                <BookingModes
                  bookableIds={online.map((b) => b.id)}
                  labels={{
                    ...t.modes,
                    slotBody: t.modes.slotBody.replace(
                      "{list}",
                      [...new Set(online.map((b) => itemById(b.id)).filter((x) => x != null).map((x) => sectionById(x.sectionId)?.name[locale] ?? ""))].filter(Boolean).join(", ").toLocaleLowerCase(intlTag(locale)),
                    ),
                  }}
                  slot={
                    <BookingJourney
                      locale={locale}
                      t={t.journey}
                      forms={dict.forms}
                      categories={Object.fromEntries([
                        ...getCatalogue().groups.map((g) => [g.id, g.name[locale]]),
                        ...getCatalogue().sections.map((s) => [s.id, s.name[locale]]),
                      ])}
                      treatments={online.map((b) => {
                        const item = itemById(b.id)!;
                        const cat = item.groupId && groupById(item.groupId) ? item.groupId : (sectionById(item.sectionId)?.id ?? b.category);
                        return {
                          id: b.id,
                          name: item.name[locale],
                          category: cat,
                          duration: b.duration!,
                          price: priceLabel(item, locale, { from: t.journey.from, onRequest: "" }) || null,
                        };
                      })}
                      privacyHref={href(locale, "privacy")}
                      email={emailDisplay}
                      turnstileSiteKey={turnstileSiteKey()}
                      promoField={Boolean(currentSnapshot().marketing?.hasCodes)}
                    />
                  }
                  request={<AppointmentFormBlock locale={locale} dict={dict} calendar={calendar} />}
                />
              ) : (
                <AppointmentFormBlock locale={locale} dict={dict} calendar={calendar} />
              )}
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:sticky lg:top-[calc(var(--header-safe)+1.5rem)] lg:grid-cols-1 lg:self-start">
            {hasPhoto("materials") && (
              <div className="overflow-hidden rounded-[var(--radius-media)]" data-reveal="mask">
                <Photo id="materials" locale={locale} ratio={4 / 5} sizes="(min-width: 1024px) 28vw, 90vw" />
              </div>
            )}
            <div className="rounded-[1.75rem] bg-glow-soft p-7" data-reveal>
              <Icon name="calendar" className="h-6 w-6 text-accent-deep" />
              <h3 className="mt-4 font-serif text-2xl text-ink">{(online?.length ? t.futureOnline : t.future).title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{(online?.length ? t.futureOnline : t.future).body}</p>
            </div>
            {/* Visits at the client's own address: a full reload so the form opens on the request tab with that place chosen. */}
            <div className="rounded-[1.75rem] border border-line bg-paper p-7" data-reveal>
              <Icon name="pin" className="h-6 w-6 text-accent-deep" />
              <h3 className="mt-4 font-serif text-2xl text-ink">{pick(locale, { nl: "Liever op je eigen adres?", en: "Prefer your own address?", tr: "Kendi adresinde mi istersin?" })}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                {pick(locale, {
                  nl: "Elke behandeling kan op afspraak ook op je eigen adres, in Amsterdam en omgeving.",
                  en: "Every treatment can also be done at your own address by appointment, in Amsterdam and the surrounding area.",
                  tr: "Tüm bakımlar randevuyla kendi adresinde de yapılabilir; Amsterdam ve çevresinde.",
                })}
              </p>
              <a href={`${href(locale, "booking")}?plaats=adres#${bookingAnchor}`} className="mt-4 inline-block font-medium text-accent-deep underline underline-offset-4">
                {pick(locale, { nl: "Afspraak op je eigen adres aanvragen", en: "Request a visit at your address", tr: "Kendi adresinde randevu iste" })}
              </a>
            </div>
          </div>
        </Container>
      </section>

      <section className="section">
        <Container className="grid gap-8 md:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <SectionHeading eyebrow={dict.home.faq.eyebrow} title={dict.home.faq.title} />
          <div data-reveal>
            <Faq items={[dict.faq.general[5], dict.faq.general[4], dict.faq.general[0], dict.faq.treatments[0]]} />
          </div>
        </Container>
      </section>
    </>
  );
}
