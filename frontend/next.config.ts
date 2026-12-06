import type { NextConfig } from "next";
import { ADMIN_INTERNAL_PATH, ADMIN_PATH } from "./src/lib/adminPath";

const isDevelopment = process.env.NODE_ENV !== "production";
const turnstileDisabled = process.env.NEXT_PUBLIC_TURNSTILE_DISABLED !== "false";
const turnstileTestSiteKeys = new Set([
  "1x00000000000000000000AA",
  "2x00000000000000000000AB",
  "1x00000000000000000000BB",
  "2x00000000000000000000BB",
  "3x00000000000000000000FF",
]);

if (!isDevelopment && !turnstileDisabled) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!siteKey || turnstileTestSiteKeys.has(siteKey)) {
    throw new Error("NEXT_PUBLIC_TURNSTILE_SITE_KEY must use a production Cloudflare Turnstile site key");
  }
}

const securityHeaders = [
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  ...(isDevelopment ? [] : [{
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  }]),
];

const nextConfig: NextConfig = {
  // Production builds on a 2 GB server: one static-generation worker, no Turbopack source maps or build cache.
  experimental: {
    cpus: 1,
    turbopackSourceMaps: false,
    turbopackFileSystemCacheForBuild: false,
  },
  // `pnpm build` runs `tsc --noEmit` first; checking inside `next build` overlaps Turbopack's memory and nearly doubles the peak.
  typescript: {
    ignoreBuildErrors: true,
  },
  turbopack: {
    root: process.cwd(),
  },
  // Addresses from before the console rebuild; query strings such as ?amountGB= carry over.
  async redirects() {
    return [
      { source: "/dashboard", destination: "/app", permanent: true },
      { source: "/dashboard/top-up", destination: "/app/billing", permanent: true },
      { source: "/dashboard/transactions", destination: "/app/history", permanent: true },
      { source: "/proxies", destination: "/pricing", permanent: true },
      { source: "/auth/login", destination: "/sign-in", permanent: true },
      { source: "/auth/register", destination: "/sign-up", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      // The console and its internal route are never indexed, at the path or below it.
      ...[ADMIN_PATH, ADMIN_INTERNAL_PATH].flatMap((base) => [base, `${base}/:path*`]).map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ];
  },
};

export default nextConfig;
