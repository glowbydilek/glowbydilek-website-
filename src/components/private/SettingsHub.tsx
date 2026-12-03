"use client";

import Link from "next/link";
import { useContext } from "react";
import { PanelIcon } from "./PanelIcon";
import { PanelSettingsContext } from "./PanelShell";

/** The Agenda's settings and management pages as one calm list, apart from the daily work menu. */
export function SettingsHub() {
  const ctx = useContext(PanelSettingsContext);
  if (!ctx) return null;
  const row = "flex min-h-16 items-center justify-between gap-3 px-4 py-3 active:bg-sand";
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
      {ctx.items.map((n) => (
        <li key={n.href}>
          <Link href={n.href} className={row}>
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface">
                <PanelIcon name={n.icon ?? "settings"} className="h-5 w-5" />
              </span>
              <span className="font-medium text-ink">{n.label}</span>
            </span>
            <span aria-hidden="true" className="text-muted">›</span>
          </Link>
        </li>
      ))}
      <li>
        <Link href={ctx.admin.href} className={row}>
          <span className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface">
              <PanelIcon name="home" className="h-5 w-5" />
            </span>
            <span className="font-medium text-accent-deep">{ctx.admin.label}</span>
          </span>
          <span aria-hidden="true" className="text-muted">›</span>
        </Link>
      </li>
    </ul>
  );
}
