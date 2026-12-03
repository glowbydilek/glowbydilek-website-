import type { MetadataRoute } from "next";
import { siteConfig } from "@/content/site";

/** Private areas (also login-protected and sent with X-Robots-Tag: noindex). */
const PRIVATE = ["/admin", "/agenda", "/ajanda", "/login", "/api/", "/intake"];

/** AI search and user-requested assistants: they cite and link pages in answers. */
const AI_SEARCH = ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "Claude-SearchBot", "Claude-User"];

/**
 * AI model crawlers. Allowed on public pages for brand awareness: they let
 * ChatGPT, Gemini (Google-Extended also controls grounding in Gemini Apps),
 * Claude, Apple Intelligence and Meta AI (Instagram, WhatsApp) know the
 * salon by name. Private areas stay blocked.
 */
const AI_MODELS = ["GPTBot", "Google-Extended", "ClaudeBot", "Applebot-Extended", "CCBot", "meta-externalagent"];

/** Aggressive scraper without a search product: stays blocked. */
const BLOCKED = ["Bytespider"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // Search engines, AI search and user-requested AI assistants: all public pages.
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      // Named explicitly so the intent is clear; same rules as everyone else.
      { userAgent: [...AI_SEARCH, ...AI_MODELS], allow: "/", disallow: PRIVATE },
      { userAgent: BLOCKED, disallow: "/" },
    ],
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  };
}
