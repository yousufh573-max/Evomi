import { NextResponse, type NextRequest } from 'next/server';
import { ADMIN_INTERNAL_PATH, ADMIN_PATH, isUnder } from '@/lib/adminPath';

// Runs before every page: sets a per-request CSP nonce, sends visitors to /maintenance while the site is off,
// and serves the operator console only from its configured path.

const API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api').replace(/\/+$/u, '');
const DEV = process.env.NODE_ENV !== 'production';
const MAINTENANCE = '/maintenance';

// proxy.ts runs again on the address it rewrites to. The console's rewrite carries this per-process value so the
// second pass can tell it apart from someone typing the internal address.
const PASS_HEADER = 'x-opproxy-console-pass';
const PASS = crypto.randomUUID();

const apiOrigin = (() => {
  try {
    return new URL(API).origin;
  } catch {
    return '';
  }
})();

const CLARITY = ['https://www.clarity.ms', ...'abcdefghijklmnopqrstuvwxyz'.split('').map((letter) => `https://${letter}.clarity.ms`), 'https://c.bing.com'];
const TURNSTILE = 'https://challenges.cloudflare.com';
const SCRIPTS = [TURNSTILE, 'https://www.clarity.ms', 'https://scripts.clarity.ms', 'https://static.cloudflareinsights.com'];
const CONNECT = [TURNSTILE, 'https://*.challenges.cloudflare.com', ...CLARITY, 'https://cloudflareinsights.com'];

export function buildContentSecurityPolicy(nonce: string) {
  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    ['base-uri', ["'self'"]],
    ['object-src', ["'none'"]],
    ['frame-ancestors', ["'none'"]],
    ['form-action', ["'self'"]],
    ['script-src', ["'self'", `'nonce-${nonce}'`, ...(DEV ? ["'unsafe-eval'"] : []), ...SCRIPTS]],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:', ...CLARITY]],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', ["'self'", apiOrigin, ...CONNECT].filter(Boolean)],
    ['frame-src', ["'self'", TURNSTILE]],
    ['worker-src', ["'self'", 'blob:']],
  ];
  const lines = directives.map(([name, sources]) => `${name} ${sources.join(' ')}`);
  if (!DEV) lines.push('upgrade-insecure-requests');
  return lines.join('; ');
}

/** Fails open: if the status cannot be read, the site stays up. */
async function siteIsOff(): Promise<boolean> {
  try {
    const response = await fetch(`${API}/status/maintenance`, { cache: 'no-store', signal: AbortSignal.timeout(2_500) });
    if (!response.ok) return false;
    return ((await response.json()) as { websiteMaintenance?: boolean }).websiteMaintenance === true;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isUnder(pathname, ADMIN_INTERNAL_PATH) && request.headers.get(PASS_HEADER) === PASS) {
    // Our own console rewrite: the first pass already set the nonce and policy.
    return NextResponse.next({ request: { headers: request.headers } });
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = buildContentSecurityPolicy(nonce);
  const forwarded = new Headers(request.headers);
  forwarded.set('x-nonce', nonce);
  forwarded.set('Content-Security-Policy', policy);
  forwarded.delete(PASS_HEADER);
  const sign = (response: NextResponse) => {
    response.headers.set('Content-Security-Policy', policy);
    return response;
  };

  // The console's internal route has no public name: asking for it directly is a 404.
  if (isUnder(pathname, ADMIN_INTERNAL_PATH)) {
    return sign(NextResponse.rewrite(new URL('/__missing', request.url), { request: { headers: forwarded } }));
  }

  const isConsole = isUnder(pathname, ADMIN_PATH);
  if (!isConsole) {
    const off = await siteIsOff();
    if (off && pathname !== MAINTENANCE) return sign(NextResponse.redirect(new URL(MAINTENANCE, request.url)));
    if (!off && pathname === MAINTENANCE) return sign(NextResponse.redirect(new URL('/', request.url)));
  }

  if (isConsole) {
    const target = new URL(`${ADMIN_INTERNAL_PATH}${pathname.slice(ADMIN_PATH.length)}`, request.url);
    target.search = request.nextUrl.search;
    forwarded.set(PASS_HEADER, PASS);
    return sign(NextResponse.rewrite(target, { request: { headers: forwarded } }));
  }

  return sign(NextResponse.next({ request: { headers: forwarded } }));
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml|.*\\..*).*)'],
};
