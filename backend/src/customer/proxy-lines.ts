import { createHash, randomBytes } from "node:crypto";
import { badRequest, HttpError } from "../http/errors.ts";
import type { ProxyProductSettings } from "../provider/evomi-types.ts";
import { countriesByRegion } from "../provider/region-countries.ts";

type Connection = { host: string; httpsHost: string | null; portHttp: number; portHttps: number; portSocks5: number; username: string; password: string };
type Options = {
  quantity: number; protocol: "http" | "https" | "socks5"; type: "rotating" | "sticky"; sessionType: "session" | "hardsession" | "lockedsession";
  sessionTtl: number; format: "host:port:user:pass" | "user:pass@host:port";
  /** Makes sticky sessions repeatable: the same seed and targeting give the same lines; a new seed gives new IPs. */
  seed: string | null;
  countries: string[]; regions: string[]; cities: string[]; continents: string[]; isps: string[]; asns: string[];
};

// Sticky lifetimes above 1440 minutes are refused by the gateway with 412.
export const MAX_SESSION_MINUTES = 1440;
const SESSION_TYPES = { standard: "session", hard: "hardsession", locked: "lockedsession" } as const;

function csv(value: unknown, pattern: RegExp, label: string): string[] {
  if (value === undefined || value === "") return [];
  if (typeof value !== "string" || value.length > 256) throw badRequest(`Invalid ${label} filter.`);
  const entries = value.split(",").map((item) => item.trim()).filter(Boolean);
  if (entries.length > 20 || entries.some((item) => !pattern.test(item))) throw badRequest(`Invalid ${label} filter.`);
  return entries;
}

