// Location lists for the Proxies page. Each list is fetched once and shared for 15 minutes; cities, states and ISPs
// are per country, and an answer for a country the customer has already left must be ignored.
import { resolveStoredCode } from './locationCodes.ts';
import type { ProxyCountry, ProxyLocationOption } from './types';

export type LocationList = 'city' | 'region' | 'isp' | 'asn';

const KEEP_MS = 15 * 60 * 1000;

/** True for lists that depend on the chosen country. */
export const perCountry = (list: LocationList) => list === 'city' || list === 'region' || list === 'isp';

/** Whether an answer fetched for `requestedFor` still applies while `nowChosen` is selected. */
export const stillApplies = (list: LocationList, requestedFor: string, nowChosen: string) => !perCountry(list) || requestedFor === nowChosen;

type Loader = (list: LocationList, country: string) => Promise<ProxyLocationOption[]>;

/** A cache with one request in flight per list, so menus opening together share a single call. */
export function locationCache(load: Loader, now: () => number = Date.now) {
  const kept = new Map<string, { until: number; options: ProxyLocationOption[] }>();
  const inFlight = new Map<string, Promise<ProxyLocationOption[]>>();
  return (list: LocationList, country: string): Promise<ProxyLocationOption[]> => {
    const key = `${list}:${perCountry(list) ? country : ''}`;
    const hit = kept.get(key);
    if (hit && now() < hit.until) return Promise.resolve(hit.options);
    const pending = inFlight.get(key);
    if (pending) return pending;
    const request = load(list, country)
      .then((options) => {
        kept.set(key, { until: now() + KEEP_MS, options });
        return options;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, request);
    return request;
  };
}

/** "Germany (12,400 IPs)", or just the name when the server reports no count. */
export function placeLabel(option: ProxyLocationOption | ProxyCountry): string {
  const name = 'label' in option && option.label ? option.label : option.name;
  return option.count > 0 ? `${name} (${option.count.toLocaleString()} IPs)` : name;
}

/** Keeps the remembered choices that still exist, in their current code. */
export function keepListed(values: string[], options: ProxyLocationOption[]): string[] {
  return values.map((value) => resolveStoredCode(value, options)).filter(Boolean);
}
