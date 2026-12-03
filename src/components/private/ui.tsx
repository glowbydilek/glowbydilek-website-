"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cloneElement, isValidElement, useContext, useId } from "react";
import { ActionPending } from "./pending";
import { useFormStatus } from "react-dom";
import { useT } from "./PanelLangProvider";

/** Translates plain-string children/props (Turkish dictionary keyed by Dutch); other nodes pass through. */
function useTn() {
  const t = useT();
  return <N,>(v: N): N => (typeof v === "string" ? (t(v) as N) : v);
}

/** Small UI kit for the private areas (admin and agenda): clear, calm, large touch targets. */

const btnBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60";
const btnVariants = {
  primary: "bg-ink text-paper hover:bg-ink-soft",
  gold: "bg-accent text-ink hover:bg-glow",
  outline: "border border-ink/25 text-ink hover:border-ink hover:bg-ink/5",
  danger: "bg-[#8e2f24] text-white hover:bg-[#74261d]",
  ghost: "text-ink hover:bg-ink/6",
};
export type BtnVariant = keyof typeof btnVariants;

export function btnClass(variant: BtnVariant = "primary", extra = "") {
  return `${btnBase} ${btnVariants[variant]} ${extra}`;
}

export function Button({ variant = "primary", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return <button {...rest} className={btnClass(variant, className)} />;
}

export function SubmitButton({ children, pending, variant = "primary", className = "", confirm, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { pending?: string; variant?: BtnVariant; confirm?: string }) {
  const { pending: formBusy } = useFormStatus();
  const actionBusy = useContext(ActionPending);
  const busy = formBusy || actionBusy;
  const tn = useTn();
  return (
    <button
      type="submit"
      {...rest}
      disabled={busy || rest.disabled}
      onClick={(e) => {
        if (confirm && !window.confirm(tn(confirm))) e.preventDefault();
        rest.onClick?.(e);
      }}
      className={btnClass(variant, className)}
    >
      {busy ? tn(pending ?? "Bezig…") : tn(children)}
    </button>
  );
}

export function LinkButton({ href, variant = "outline", children, className = "", prefetch }: { href: string; variant?: BtnVariant; children: ReactNode; className?: string; prefetch?: boolean }) {
  const tn = useTn();
  return (
    <Link href={href} prefetch={prefetch} className={btnClass(variant, className)}>
      {tn(children)}
    </Link>
  );
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string }) {
  // Links the label to its control automatically (accessible name), unless the caller passes htmlFor.
  const auto = useId();
  const tn = useTn();
  let id = htmlFor;
  let control = children;
  if (!id && isValidElement<{ id?: string }>(children)) {
    id = children.props.id ?? auto;
    if (!children.props.id) control = cloneElement(children, { id });
  }
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {tn(label)}
      </label>
      {control}
      {hint && !error && <p className="text-xs text-muted">{tn(hint)}</p>}
      {error && <p className="text-sm text-[#8e2f24]">{tn(error)}</p>}
    </div>
  );
}

const inputCls =
  "block w-full rounded-xl border border-ink/20 bg-white px-3.5 py-2.5 text-base text-ink shadow-sm outline-none transition focus:border-accent-deep focus:ring-2 focus:ring-accent/40 disabled:bg-sand";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  const tn = useTn();
  return <input {...props} placeholder={tn(props.placeholder)} className={`${inputCls} ${props.className ?? ""}`} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const tn = useTn();
  return <textarea {...props} placeholder={tn(props.placeholder)} className={`${inputCls} ${props.className ?? ""}`} />;
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputCls} ${props.className ?? ""}`} />;
}

export function Card({ children, className = "", title, actions }: { children: ReactNode; className?: string; title?: string; actions?: ReactNode }) {
  const tn = useTn();
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-6 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="font-serif text-xl text-ink sm:text-2xl">{tn(title)}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "success" | "error" | "warning"; children: ReactNode }) {
  const tn = useTn();
  const tones = {
    info: "border-line bg-surface text-ink",
    success: "border-[#5c7f5a]/40 bg-[#eef4ec] text-[#2f4b2d]",
    error: "border-[#8e2f24]/30 bg-[#fbeeec] text-[#74261d]",
    warning: "border-accent/60 bg-[#fbf3e4] text-[#5a4320]",
  };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${tones[tone]}`}>
      {tn(children)}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "pending" | "confirmed" | "cancelled" | "done" | "warning" }) {
  const tn = useTn();
  const tones = {
    neutral: "bg-sand text-ink",
    pending: "bg-[#fbf0d9] text-[#6b4b12]",
    confirmed: "bg-[#e3efe1] text-[#2f4b2d]",
    cancelled: "bg-[#f6e1de] text-[#74261d]",
    done: "bg-[#e6e9f2] text-[#2f3a5a]",
    warning: "bg-[#fbe8d3] text-[#6b3a12]",
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{tn(children)}</span>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  const tn = useTn();
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
      <div>
        <h1 className="font-serif text-[1.75rem] leading-tight text-ink sm:text-4xl">{tn(title)}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{tn(subtitle)}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Key figure (finance, CRM metrics). On a phone a compact row (label left, figure right); larger tile from tablet up. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  const tn = useTn();
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-2.5 sm:block sm:rounded-2xl sm:p-4">
      <p className="text-sm text-muted sm:text-xs sm:uppercase sm:tracking-[0.12em]">{tn(label)}</p>
      <p className="shrink-0 break-words text-right font-serif text-xl leading-tight text-ink sm:mt-1 sm:text-left sm:text-[1.7rem]">{value}</p>
      {hint && <p className="mt-1 hidden text-xs text-muted sm:block">{tn(hint)}</p>}
    </div>
  );
}
