import sitemap from "../sitemap";
import { siteConfig } from "@/content/site";
import { publicItems, publicSections } from "@/lib/catalogue";
import { ensureContent } from "@/lib/cms/store";

/**
 * /llms.txt for AI assistants and AI search (ChatGPT, Perplexity, Claude,
 * Gemini, Copilot, Google AI Mode).
 *
 * Built automatically: every page in the sitemap and every published price
 * is listed, so a new page, blog post, language version or price change
 * appears here without editing this file. Only confirmed facts are written
 * (no street address, no ratings, no invented claims; see src/content/site.ts).
 */
export const revalidate = 3600;

type Lang = "nl" | "en" | "tr";

const LANG_TITLES: Record<Lang, string> = {
  nl: "Pages in Dutch (Nederlands)",
  en: "Pages in English",
  tr: "Pages in Turkish (Türkçe)",
};

function langOf(path: string): Lang {
  if (path === "/en" || path.startsWith("/en/")) return "en";
  if (path === "/tr" || path.startsWith("/tr/")) return "tr";
  return "nl";
}

function label(path: string): string {
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "en" || parts[0] === "tr") parts.shift();
  if (!parts.length) return "Home";
  const words = (s: string) => decodeURIComponent(s).replace(/-/g, " ");
  const last = words(parts[parts.length - 1]);
  const head = last.charAt(0).toUpperCase() + last.slice(1);
  return parts.length > 1 ? `${head} (${parts.slice(0, -1).map(words).join(" > ")})` : head;
}

const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;

/** Published prices per section, straight from the catalogue (same source as the prices page). */
function priceLines(): string[] {
  const out: string[] = [];
  for (const sec of publicSections("en")) {
    const rows = publicItems({ sectionId: sec.id, locale: "en" }).flatMap((t) => {
      if (t.pricing.mode === "on_request" || !t.pricing.cents) return [];
      const from = t.pricing.mode === "fixed" ? "" : "from ";
      return [`${t.name.en} ${from}${euro(t.pricing.cents)}`];
    });
    if (rows.length) out.push(`- ${sec.name.en}: ${rows.join("; ")}`);
  }
  return out;
}

export async function GET() {
  await ensureContent();
  const entries = await sitemap();
  const base = siteConfig.url.replace(/\/$/, "");
  const pages: Record<Lang, string[]> = { nl: [], en: [], tr: [] };
  let newest = 0;
  for (const e of entries) {
    const path = e.url.replace(base, "") || "/";
    pages[langOf(path)].push(`- [${label(path)}](${e.url})`);
    const time = e.lastModified ? new Date(e.lastModified).getTime() : 0;
    if (time > newest) newest = time;
  }
  const updated = new Date(newest || Date.now()).toISOString().slice(0, 10);
  const c = siteConfig.contact;
  const prices = priceLines();

  const lines: (string | false | undefined)[] = [
    `# ${siteConfig.name}`,
    "",
    `> ${siteConfig.name} is a beauty specialist for women in Amsterdam, the Netherlands, run by Dilek, a qualified beauty specialist (level 3) and certified make-up artist. Women only, by appointment only. Waxing (face, body, bikini line and Hollywood, also called full Brazilian), facials, relaxing massages and body treatments, plus bridal and occasion make-up. Every treatment is also available as a home visit at the client's own address in Amsterdam and the surrounding area. Website in Dutch, English and Turkish.`,
    "",
    `Last updated: ${updated}`,
    "",
    "## Contact",
    `- Business name: ${siteConfig.name}`,
    "- Specialist: Dilek (beauty specialist level 3, certified make-up artist)",
    `- Email: ${c.email}`,
    c.phone && `- Phone: ${c.phone}`,
    `- Website: ${base}/`,
    `- Request an appointment online: ${base}/afspraak-maken (English: ${base}/en/book-appointment, Turkish: ${base}/tr/randevu)`,
    `- Home visit request: ${base}/afspraak-maken?plaats=adres`,
    "- Location: Amsterdam. Appointments only, no walk-ins. The exact address is shared personally after the appointment is confirmed.",
    "- Languages: Dutch, English and Turkish",
    "",
    "## Why clients choose Glow by Dilek",
    "- Women only: a calm, private setting where every client feels at ease, also for intimate waxing.",
    "- One client at a time and one fixed specialist: Dilek does every treatment herself.",
    "- Qualified: beauty specialist (level 3) and certified make-up artist, with certificates for all services.",
    "- Hygiene first: a clean workspace and fresh materials for every client.",
    "- Honest advice: if a treatment is not wise for your skin right now, you hear it beforehand.",
    "- Every appointment is confirmed personally by Dilek.",
    "",
    "## Home visits and service area",
    "- Every treatment (waxing, facials, massages, body treatments) can be booked at the client's own address in Amsterdam and the surrounding area.",
    c.welcomesFrom?.length ? `- Clients are also welcome from: ${c.welcomesFrom.join(", ")}.` : false,
    "- Bridal make-up, henna night (kına) and occasion make-up on location anywhere in the Netherlands, for Dutch, Turkish and Moroccan weddings. Weekend weddings are booked at least three days ahead.",
    "",
    "## How booking works",
    "1. Choose one or more treatments online and give a preferred date and time of day.",
    "2. You receive an automatic receipt by email. This is a request, not yet a confirmed appointment.",
    "3. Dilek checks the request and confirms it personally, or proposes another moment.",
    "4. After confirmation you receive all practical details.",
    "",
    "## Prices",
    ...(prices.length ? prices : ["- See the prices page."]),
    "- Bridal and occasion make-up: price on request (quote).",
    `- Full price list: ${base}/prijzen (English: ${base}/en/prices)`,
    "",
    "## Frequently asked questions",
    "- Is Glow by Dilek only for women? Yes. Treatments are for women only, by appointment.",
    "- Can I have a treatment at my own address? Yes. Every treatment can be booked as a home visit in Amsterdam and the surrounding area.",
    "- How long should hair be for waxing? At least 0.5 cm, about the length of a grain of rice, usually two to four weeks after shaving.",
    "- Does waxing hurt? You feel a short, sharp sensation that fades quickly. The first time is usually the most sensitive; with regular waxing many clients find it less intense.",
    "- How do I book? Request an appointment online; Dilek confirms it personally by email.",
    "- Does Dilek do bridal make-up? Yes: bridal make-up with a trial, full-day bridal assistance, henna night make-up and make-up for mothers, bridesmaids and guests, anywhere in the Netherlands.",
    "",
    ...(["nl", "en", "tr"] as Lang[]).flatMap((l) => (pages[l].length ? [`## ${LANG_TITLES[l]}`, ...pages[l], ""] : [])),
  ];

  const body = lines.filter((l): l is string => typeof l === "string").join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
