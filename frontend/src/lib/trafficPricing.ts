// What a customer can buy in one checkout, and its list price. The server prices and limits every order itself
// (backend/src/billing/pricing.ts and COUPON_MIN_GB/COUPON_MAX_GB); backend/test/pricing.test.ts keeps them in step.
export const MIN_TRAFFIC_GB = 1;
export const MAX_TRAFFIC_GB = 100;

// A flat $1.00 per GB at every order size.
const RATE = 1;

const gbFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const rateFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function clampTraffic(value: number) {
  const finiteValue = Number.isFinite(value) ? value : MIN_TRAFFIC_GB;
  return Math.min(MAX_TRAFFIC_GB, Math.max(MIN_TRAFFIC_GB, Math.round(finiteValue)));
}

export function getTrafficRate(trafficGb: number) {
  clampTraffic(trafficGb);
  return RATE;
}

export function getTrafficPricing(trafficGb: number) {
  const amount = clampTraffic(trafficGb);
  const rate = getTrafficRate(amount);
  return { rate, total: rate * amount };
}

export function formatTrafficAmount(trafficGb: number) {
  return `${gbFormatter.format(clampTraffic(trafficGb))} GB`;
}

export function formatTrafficCurrency(value: number) {
  return currencyFormatter.format(value);
}

export function formatTrafficRate(value: number) {
  return rateFormatter.format(value);
}
