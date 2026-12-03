import { Container } from "@/components/Container";
import { Faq } from "@/components/Faq";
import { ContactFormBlock } from "@/components/FormSections";
import { PageHero } from "@/components/PageHero";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { phoneDisplay, telHref, whatsappLink } from "@/content/site";
import { ProtectedEmail } from "@/components/ProtectedEmail";
import { href, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function ContactPage({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  const t = dict.contact;
  const wa = whatsappLink(dict.whatsapp.message);

  return (
    <>
      <PageHero locale={locale} tone="sage" photo="contact" {...t.hero}>
        <div className="flex flex-wrap items-center gap-3">
          <ButtonLink href="#bericht" arrow>
            {dict.cta.sendMessage}
          </ButtonLink>
          {telHref() && (
            <ButtonLink href={telHref()!} variant="outline">
              {phoneDisplay()}
            </ButtonLink>
          )}
        </div>
      </PageHero>

      <section id="bericht" className="section-tight scroll-mt-[var(--header-safe)] bg-surface">
        <Container className="grid items-start gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:gap-12">
          <div className="space-y-5">
          <div className="rounded-[1.75rem] bg-paper p-6 shadow-card sm:p-9" data-reveal>
            <h2 className="display text-[2.2rem] sm:text-5xl">{t.formTitle}</h2>
            <p className="mt-3 text-muted">{t.formIntro}</p>
            <div className="mt-8">
              <ContactFormBlock locale={locale} dict={dict} />
            </div>
          </div>
          {/* Location, hours and the booking hint sit under the form, so neither column leaves a large empty area. */}
          <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-[1.75rem] border border-ink/10 p-7" data-reveal>
                <Icon name="pin" className="h-6 w-6 text-accent-deep" />
                <h3 className="mt-4 font-serif text-2xl text-ink">{t.locationTitle}</h3>
                <p className="mt-2 leading-relaxed text-ink-soft">{dict.common.location}</p>
                <p className="mt-2 leading-relaxed text-ink-soft">{dict.common.homeVisit}</p>
                <a href={`${href(locale, "booking")}?plaats=adres`} className="mt-2 inline-block font-medium text-accent-deep underline underline-offset-4">
                  {locale === "tr" ? "Evde randevu iste" : locale === "en" ? "Request a visit at your address" : "Afspraak op je eigen adres aanvragen"}
                </a>
                <h3 className="mt-6 font-serif text-2xl text-ink">{t.hoursTitle}</h3>
                <p className="mt-2 leading-relaxed text-ink-soft">{t.hoursBody}</p>
              </div>
              <div className="on-dark rounded-[1.75rem] bg-ink p-7 text-paper" data-reveal>
                <Icon name="calendar" className="h-6 w-6 text-accent" />
                <p className="mt-4 leading-relaxed text-paper/80">{t.appointmentHint}</p>
                <ButtonLink href={href(locale, "booking")} variant="gold" className="mt-6 w-full" arrow>
                  {dict.cta.request}
                </ButtonLink>
              </div>
          </div>
          </div>

          <div className="space-y-5 lg:sticky lg:top-[calc(var(--header-safe)+1.5rem)]">
            {telHref() && (
              <a href={telHref()!} className="group block rounded-[1.75rem] bg-glow-soft p-7 transition-colors duration-500 hover:bg-glow" data-reveal>
                <Icon name="phone" className="h-6 w-6 text-accent-deep" />
                <p className="mt-4 text-xs uppercase tracking-[0.18em] text-muted">{t.phoneLabel}</p>
                <p className="mt-1 font-serif text-2xl text-ink">{phoneDisplay()}</p>
              </a>
            )}
            <div className="rounded-[1.75rem] bg-glow-soft p-7" data-reveal>
              <Icon name="mail" className="h-6 w-6 text-accent-deep" />
              <p className="mt-4 text-xs uppercase tracking-[0.18em] text-muted">{t.emailLabel}</p>
              <ProtectedEmail subject={dict.forms.topics.question} className="mt-1 break-all text-left font-serif text-2xl text-ink underline-offset-4 hover:underline" />
              <p className="mt-2 text-sm text-ink-soft">{t.emailNote}</p>
            </div>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="block rounded-[1.75rem] bg-glow-soft p-7" data-reveal>
                <Icon name="whatsapp" className="h-6 w-6 text-accent-deep" />
                <p className="mt-4 font-serif text-2xl text-ink">{dict.whatsapp.label}</p>
              </a>
            )}
          </div>
        </Container>
      </section>

      <section className="section">
        <Container className="grid gap-8 md:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <SectionHeading eyebrow={dict.home.faq.eyebrow} title={dict.home.faq.title} />
          <div data-reveal>
            <Faq items={[dict.faq.general[4], dict.faq.general[5], dict.faq.general[0], dict.faq.general[6]]} />
          </div>
        </Container>
      </section>
    </>
  );
}
