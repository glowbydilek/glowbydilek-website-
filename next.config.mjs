// @ts-check

/**
 * Plain JavaScript config (not TypeScript) on purpose: a `next.config.ts`
 * must be transpiled by Next.js's SWC compiler before it can be loaded,
 * which fails on hosts where the native SWC binary cannot run, such as
 * Hostinger's Node.js build environment (glibc older than 2.29).
 *
 * Hostinger Node.js Web Apps run `npm run build` followed by `npm start`
 * (`next start`), which listens on the PORT environment variable.
 */
const dev = process.env.NODE_ENV === "development";

/**
 * Content Security Policy. Cloudflare Turnstile needs its script and iframe
 * from challenges.cloudflare.com. 'unsafe-inline' is required for the inline
 * scripts Next.js emits on statically generated pages.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://www.googletagmanager.com`,
  "style-src 'self' 'unsafe-inline'",
  // Google Analytics endpoints are only contacted after the owner enabled GA4 AND the visitor consented.
  "img-src 'self' data: blob: https://*.google-analytics.com https://*.googletagmanager.com",
  "font-src 'self' data:",
  "frame-src https://challenges.cloudflare.com",
  "connect-src 'self' https://challenges.cloudflare.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
  "form-action 'self'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Media uploads in the admin (images up to 12 MB) are sent through Server Actions.
  // `cpus` caps the parallel build workers: Hostinger reports 63 cores, and each
  // worker opens its own database connection while pre-rendering pages, which
  // exceeded the per-user connection limit of the shared MySQL server.
  experimental: { serverActions: { bodySizeLimit: "14mb" }, cpus: Math.max(1, Number(process.env.BUILD_WORKERS) || 4) },
  // pdfkit reads its font metrics from node_modules at runtime; keep it unbundled.
  serverExternalPackages: ["pdfkit"],
  // Embedded PDF fonts are read from disk at runtime (lib/pdf/fonts.ts).
  outputFileTracingIncludes: { "/**": ["./assets/pdf-fonts/**"] },
  poweredByHeader: false,
  // Hostinger's CDN honours stale-while-revalidate. Next.js's default (one year) let
  // phones keep getting an old copy of a page long after a deploy; cap it at 10 minutes.
  expireTime: 600,
  /**
   * Convenience redirects for short or guessable URLs. No existing page URL
   * changed in this release; category anchors (/waxbehandelingen#face) keep
   * working on the overview page.
   */
  async redirects() {
    return [
      // One canonical host: www.glowbydilek.nl answered with a duplicate copy of
      // every page (200) instead of redirecting. Permanent redirect to the bare
      // domain, path and query preserved (canonical tags already use it).
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.glowbydilek.nl" }],
        destination: "https://glowbydilek.nl/:path*",
        permanent: true,
      },
      { source: "/faq", destination: "/veelgestelde-vragen", permanent: true },
      { source: "/afspraak", destination: "/afspraak-maken", permanent: true },
      { source: "/waxbehandelingen/intiem", destination: "/waxbehandelingen/bikini-intiem", permanent: true },
      { source: "/waxbehandelingen/bikini", destination: "/waxbehandelingen/bikini-intiem", permanent: true },
      { source: "/en/waxing-treatments/intimate", destination: "/en/waxing-treatments/bikini-intimate", permanent: true },
      { source: "/en/waxing-treatments/bikini", destination: "/en/waxing-treatments/bikini-intimate", permanent: true },
      { source: "/en/how-it-works", destination: "/en/appointment-process", permanent: true },
      { source: "/en/book", destination: "/en/book-appointment", permanent: true },
      // Owner (24 Nov 2026): only the Hollywood (full Brazilian) is offered.
      { source: "/waxbehandelingen/bikini-intiem/brazilian-wax", destination: "/waxbehandelingen/bikini-intiem/hollywood-wax", permanent: true },
      { source: "/en/waxing-treatments/bikini-intimate/brazilian-wax", destination: "/en/waxing-treatments/bikini-intimate/hollywood-wax", permanent: true },
      { source: "/tr/agda/bikini-bolgesi/brezilya-agdasi", destination: "/tr/agda/bikini-bolgesi/hollywood-agdasi", permanent: true },
      // Owner (24 Nov 2026): the facial with steam is the deep cleansing facial.
      { source: "/gezichtsbehandelingen/gezichtsbehandeling-met-stoom", destination: "/gezichtsbehandelingen/dieptereinigende-gezichtsbehandeling", permanent: true },
      { source: "/en/facial-treatments/facial-care-with-steam", destination: "/en/facial-treatments/deep-cleansing-facial", permanent: true },
      { source: "/tr/yuz-bakimlari/buhar-destekli-yuz-bakimi", destination: "/tr/yuz-bakimlari/derin-temizleyici-yuz-bakimi", permanent: true },
      // The owner's area was renamed from /ajanda to /agenda (old links in emails keep working).
      { source: "/ajanda/agenda", destination: "/agenda/kalender", permanent: true },
      { source: "/ajanda/:path*", destination: "/agenda/:path*", permanent: true },
      { source: "/ajanda", destination: "/agenda", permanent: true },
    ];
  },
  async headers() {
    const privateHeaders = [
      { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      { key: "Cache-Control", value: "private, no-store, max-age=0" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ];
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: privateHeaders },
      { source: "/admin", headers: privateHeaders },
      { source: "/agenda/:path*", headers: privateHeaders },
      { source: "/agenda", headers: privateHeaders },
      { source: "/login", headers: privateHeaders },
      // Personal price-proposal links: never indexed, cached or leaked via Referer.
      { source: "/offerte/:path*", headers: privateHeaders },
      { source: "/en/quote/:path*", headers: privateHeaders },
      { source: "/tr/teklif/:path*", headers: privateHeaders },
      { source: "/login/:path*", headers: privateHeaders },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }, { key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
