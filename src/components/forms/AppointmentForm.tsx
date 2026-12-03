"use client";

import { preselectedTreatment } from "@/i18n/config";
import { track } from "@/lib/analytics/track";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { amsterdamToday, TIME_RANGES, validateAppointment, type ErrorCode, type TimeRange } from "@/lib/forms/validation";
import { Icon } from "../ui/Icon";
import { Consent } from "./ContactForm";
import { Honeypot, omit, TextArea, TextField } from "./Fields";
import { DatePicker } from "./DatePicker";
import { shiftDays, type RequestCalendar } from "@/lib/booking/calendar";
import { FormError, FormSuccess } from "./FormStatus";
import { Turnstile, useTurnstileToken } from "./Turnstile";
import { useFormSubmit } from "./useFormSubmit";

type Group = { id: string; name: string | null; treatments: { id: string; name: string; price?: string | null }[] };
/** One website category (same order and names as the menu) with its sub-groups. */
export type FormSection = { id: string; name: string; groups: Group[] };

/**
 * Appointment REQUEST form. Sends the request to the studio mailbox and an
 * acknowledgement to the customer. It never shows availability or confirms
 * an appointment — Dilek confirms personally.
 */
export function AppointmentForm({
  locale,
  t,
  sections,
  calendar,
  privacyHref,
  email,
  notConfirmed,
  turnstileSiteKey,
  promoField = false,
}: {
  locale: "nl" | "en" | "tr";
  t: Dictionary["forms"];
  sections: FormSection[];
  /** Closed weekdays and dates (disabled in the calendar, refused by the API). */
  calendar: RequestCalendar;
  privacyHref: string;
  email: string;
  notConfirmed: string;
  turnstileSiteKey: string;
  /** Show the optional promotion-code field (only while a code promotion runs). */
  promoField?: boolean;
}) {
  const challenge = useTurnstileToken();
  const { state, submit, reset } = useFormSubmit("/api/appointment");
  const formRef = useRef<HTMLFormElement>(null);
  const ids = useMemo(() => sections.flatMap((s) => s.groups.flatMap((g) => g.treatments.map((x) => x.id))), [sections]);
  const sectionOf = useMemo(() => new Map(sections.flatMap((s) => s.groups.flatMap((g) => g.treatments.map((x) => [x.id, s.id] as const)))), [sections]);
  const nameOf = useMemo(() => new Map(sections.flatMap((s) => s.groups.flatMap((g) => g.treatments.map((x) => [x.id, x.name] as const)))), [sections]);
  // One category open at a time: the list stays short on a phone.
  const [active, setActive] = useState(sections[0]?.id ?? "");
  // Earliest selectable date = today in Amsterdam (not UTC, not the device zone).
  const [today] = useState(() => amsterdamToday());
  const empty = { preferredDate: "", alternative: "", name: "", email: "", phone: "", notes: "", promoCode: "" };
  const [values, setValues] = useState(empty);
  const [treatments, setTreatments] = useState<string[]>([]);
  const [timeRange, setTimeRange] = useState<TimeRange | "">("");
  // Owner (3 Dec 2026): every treatment can also be done at the client's own address, by appointment.
  const [place, setPlace] = useState<"salon" | "home">("salon");
  const anyPicked = treatments.length > 0;
  const atHome = anyPicked && place === "home";
  const [privacy, setPrivacy] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [errors, setErrors] = useState<Record<string, ErrorCode>>({});
  // The page is cached: refresh closed days (working hours, closed dates) live.
  const [closedDays, setClosedDays] = useState<RequestCalendar>(calendar);
  useEffect(() => {
    let live = true;
    fetch("/api/booking/closed-days", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: (RequestCalendar & { ok?: boolean }) | null) => {
        if (live && d?.ok && Array.isArray(d.closedWeekdays) && Array.isArray(d.closedDates)) setClosedDays({ closedWeekdays: d.closedWeekdays, closedDates: d.closedDates });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const clear = (k: string) => errors[k] && setErrors((e) => omit(e, k));
  const set = (k: keyof typeof values) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    clear(k);
  };
  // Preselect a treatment from the URL (?behandeling=, ?treatment= or ?bakim=),
  // e.g. when arriving from a treatment page. Read after hydration so the
  // page itself can stay static.
  useEffect(() => {
    const wanted = preselectedTreatment(window.location.search);
    if (!wanted || !ids.includes(wanted)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL after hydration
    setTreatments((s) => (s.includes(wanted) ? s : [...s, wanted]));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- open the category of the preselected treatment
    setActive(sectionOf.get(wanted) ?? sections[0]?.id ?? "");
  }, [ids, sectionOf, sections]);
  // Home visit from the URL (?plaats=thuis, ?place=home or ?yer=ev): open with "at my own address".
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("plaats") === "thuis" || q.get("place") === "home" || q.get("yer") === "ev") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL after hydration
      setPlace("home");
    }
  }, []);

  const toggle = (id: string) => {
    setTreatments((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    clear("treatments");
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const notes = atHome ? `${PLACE[locale].tag}\n${values.notes}`.trim() : values.notes;
    const payload = { ...values, notes, treatments, timeRange, privacy, locale };
    const check = validateAppointment(payload, ids, amsterdamToday());
    if (!check.ok) {
      setErrors(check.errors);
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    if (!challenge.token) {
      challenge.setMissing(true);
      return;
    }
    const ok = await submit({ ...payload, turnstileToken: challenge.token }, honeypot);
    challenge.renew();
    if (ok) {
      track("booking_submitted", { form: "request" });
      setValues(empty);
      setTreatments([]);
      setActive(sections[0]?.id ?? "");
      setTimeRange("");
      setPlace("salon");
      setPrivacy(false);
    }
  }

  if (state.status === "success") {
    return (
      <FormSuccess
        title={t.status.appointmentTitle}
        body={t.status.appointmentBody}
        acknowledged={state.acknowledged}
        t={t}
        onReset={reset}
      />
    );
  }

  const serverFields = state.status === "error" ? state.fields : undefined;
  const fe = (k: string) =>
    k === "promoCode" && (errors[k] || serverFields?.[k]) ? t.errors.promoCode : errors[k] ? t.errors[errors[k]] : serverFields?.[k] ? t.errors[serverFields[k] as ErrorCode] : undefined;

  const chip = (on: boolean) =>
    `sheen relative inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2.5 text-sm transition-all duration-300 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent-deep ${
      on ? "border-ink bg-ink text-paper" : "border-ink/15 bg-surface text-ink hover:border-ink/40"
    }`;

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      onChangeCapture={() => {
        if (formRef.current && !formRef.current.dataset.started) {
          formRef.current.dataset.started = "1";
          track("booking_started", { form: "request" });
        }
      }}
      noValidate
      className="relative space-y-9"
    >
      <Honeypot value={honeypot} onChange={setHoneypot} />

      <fieldset className="min-w-0" aria-describedby={fe("treatments") ? "appt-treatments-error" : "appt-treatments-hint"}>
        <legend className="text-[0.72rem] font-medium uppercase tracking-[0.18em] text-ink">
          {t.treatments} <span aria-hidden="true" className="text-accent-deep">*</span>
        </legend>
        <p id="appt-treatments-hint" className="mt-1 text-sm text-muted">
          {t.treatmentsHint}
        </p>
        {sections.length > 1 && (
          <div className="mt-4">
            <p className="text-sm text-ink-soft">{t.chooseCategory}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {sections.map((sec) => {
                const on = sec.id === active;
                const n = treatments.filter((id) => sectionOf.get(id) === sec.id).length;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    aria-pressed={on}
                    aria-controls={`appt-sec-${sec.id}`}
                    onClick={() => setActive(sec.id)}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-deep ${
                      on ? "border-accent-deep bg-glow-soft text-ink" : "border-ink/15 bg-paper text-ink-soft hover:border-ink/40"
                    }`}
                  >
                    {sec.name}
                    {n > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[0.7rem] text-paper">{n}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {sections.map((sec) => (
          <div key={sec.id} id={`appt-sec-${sec.id}`} hidden={sec.id !== active} className="mt-5 space-y-4 border-t border-line pt-4">
            {sec.groups.map((g) => (
              <div key={g.id}>
                {g.name && <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-accent-deep">{g.name}</p>}
                <div className={`${g.name ? "mt-2" : ""} flex flex-wrap gap-2`}>
                  {g.treatments.map((tr) => {
                    const on = treatments.includes(tr.id);
                    return (
                      <label key={tr.id} data-selected={on ? "true" : undefined} className={chip(on)}>
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          onChange={() => toggle(tr.id)}
                          aria-invalid={fe("treatments") ? true : undefined}
                        />
                        {on && <Icon name="check" className="h-3.5 w-3.5" />}
                        {tr.name}
                        {tr.price && <span className={`text-xs tabular-nums ${on ? "text-paper/70" : "text-muted"}`}>· {tr.price}</span>}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ))}
        {treatments.length > 0 && (
          <div className="mt-5 rounded-2xl bg-surface p-4" aria-live="polite">
            <p className="text-[0.72rem] font-medium uppercase tracking-[0.18em] text-ink">
              {t.selected} ({treatments.length})
            </p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {treatments.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => toggle(id)}
                    aria-label={`${nameOf.get(id) ?? id}: ${t.remove}`}
                    className="inline-flex min-h-9 items-center gap-2 rounded-full bg-paper px-3 text-sm text-ink shadow-card"
                  >
                    {nameOf.get(id) ?? id}
                    <span aria-hidden="true" className="text-muted">×</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {fe("treatments") && (
          <p id="appt-treatments-error" className="mt-3 text-sm text-[#9b3b2f]">
            {fe("treatments")}
          </p>
        )}
      </fieldset>

      {(anyPicked || place === "home") && (
        <fieldset className="min-w-0">
          <legend className="text-[0.72rem] font-medium uppercase tracking-[0.18em] text-ink">{PLACE[locale].legend}</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {(["salon", "home"] as const).map((v) => (
              <label key={v} data-selected={place === v ? "true" : undefined} className={chip(place === v)}>
                <input type="radio" name="appt-place" className="sr-only" checked={place === v} onChange={() => setPlace(v)} />
                {place === v && <Icon name="check" className="h-3.5 w-3.5" />}
                {PLACE[locale][v]}
              </label>
            ))}
          </div>
          {place === "home" && <p className="mt-2 text-sm text-muted">{PLACE[locale].homeHint}</p>}
        </fieldset>
      )}

      <div className="grid gap-6 sm:grid-cols-2">
        <DatePicker
          id="appt-date"
          label={t.preferredDate}
          required
          value={values.preferredDate}
          onChange={(d) => set("preferredDate")({ target: { value: d } })}
          min={today}
          max={shiftDays(today, 365)}
          calendar={closedDays}
          locale={locale}
          error={fe("preferredDate")}
          labels={t.datePicker}
        />
        <fieldset className="min-w-0" aria-describedby={fe("timeRange") ? "appt-time-error" : undefined}>
          <legend className="text-[0.72rem] font-medium uppercase tracking-[0.18em] text-ink">
            {t.timeRange} <span aria-hidden="true" className="text-accent-deep">*</span>
          </legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {TIME_RANGES.map((r) => (
              <label key={r} data-selected={timeRange === r ? "true" : undefined} className={`${chip(timeRange === r)} justify-center`}>
                <input
                  type="radio"
                  name="timeRange"
                  value={r}
                  className="sr-only"
                  checked={timeRange === r}
                  onChange={() => {
                    setTimeRange(r);
                    clear("timeRange");
                  }}
                />
                {t.timeRanges[r]}
                {timeRange === r && <span aria-hidden="true" className="pick-star absolute right-3 top-1.5" />}
              </label>
            ))}
          </div>
          {fe("timeRange") && (
            <p id="appt-time-error" className="mt-2 text-sm text-[#9b3b2f]">
              {fe("timeRange")}
            </p>
          )}
        </fieldset>
      </div>

      <TextField id="appt-alternative" label={t.alternative} optionalLabel={t.optional} placeholder={t.alternativePlaceholder} value={values.alternative} onChange={set("alternative")} error={fe("alternative")} maxLength={200} />

      <div className="grid gap-6 sm:grid-cols-2">
        <TextField id="appt-name" label={t.name} required autoComplete="name" value={values.name} onChange={set("name")} error={fe("name")} />
        <TextField id="appt-email" label={t.email} required type="email" inputMode="email" autoComplete="email" value={values.email} onChange={set("email")} error={fe("email")} />
        <TextField id="appt-phone" label={t.phone} optionalLabel={t.optional} type="tel" inputMode="tel" autoComplete="tel" value={values.phone} onChange={set("phone")} error={fe("phone")} />
      </div>

      {promoField && (
        <TextField id="appt-promo" label={t.promoCode} optionalLabel={t.optional} value={values.promoCode} onChange={set("promoCode")} error={fe("promoCode")} maxLength={30} autoComplete="off" />
      )}

      <TextArea id="appt-notes" label={t.notes} optionalLabel={t.optional} placeholder={t.notesPlaceholder} value={values.notes} onChange={set("notes")} error={fe("notes")} maxLength={1500} rows={4} />

      <Consent
        id="appt-privacy"
        checked={privacy}
        onChange={(v) => {
          setPrivacy(v);
          clear("privacy");
        }}
        t={t}
        privacyHref={privacyHref}
        error={fe("privacy")}
      />

      <p className="flex gap-3 rounded-2xl bg-accent/12 p-4 text-sm leading-relaxed text-ink-soft">
        <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0 text-accent-deep" />
        {notConfirmed}
      </p>

      <div>
        <Turnstile
          siteKey={turnstileSiteKey}
          action="appointment"
          locale={locale}
          resetKey={challenge.resetKey}
          onToken={challenge.setToken}
          labels={{ title: t.challengeLabel, loading: t.challengeLoading, blocked: t.challengeBlocked, email, unavailable: t.status.unavailable }}
        />
        {challenge.missing && (
          <p id="appt-challenge-error" role="alert" className="mt-2 text-sm text-[#9b3b2f]">
            {t.errors.challenge}
          </p>
        )}
      </div>

      <FormError state={state} t={t} email={email} />

      <button
        type="submit"
        disabled={state.status === "sending"}
        className="group inline-flex w-full items-center justify-center gap-3 rounded-full bg-ink px-8 py-4 text-[0.74rem] font-medium uppercase tracking-[0.2em] text-paper shadow-soft transition-colors duration-500 hover:bg-ink-soft disabled:cursor-wait disabled:opacity-70 sm:w-auto"
      >
        {state.status === "sending" ? t.sending : t.submitAppointment}
        <Icon name="arrow" className="h-4 w-4 transition-transform duration-500 group-hover:translate-x-1" />
      </button>
    </form>
  );
}

const PLACE: Record<"nl" | "en" | "tr", { legend: string; salon: string; home: string; homeHint: string; tag: string }> = {
  nl: {
    legend: "Waar wil je waxen?",
    salon: "In de salon (Amsterdam-Noord)",
    home: "Op mijn eigen adres",
    homeHint: "Alle behandelingen kunnen op afspraak ook op je eigen adres, in Amsterdam en omgeving. Zet je adres bij de opmerkingen of Dilek vraagt het persoonlijk.",
    tag: "[Op mijn eigen adres]",
  },
  en: {
    legend: "Where would you like your waxing?",
    salon: "At the salon (Amsterdam-Noord)",
    home: "At my own address",
    homeHint: "Every treatment can also be done at your own address by appointment, in Amsterdam and the surrounding area. Add your address in the notes or Dilek will ask personally.",
    tag: "[At my own address]",
  },
  tr: {
    legend: "Ağdayı nerede istersin?",
    salon: "Salonda (Amsterdam-Noord)",
    home: "Kendi adresimde",
    homeHint: "Tüm bakımlar randevuyla kendi adresinde de yapılabilir; Amsterdam ve çevresinde. Adresini notlara yaz ya da Dilek kişisel olarak sorar.",
    tag: "[Kendi adresimde]",
  },
};
