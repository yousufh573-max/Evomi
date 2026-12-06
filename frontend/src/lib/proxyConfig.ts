// What a customer chooses on the Proxies page, how it is remembered in this browser, and how it becomes the
// request the server builds lines from. The server validates every value again; this only keeps the form honest.
import { nameDerivedCode } from './locationCodes.ts';
import type { GatewayProxyFormat, GatewayProxyListQuery, GatewayProxyProtocol, GatewayProxyType, ProxyCredentials } from './types';

/** The gateway refuses sticky lifetimes above 24 hours. */
export const MAX_STICKY_MINUTES = 1440;
export const MAX_LINES = 100;
/** Seeds make sticky sessions repeatable: same seed, same IPs. Matches the server's rule. */
export const SEED = /^[0-9a-f]{8,32}$/;
/** ISP targeting is documented for resold residential accounts (`isp-att`); ASN is not, so its filter stays hidden. */
export const ISP_TARGETING = true;
export const ASN_TARGETING = false;

/** Where IPs come from: one country, or anywhere in the pool. Continents are no longer offered. */
export type LocationScope = 'country' | 'anywhere';
export interface ProxySettings {
  version: 9;
  scope: LocationScope;
  country: string;
  /** Gateway city codes, only with a country. Kept but not sent while a state is chosen. */
  cities: string[];
  /**
   * An optional state or region of the country; empty means the whole country. When set, lines send it instead of
   * the country (the gateway takes a country or a region, never both) together with any providers, which the
   * gateway combines with a region (`region-TX_isp-att`). Chosen cities wait, shown but switched off.
   */
  region: string;
  isps: string[];
  asns: string[];
  type: GatewayProxyType;
  /** Text as typed, so a half-typed value can be shown with its problem. */
  minutes: string;
  lines: string;
  protocol: GatewayProxyProtocol;
  format: GatewayProxyFormat;
}

export const LINE_FORMATS: { value: GatewayProxyFormat; label: string }[] = [
  { value: 'host:port:user:pass', label: 'host:port:login:password' },
  { value: 'user:pass@host:port', label: 'login:password@host:port' },
];

export const DEFAULT_SETTINGS: ProxySettings = {
  version: 9,
  scope: 'country',
  country: 'US',
  cities: [],
  region: '',
  isps: [],
  asns: [],
  type: 'rotating',
  minutes: '30',
  lines: '1',
  protocol: 'socks5',
  format: 'host:port:user:pass',
};

const str = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
const list = (value: unknown): string[] => {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return items.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean);
};

/**
 * Reads whatever was stored, including earlier pages' formats, and returns complete settings. Version 9 sends
 * providers together with a state; version 8 showed them switched off beside one, and could hold a continent, which is
 * no longer offered and becomes its remembered country without the filters hidden while it was chosen. Version 7 chose an
 * `area` (whole country, one state, or cities) before the state became an optional pick. Version 6 had a
 * separate "region" scope, which is now a state within a country; version 5 also used `targeting`, `city`,
 * `rotation`, `proxyType`, `quantity` and `lineFormat`. Unknown or broken values fall back.
 */
export function readSettings(raw: unknown): ProxySettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const value = raw as Record<string, unknown>;
  const legacy = value.version !== 6 && value.version !== 7 && value.version !== 8 && value.version !== 9;
  // Version 5 kept location filters behind a "targeting" switch; with it off only the country applied.
  const filtersOn = legacy ? value.targeting === 'filters' : true;
  const stored = filtersOn ? value.scope : 'country';
  const scope: LocationScope = stored === 'anywhere' ? 'anywhere' : 'country';
  // While a continent was chosen the country's own filters were hidden, so none of them is revived.
  const inCountry = scope === 'country' && filtersOn && stored !== 'continent';
  // Versions 8 and 9 use a stored state; version 7 used the place its `area` named; earlier ones used a region only
  // under their "region" scope. Cities wait beside a state from version 8 on; providers apply with one from version 9,
  // so ones a version 8 page showed switched off are dropped rather than sent. Older versions never chose both.
  const current = value.version === 8 || value.version === 9;
  const stateApplies = current || (value.version === 7 ? value.area === 'state' : stored === 'region');
  const citiesApply = value.version === 7 ? value.area === 'city' : true;
  const region = inCountry && stateApplies ? str(value.region, '') : '';
  const placesKept = current || !region;
  // Providers are dropped only where a version 8 page showed them switched off beside a state, or hidden behind a
  // continent; while "Anywhere" is chosen they wait, as everything else the customer picked does.
  const storedState = scope === 'country' && stateApplies && str(value.region, '') !== '';
  const ispsKept = stored !== 'continent' && (value.version === 9 || !storedState);
  const cities = inCountry && citiesApply && placesKept ? list(legacy ? value.city : value.cities).map((city) => nameDerivedCode(city)) : [];
  const type = (legacy ? value.proxyType : value.type) === 'sticky' ? 'sticky' : 'rotating';
  const format = legacy ? value.lineFormat : value.format;
  return {
    version: 9,
    scope,
    country: str(value.country, DEFAULT_SETTINGS.country),
    cities,
    region,
    isps: filtersOn && ispsKept ? list(legacy ? value.isp : value.isps) : [],
    asns: filtersOn ? list(legacy ? value.asn : value.asns) : [],
    type,
    minutes: str(legacy ? value.rotation : value.minutes, DEFAULT_SETTINGS.minutes),
    lines: str(legacy ? value.quantity : value.lines, DEFAULT_SETTINGS.lines),
    protocol: value.protocol === 'http' || value.protocol === 'https' || value.protocol === 'socks5' ? value.protocol : DEFAULT_SETTINGS.protocol,
    format: LINE_FORMATS.some((option) => option.value === format) ? (format as GatewayProxyFormat) : DEFAULT_SETTINGS.format,
  };
}

