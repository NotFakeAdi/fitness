import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/** Supabase project origin (https + wss for Realtime), when configured at build time. */
function supabaseOrigins(): string[] {
  const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  if (!raw) return [];
  try {
    const u = new URL(raw);
    return [u.origin, `wss://${u.host}`];
  } catch {
    return [];
  }
}

/**
 * Content Security Policy.
 *
 * Trade-off (documented in SECURITY.md): script-src / style-src allow
 * 'unsafe-inline'. Next's inline bootstrap scripts would otherwise need a
 * per-request nonce, which forces every page to render dynamically and breaks
 * the static, offline-cached app shell this local-first PWA depends on. The
 * rest of the policy still blocks third-party scripts, framing, plugins,
 * <base> hijacking and exfiltration to unknown hosts. Dev adds 'unsafe-eval'
 * (React's dev tooling needs it; production does not).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://raw.githubusercontent.com https://images.openfoodfacts.org https://*.openfoodfacts.org https://lh3.googleusercontent.com",
  "font-src 'self' data:",
  [
    "connect-src 'self'",
    ...supabaseOrigins(),
    "https://*.supabase.co wss://*.supabase.co",
    "https://world.openfoodfacts.org https://search.openfoodfacts.org",
    // The service worker refreshes cached exercise images with fetch().
    "https://raw.githubusercontent.com",
  ].join(" "),
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.supabase.co https://accounts.google.com",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(), screen-wake-lock=(self), payment=(), usb=(), browsing-topics=()",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

// The app is local-first: every screen reads IndexedDB in the browser, so
// pages are client components and nothing is prerendered with user data.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "raw.githubusercontent.com", pathname: "/yuhonas/free-exercise-db/**" },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // (/admin and /reset-password read cookies, so Next already sends
      // "private, no-cache, no-store" for them; the service worker skips them too.)
      // The worker script itself is always revalidated so fixes ship promptly.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
