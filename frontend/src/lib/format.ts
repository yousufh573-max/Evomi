const trafficNumberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
});

export function formatTrafficGb(value: number) {
  const amount = Number(value);
  return `${trafficNumberFormatter.format(Number.isFinite(amount) ? amount : 0)} GB`;
}

/** "1 payment", "3 payments": a count with its noun, singular for exactly one. */
export function countOf(count: number, one: string, many = `${one}s`) {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}
