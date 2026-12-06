// Where the operator console lives. Each deployment picks its own path with NEXT_PUBLIC_ADMIN_PATH; the console
// itself is served from an internal route that proxy.ts only reaches through that path.
export const ADMIN_PATH_DEFAULT = '/ops';
export const ADMIN_INTERNAL_PATH = '/operator';

// First segments the site already uses, which the console must never shadow.
const TAKEN = new Set([
  'app', 'api', 'operator', 'pricing', 'sign-in', 'sign-up', 'privacy-policy', 'terms-of-service', 'maintenance',
  'dashboard', 'auth', 'proxies', 'robots.txt', 'sitemap.xml', 'icon.svg', '_next',
]);

/** A single lowercase segment such as "/back-office-7f3k", or the default when the value is unusable. */
export function adminPathFrom(raw: string | undefined): string {
  const value = raw?.trim().replace(/\/+$/u, '') ?? '';
  const match = /^\/([a-z0-9][a-z0-9-]{1,62})$/u.exec(value);
  return match && !TAKEN.has(match[1]) ? value : ADMIN_PATH_DEFAULT;
}

export const ADMIN_PATH = adminPathFrom(process.env.NEXT_PUBLIC_ADMIN_PATH);

export const isUnder = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);
