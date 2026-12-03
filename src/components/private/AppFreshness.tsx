"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const HIDDEN_RELOAD_MS = 30 * 60_000;

/**
 * Keeps the installed Agenda app (PWA) up to date. A phone keeps the app open
 * in the background for days, so after a deploy it would go on showing the old
 * screens. When the app comes back to the front it:
 * - reloads completely when a new version is live (or after 30 minutes away),
 * - otherwise refreshes the data of the current screen.
 * Renders nothing.
 */
export function AppFreshness() {
  const router = useRouter();
  useEffect(() => {
    let base: string | null = null;
    let hiddenAt = 0;
    const version = () =>
      fetch("/api/agenda/versie", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { v?: unknown } | null) => (typeof d?.v === "string" && d.v ? d.v : null))
        .catch(() => null);
    version().then((v) => {
      base = v;
    });
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const v = await version();
      if (base && v && v !== base) {
        window.location.reload();
        return;
      }
      if (!base && v) base = v;
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > HIDDEN_RELOAD_MS) {
        window.location.reload();
        return;
      }
      router.refresh();
      check();
    };
    // Restored from the browser's back/forward memory: always load it fresh.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    const t = setInterval(check, 5 * 60_000);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
  return null;
}
