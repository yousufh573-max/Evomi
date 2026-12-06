// After signing in, people go back to where they were in the customer app, and nowhere else.
const HOME = '/app';
const ORIGIN = 'https://opproxy.invalid';

const inApp = (pathname: string) => pathname === HOME || pathname.startsWith(`${HOME}/`);

export function getSafePostAuthPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return HOME;
  try {
    const url = new URL(value, ORIGIN);
    return url.origin === ORIGIN && inApp(url.pathname) ? `${url.pathname}${url.search}${url.hash}` : HOME;
  } catch {
    return HOME;
  }
}

export function buildAuthPath(route: '/sign-in' | '/sign-up', destination: string): string {
  return `${route}?next=${encodeURIComponent(getSafePostAuthPath(destination))}`;
}
