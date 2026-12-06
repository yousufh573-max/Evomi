// Live facts about the proxy network for public pages, read from the application API on the server. Anything the
// API does not report is simply left out: public pages never show invented or zero figures.
import type { ProxyCountry } from '@/lib/types';

const API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api').replace(/\/+$/u, '');

export interface NetworkFacts {
  countries: number;
  /** Countries with the most IPs, when the network reports counts. */
  top: ProxyCountry[];
}

export async function networkFacts(): Promise<NetworkFacts | null> {
  try {
    const response = await fetch(`${API}/proxy/countries?poolType=residential`, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(2_500) });
    if (!response.ok) return null;
    const { countries } = (await response.json()) as { countries?: ProxyCountry[] };
    if (!Array.isArray(countries) || countries.length === 0) return null;
    const top = countries.filter((country) => country.count > 0).sort((a, b) => b.count - a.count).slice(0, 8);
    return { countries: countries.length, top };
  } catch {
    return null;
  }
}
