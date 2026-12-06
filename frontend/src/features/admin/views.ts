import { CircleAlert, Gauge, KeyRound, LayoutList, ScrollText, Settings, Ticket, Users, type LucideIcon } from 'lucide-react';

export type ViewKey = 'overview' | 'topups' | 'users' | 'provider' | 'coupons' | 'cdks' | 'settings' | 'logs';

export interface ViewInfo {
  key: ViewKey;
  /** URL segment after the console path; empty for the overview. */
  slug: string;
  label: string;
  title: string;
  lede: string;
  icon: LucideIcon;
}

export const VIEWS: ViewInfo[] = [
  { key: 'overview', slug: '', label: 'Overview', title: 'Overview', lede: 'What needs a decision, and the latest activity.', icon: Gauge },
  { key: 'topups', slug: 'top-ups', label: 'Payments', title: 'Payments', lede: 'Every order and recharge, filterable, with review for the ones that are stuck.', icon: LayoutList },
  { key: 'users', slug: 'users', label: 'Customers', title: 'Customers', lede: 'Accounts, proxy access and traffic. Open one to act on it.', icon: Users },
  { key: 'provider', slug: 'provider-review', label: 'Provider review', title: 'Provider review', lede: 'Traffic changes whose result at the provider was uncertain. Check, then record what happened.', icon: CircleAlert },
  { key: 'coupons', slug: 'coupons', label: 'Coupons', title: 'Coupons', lede: 'Discounts for Binance checkout and who used them.', icon: Ticket },
  { key: 'cdks', slug: 'cdks', label: 'Recharge codes', title: 'Recharge codes', lede: 'Generate, export, remove and investigate single-use codes.', icon: KeyRound },
  { key: 'settings', slug: 'settings', label: 'Settings', title: 'Settings', lede: 'Maintenance switches and Binance Pay.', icon: Settings },
  { key: 'logs', slug: 'logs', label: 'Logs', title: 'Logs', lede: 'Server errors and provider warnings from the daily archives.', icon: ScrollText },
];

// Old links used "topups" without the hyphen.
const ALIASES: Record<string, ViewKey> = { topups: 'topups' };

export function viewFromSlug(slug: string | undefined): ViewKey {
  if (!slug) return 'overview';
  return VIEWS.find((view) => view.slug === slug)?.key ?? ALIASES[slug] ?? 'overview';
}