const wholeIn = (text: string, min: number, max: number) => {
  const number = Number(text);
  return text.trim() !== '' && Number.isInteger(number) && number >= min && number <= max;
};

/** The first thing stopping these settings from producing lines, in words a customer can act on. */
export function settingsProblem(settings: ProxySettings): string | null {
  if (settings.type === 'sticky' && !wholeIn(settings.minutes, 1, MAX_STICKY_MINUTES)) {
    return `Keep each IP for a whole number of minutes, from 1 to ${MAX_STICKY_MINUTES}.`;
  }
  if (settings.type === 'sticky' && !wholeIn(settings.lines, 1, MAX_LINES)) return `Ask for 1 to ${MAX_LINES} lines.`;
  if (settings.scope === 'country' && !settings.country) return 'Choose a country.';
  return null;
}

/** HTTPS only exists when the gateway has an HTTPS host; a remembered HTTPS choice falls back to HTTP. */
export function schemeFor(settings: ProxySettings, credentials?: ProxyCredentials | null): GatewayProxyProtocol {
  return settings.protocol === 'https' && !credentials?.httpsHost ? 'http' : settings.protocol;
}

export function endpointFor(settings: ProxySettings, credentials: ProxyCredentials | null | undefined, fallbackHost: string) {
  const scheme = schemeFor(settings, credentials);
  if (scheme === 'https') return { host: credentials!.httpsHost!, port: credentials?.portHttps ?? 1001 };
  return {
    host: credentials?.host || fallbackHost,
    port: scheme === 'http' ? credentials?.portHttp ?? 1000 : credentials?.portSocks5 ?? 1002,
  };
}

/** The proxy-list request for these settings. Location codes are the server's own and are sent unchanged. */
export function listRequest(settings: ProxySettings, credentials: ProxyCredentials, seed: string): GatewayProxyListQuery {
  const request: GatewayProxyListQuery = { type: settings.type, protocol: schemeFor(settings, credentials), format: settings.format };
  if (settings.type === 'sticky') {
    Object.assign(request, { quantity: Number(settings.lines), sessionTtl: Number(settings.minutes), seed });
  }
  if (settings.scope === 'country') {
    // A state already names its country, and the gateway refuses both together; cities are not combined with it.
    if (settings.region) {
      request.regions = settings.region;
    } else {
      if (settings.country) request.countries = settings.country;
      if (settings.cities.length) request.cities = settings.cities.join(',');
    }
    // Providers narrow a country or a state alike.
    if (ISP_TARGETING && settings.isps.length) request.isps = settings.isps.join(',');
    if (ASN_TARGETING && settings.asns.length && !settings.region) request.asns = settings.asns.join(',');
  }
  // "Anywhere" sends no location: the pool picks IPs worldwide.
  return request;
}

export interface LineParts {
  host: string;
  port: string;
  login: string;
  password: string;
}

/** Splits a line in either format. Logins, keys and hosts never contain ':' or '@'. */
export function splitLine(line: string, format: GatewayProxyFormat): LineParts | null {
  const parts = format === 'host:port:user:pass' ? line.split(':') : line.split(/[:@]/u);
  if (parts.length !== 4 || parts.some((part) => !part)) return null;
  const [host, port, login, password] = format === 'host:port:user:pass' ? parts : [parts[2], parts[3], parts[0], parts[1]];
  return { host, port, login, password };
}

/** The proxy key and the name-value options the server appended to it, each after an underscore. */
export function passwordOptions(password: string): { key: string; options: { name: string; value: string }[] } {
  const [key, ...rest] = password.split('_');
  return {
    key,
    options: rest.map((part) => {
      const dash = part.indexOf('-');
      return dash < 0 ? { name: part, value: '' } : { name: part.slice(0, dash), value: part.slice(dash + 1) };
    }),
  };
}

/** A command that sends one request through the first line, to check it works. */
export function testCommand(line: string, format: GatewayProxyFormat, scheme: GatewayProxyProtocol): string | null {
  const parts = splitLine(line, format);
  return parts ? `curl -x "${scheme}://${parts.login}:${parts.password}@${parts.host}:${parts.port}" https://api.ipify.org/` : null;
}

export const settingsKey = (userId: string) => `opproxy.proxy-config.${userId}`;
// Kept apart from the settings: "Get new IPs" replaces it at once.
export const seedKey = (userId: string) => `opproxy.proxy-seed.${userId}`;

export function makeSeed(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
