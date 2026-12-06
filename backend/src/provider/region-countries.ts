// Which country each provider region lies in. The provider's region list carries only an id and a name, so names
// are matched against GeoNames' first-level subdivisions, plus a few hand-checked names GeoNames spells differently.
// Matching only labels regions the provider lists; it never adds one. A region whose name several countries use
// (e.g. Punjab in India and Pakistan) keeps every country, because the gateway code is the same for all of them.
import { SUBDIVISIONS } from "./subdivisions.ts";

// Lowercase ASCII words joined by dots, the same shape as the provider's region ids.
const key = (text: string) => text.normalize("NFKD").replace(/[̀-ͯ]/gu, "").toLowerCase().replace(/[^a-z0-9]+/gu, ".").replace(/^\.+|\.+$/gu, "");

// Administrative words either source may add ("Departamento de Montevideo", "Leningrad Oblast").
const PREFIX = /^(?:departamento|provincia|province|estado|state|region|emirate|land|cidade|city|republic|canton|county|municipality|governorate|federation|principality|union\.territory|national\.capital\.territory|free\.and\.hanseatic\.city|free\.hanseatic\.city|autonomous\.republic|special\.region)(?:\.(?:de|del|do|da|of|the))?\./u;
const SUFFIX = /\.(?:province|povince|region|state|governorate|oblast|division|county|voivodeship|prefecture|district|department|municipality|city|territory|canton|republic|krai|kray|okrug|parish|emirate|wilaya|rayon|dzongkhag|metropolitan\.city|special\.city|capital\.city|autonomous\.community|autonomous\.region|community|area|island|islands)$/u;

function trimmed(text: string): string[] {
  const keys: string[] = [];
  let current = key(text);
  for (let previous = ""; current && current !== previous;) {
    previous = current;
    current = current.replace(PREFIX, "").replace(SUFFIX, "");
    if (current && current !== previous) keys.push(current);
  }
  return keys;
}

// Provider names GeoNames lists under another spelling, checked by hand against the live list (2026-10-20).
const KNOWN: Record<string, string> = {
  "absheron.rayon": "AZ", "agua.grande": "ST", "azad.jammu.and.kashmir": "PK", "baku.city": "AZ", "belgrade": "RS",
  "bethlehem.governorate": "PS", "bor": "RS", "bourgogne": "FR", "branicevo": "RS", "butel": "MK", "caicos.islands": "TC",
  "central.singapore": "SG", "changhua": "TW", "chiayi": "TW", "chiyayi.county": "TW", "dimashq": "SY", "english.river": "SC",
  "federation.of.bosnia.and.herzegovina": "BA", "gazi.baba": "MK", "haiphong": "VN", "hebron": "PS", "ho.chi.minh": "VN",
  "hsinchu.city": "TW", "hsinchu.county": "TW", "hualien.county": "TW", "jablanica": "RS", "jenin.governorate": "PS",
  "can.tho": "VN", "da.nang": "VN", "hhohho": "SZ", "bratislava": "SK", "kaohsiung": "TW", "kowloon": "HK", "lima": "PE",
  "nairobi": "KE", "trencin": "SK", "yaren": "NR", "keelung.city": "TW", "kemerovo.oblast": "RU", "kharkivska.oblast": "UA", "kinmen.county": "TW",
  "kolubara": "RS", "latium": "IT", "leningrad.oblast": "RU", "long.an.povince": "VN", "lvivska.oblast": "UA",
  "maribor": "SI", "masovian": "PL", "metro.manila": "PH", "miaoli": "TW", "morava": "RS", "nablus.governorate": "PS",
  "nakhchivan.autonomous.republic": "AZ", "nantou": "TW", "new.taipei.city": "TW", "nossa.senhora.do.carmo": "MO",
  "nouakchott.sud": "MR", "pingtung": "TW", "pirot": "RS", "pomoravlje": "RS", "provincia.constitucional.del.callao": "PE",
  "quds.governorate": "PS", "rangoon": "MM", "rasina": "RS", "republika.srpska": "BA", "rivnenska.oblast": "UA",
  "saint.elizabeth": "JM", "saint.martin": "MF", "sebastopol.city": "UA", "sint.maarten": "SX", "southern.savonia": "FI",
  "stann.creek.district": "BZ", "taichung.city": "TW", "tainan": "TW", "taitung": "TW", "taoyuan": "TW", "toplica": "RS",
  "tortola": "VG", "transbaikal.territory": "RU", "tulkarm.governorate": "PS", "ulaanbaatar.hot": "MN",
  "volynska.oblast": "UA", "yilan.county": "TW", "yunlin": "TW", "zaporizhzhya.oblast": "UA", "zlatibor": "RS",
};

type Index = { exact: Map<string, Set<string>>; loose: Map<string, Set<string>> };
let index: Index | null = null;

function add(map: Map<string, Set<string>>, name: string, country: string) {
  let countries = map.get(name);
  if (!countries) map.set(name, countries = new Set());
  countries.add(country);
}

function buildIndex(): Index {
  const built: Index = { exact: new Map(), loose: new Map() };
  for (const line of SUBDIVISIONS.split("\n")) {
    const [country, ...names] = line.split("\t");
    if (!country || !names.length) continue;
    for (const name of names) {
      add(built.exact, key(name), country);
      for (const loose of [key(name), ...trimmed(name)]) add(built.loose, loose, country);
    }
  }
  return built;
}

// The closest match wins: a hand-checked name, then the name or id exactly, then with administrative words removed.
export function regionCountries(region: { id: string; name: string }): string[] {
  index ??= buildIndex();
  const id = region.id.replace(/^\.+|\.+$/gu, "");
  const known = KNOWN[id] ?? KNOWN[key(region.name)];
  if (known) return [known];
  const tiers: [Map<string, Set<string>>, string[]][] = [
    [index.exact, [key(region.name), id]],
    [index.loose, [...trimmed(region.name), ...trimmed(id)]],
  ];
  for (const [map, names] of tiers) {
    const found = new Set(names.flatMap((name) => [...(map.get(name) ?? [])]));
    if (found.size) return [...found].sort();
  }
  return [];
}

// Settings are cached for 15 minutes, so each region list is tagged once per cached list, not per request.
const tagged = new WeakMap<object, Map<string, string[]>>();

/** Every listed region's countries by gateway code, shared by the region list and proxy-line checks. */
export function countriesByRegion(regions: Array<{ id: string; name: string }>) {
  let byId = tagged.get(regions);
  if (!byId) tagged.set(regions, byId = new Map(regions.map((region) => [region.id, regionCountries(region)])));
  return byId;
}
