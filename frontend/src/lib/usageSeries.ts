// Turns the usage points the server returns into a full time window for the chart: every hour of the last day, or
// every day of the last week or month, with empty buckets as zero. No point the server sent is ever dropped. The provider's labels are dates such as
// "2026-10-19 14:00" or "2026-10-19"; if any label cannot be read, the points are shown as they came.
import type { GatewayUsagePoint, GatewayUsageRange } from './types.ts';

export interface UsageBar {
  /** Start of the bucket, or null when the label could not be read as a date. */
  at: Date | null;
  label: string;
  usedGB: number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SPAN: Record<GatewayUsageRange, { step: number; count: number }> = {
  '24h': { step: HOUR, count: 24 },
  '7d': { step: DAY, count: 7 },
  '30d': { step: DAY, count: 30 },
};

/** Reads "YYYY-MM-DD", "YYYY-MM-DD HH:MM[:SS]" or ISO 8601 as UTC; null otherwise. */
export function readStamp(label: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?Z?)?$/u.exec(label.trim());
  if (!match) return null;
  const [, y, mo, d, h = '0', mi = '0', s = '0'] = match;
  const at = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)));
  return Number.isNaN(at.getTime()) ? null : at;
}

const HOUR_LABEL = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const DAY_LABEL = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function usageBars(points: GatewayUsagePoint[], range: GatewayUsageRange, now: Date): UsageBar[] {
  const stamps = points.map((point) => readStamp(point.label));
  if (stamps.some((stamp) => stamp === null)) return points.map((point) => ({ at: null, label: point.label, usedGB: point.usedGB }));
  const { step, count } = SPAN[range];
  const buckets = stamps.map((stamp) => Math.floor(stamp!.getTime() / step) * step);
  // The window ends now (or at the newest point, if the server's clock is ahead) and always reaches back to the
  // oldest point the server sent: every point it counted in the total gets a bar.
  const last = Math.max(Math.floor(now.getTime() / step) * step, ...buckets);
  const first = Math.min(last - (count - 1) * step, ...buckets);
  const totals = new Map<number, number>();
  points.forEach((point, index) => totals.set(buckets[index], (totals.get(buckets[index]) ?? 0) + point.usedGB));
  const format = step === HOUR ? HOUR_LABEL : DAY_LABEL;
  return Array.from({ length: Math.round((last - first) / step) + 1 }, (_, index) => {
    const at = new Date(first + index * step);
    return { at, label: format.format(at), usedGB: totals.get(at.getTime()) ?? 0 };
  });
}
