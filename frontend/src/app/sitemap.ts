import type { MetadataRoute } from 'next';

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001').replace(/\/+$/u, '');

// Public pages only; the customer app and the console are never listed.
const PAGES: { path: string; changed: string; often: 'weekly' | 'yearly'; weight: number }[] = [
  { path: '', changed: '2026-10-20', often: 'weekly', weight: 1 },
  { path: '/pricing', changed: '2026-10-20', often: 'weekly', weight: 0.8 },
  { path: '/privacy-policy', changed: '2026-10-05', often: 'yearly', weight: 0.3 },
  { path: '/terms-of-service', changed: '2026-10-05', often: 'yearly', weight: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((page) => ({ url: `${SITE}${page.path}`, lastModified: page.changed, changeFrequency: page.often, priority: page.weight }));
}
