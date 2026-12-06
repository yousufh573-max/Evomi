import type { MetadataRoute } from 'next';

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001').replace(/\/+$/u, '');

// The console's address is deliberately not named here; its pages send their own noindex header.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/app/'] },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