// One pattern for every place filter, so each code the list endpoints emit is accepted back.
// Marks (\p{M}) cover names like "İstanbul", whose lowercase keeps a combining dot.
const PLACE = /^[\p{L}\p{M}\p{N}. '-]{1,80}$/u;

// The one ASN form used everywhere: the gateway's, with its prefix (asn-AS3320). Input may omit the prefix.
// Leading zeros are dropped, so one ASN has one code however the provider wrote it.
export function asnCode(value: string) {
  const digits = value.trim().replace(/^AS/iu, "");
  return /^\d{1,10}$/u.test(digits) ? `AS${Number(digits)}` : `AS${digits}`;
}

// "_" separates gateway parameters, so it can never appear inside a value.
export const ISP_KEY = /^[\p{L}\p{N}.-]{1,80}$/u;

// Normalizes typed place input (lowercase, dots for spaces) so it can be compared with codes and names. It is not
// how gateway codes are made: those are the provider's ids (see placeLookup), which can differ from a derived name.
export const placeCode = (name: string) => name.normalize("NFC").trim().toLowerCase().replace(/\s+/gu, ".");

// Codes the list endpoints may offer: only ones a proxy-list request accepts back unchanged, so the pattern
// must hold and normalizing must be a no-op (no capitals, spaces, padding, or decomposed accents).
export const isPlaceCode = (code: string) => PLACE.test(code) && placeCode(code) === code;

export function parseProxyListQuery(query: Record<string, unknown>): Options {
  const quantity = Number(query.quantity ?? 1);
  const sessionTtl = Number(query.sessionTtl ?? 30);
  const protocol = query.protocol ?? "http";
  const type = query.type ?? "rotating";
  const sessionType = query.sessionType ?? "standard";
  const format = query.format ?? "host:port:user:pass";
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw badRequest("Quantity must be 1 to 100.");
  if (!Number.isInteger(sessionTtl) || sessionTtl < 1 || sessionTtl > MAX_SESSION_MINUTES) throw badRequest(`Session lifetime must be 1 to ${MAX_SESSION_MINUTES} minutes.`);
  if (protocol !== "http" && protocol !== "https" && protocol !== "socks5") throw badRequest("Invalid proxy protocol.");
  if (type !== "rotating" && type !== "sticky") throw badRequest("Invalid proxy type.");
  if (typeof sessionType !== "string" || !Object.hasOwn(SESSION_TYPES, sessionType)) throw badRequest("Invalid session type.");
  if (format !== "host:port:user:pass" && format !== "user:pass@host:port") throw badRequest("Invalid proxy format.");
  const seed = query.seed ?? null;
  if (seed !== null && (typeof seed !== "string" || !/^[0-9a-f]{8,32}$/u.test(seed))) throw badRequest("Invalid session seed.", "INVALID_SEED");
  const options: Options = {
    quantity, sessionTtl, protocol, type, format, seed,
    sessionType: SESSION_TYPES[sessionType as keyof typeof SESSION_TYPES],
    countries: csv(query.countries, /^[a-z]{2}$/iu, "country").map((item) => item.toUpperCase()),
    // Places stay as typed until resolveTargeting: an exact code and a name are told apart there.
    regions: csv(query.regions, PLACE, "region").map((item) => item.normalize("NFC")),
    cities: csv(query.cities, PLACE, "city").map((item) => item.normalize("NFC")),
    continents: csv(query.continents, PLACE, "continent").map((item) => item.normalize("NFC")),
    isps: csv(query.isps, ISP_KEY, "ISP"),
    asns: csv(query.asns, /^(?:AS)?\d{1,10}$/iu, "ASN").map(asnCode),
  };
  // The gateway takes a country or a region, never both; a continent is the broadest choice and stands alone.
  if (options.countries.length && options.regions.length) throw badRequest("Choose a country or a region, not both.", "INVALID_REGION");
  if (options.continents.length && (options.countries.length || options.regions.length || options.cities.length)) {
    throw badRequest("A continent cannot be combined with a country, region, or city.", "INVALID_CONTINENT");
  }
  if (options.cities.length && options.countries.length !== 1) throw badRequest("Select one country when filtering cities.", "INVALID_CITY");
  return options;
}

// How typed values map to gateway codes. A place's provider id is its code (e.g. "north.west" for "North-West");
// only ids a proxy line can carry are selectable. A value typed exactly as a code selects that place; anything else
// is read as a name, and a name several places share is AMBIGUOUS rather than one of them.
const AMBIGUOUS = Symbol("ambiguous place name");
type PlaceLookup = { ids: Set<string>; names: Map<string, string | typeof AMBIGUOUS> };
type Place = { id: string; name: string };

// Settings are cached for 15 minutes, so each list's lookup is built once per cached list, not per request.
const lookupCache = new WeakMap<object, Map<string, PlaceLookup>>();
const asnCache = new WeakMap<string[], Set<string>>();


function placeLookup(source: object, key: string, places: () => Place[]): PlaceLookup {
  let bySource = lookupCache.get(source);
  if (!bySource) lookupCache.set(source, bySource = new Map());
  const cached = bySource.get(key);
  if (cached) return cached;
  const usable = places().filter((place) => isPlaceCode(place.id));
  const names = new Map<string, string | typeof AMBIGUOUS>();
  for (const place of usable) {
    const name = placeCode(place.name);
    const seen = names.get(name);
    names.set(name, seen === undefined || seen === place.id ? place.id : AMBIGUOUS);
  }
  const lookup = { ids: new Set(usable.map((place) => place.id)), names };
  bySource.set(key, lookup);
  return lookup;
}

// Resolves typed values to gateway codes, once each; nothing is looked up when nothing was selected.
function resolvePlaces(values: string[], lookup: () => PlaceLookup, label: string, code: string) {
  if (!values.length) return [];
  const { ids, names } = lookup();
  const resolved = values.map((value) => {
    if (ids.has(value)) return value;
    const typed = placeCode(value);
    const named = names.get(typed);
    if (named === AMBIGUOUS) throw badRequest(`More than one ${label} is called "${value}"; choose it by code.`, code);
    if (named !== undefined) return named;
    if (ids.has(typed)) return typed;
    throw badRequest(`Unsupported ${label} selection.`, code);
  });
  return [...new Set(resolved)];
}

// Checks every selection against the provider's current residential targeting lists and returns the options with
// each place replaced by its gateway code.
export function resolveTargeting(options: Options, settings: ProxyProductSettings): Options {
  const countries = new Set(Object.keys(settings.countries).map((code) => code.toUpperCase()));
  if (options.countries.some((code) => !countries.has(code))) throw badRequest("Unsupported country selection.", "INVALID_COUNTRY");
  const country = options.countries[0] ?? "";
  const cities = resolvePlaces(options.cities, () => placeLookup(settings.cities.data, country, () => settings.cities.data.filter((city) => city.country_code.toUpperCase() === country)), "city", "INVALID_CITY");
  const continents = resolvePlaces(options.continents, () => placeLookup(settings.continents, "", () => Object.entries(settings.continents).map(([id, continent]) => ({ id, name: continent.name }))), "continent", "INVALID_CONTINENT");
  const regions = resolvePlaces(options.regions, () => placeLookup(settings.regions.data, "", () => settings.regions.data), "region", "INVALID_REGION");
  if (options.isps.some((isp) => !Object.hasOwn(settings.isp, isp))) throw badRequest("Unsupported ISP selection.", "INVALID_ISP");
  // Lists are cycled together, so every ISP must serve every selected country, and a country of every selected state
  // (a state whose country is unknown is not checked).
  const serves = (isp: string, code: string) => settings.isp[isp].countries.some((item) => item.toUpperCase() === code.toUpperCase());
  const regionCountryLists = !options.isps.length ? [] : regions.map((code) => countriesByRegion(settings.regions.data).get(code) ?? []).filter((codes) => codes.length > 0);
  if (options.isps.some((isp) => options.countries.some((code) => !serves(isp, code)) || regionCountryLists.some((codes) => !codes.some((code) => serves(isp, code))))) {
    throw badRequest("An ISP is not available in every selected place.", "INVALID_ISP");
  }
  if (options.asns.length) {
    let asns = asnCache.get(settings.asn);
    if (!asns) asnCache.set(settings.asn, asns = new Set(settings.asn.map(asnCode)));
    if (options.asns.some((asn) => !asns.has(asn))) throw badRequest("Unsupported ASN selection.", "INVALID_ASN");
  }
  return { ...options, cities, continents, regions };
}

const pick = (values: string[], index: number) => values[index % values.length];

// A seeded session id depends on the line's targeting too, so changing a country never reuses another line's IP.
const sessionId = (seed: string | null, index: number, line: string) => seed === null
  ? randomBytes(4).toString("hex")
  : createHash("sha256").update(`${seed}:${index}:${line}`).digest("hex").slice(0, 8);

export function buildProxyLines(connection: Connection, options: Options) {
  // Places must already be gateway codes (resolveTargeting); a raw typed value never reaches a password.
  if ([...options.regions, ...options.cities, ...options.continents].some((value) => !isPlaceCode(value))) throw badRequest("Resolve places before building lines.", "INVALID_INPUT");
  if (options.protocol === "https" && !connection.httpsHost) throw new HttpError(501, "PROTOCOL_UNAVAILABLE", "HTTPS proxies are not available.");
  // Rotating lines need no session, so one line per selected value is enough; dropping all but the first would
  // silently ignore the rest of a multi-value selection.
  const lists = [options.countries, options.regions, options.cities, options.continents, options.isps, options.asns];
  const count = options.type === "rotating" ? Math.max(1, ...lists.map((list) => list.length)) : options.quantity;
  const host = options.protocol === "https" ? connection.httpsHost! : connection.host;
  const port = { http: connection.portHttp, https: connection.portHttps, socks5: connection.portSocks5 }[options.protocol];
  return Array.from({ length: count }, (_, index) => {
    let password = connection.password;
    if (options.continents.length) password += `_continent-${pick(options.continents, index)}`;
    if (options.countries.length) password += `_country-${pick(options.countries, index)}`;
    if (options.regions.length) password += `_region-${pick(options.regions, index)}`;
    if (options.cities.length) password += `_city-${pick(options.cities, index)}`;
    if (options.isps.length) password += `_isp-${pick(options.isps, index)}`;
    if (options.asns.length) password += `_asn-${pick(options.asns, index)}`;
    if (options.type === "sticky") {
      password += `_${options.sessionType}-${sessionId(options.seed, index, password)}_lifetime-${options.sessionTtl}`;
    }
    return options.format === "host:port:user:pass"
      ? `${host}:${port}:${connection.username}:${password}`
      : `${connection.username}:${password}@${host}:${port}`;
  });
}
