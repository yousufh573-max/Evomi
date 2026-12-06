import assert from "node:assert/strict";
import { test } from "node:test";
import { asnCode, buildProxyLines, isPlaceCode, parseProxyListQuery, placeCode, resolveTargeting } from "../src/customer/proxy-lines.ts";
import { residentialSettings } from "./helpers/fakes.ts";

const connection = { host: "proxy.example.com", httpsHost: null, portHttp: 1000, portHttps: 1001, portSocks5: 1002, username: "customer", password: "secret" };

test("rotating lines use one gateway; sticky lines get distinct documented session suffixes", () => {
  const rotating = buildProxyLines(connection, parseProxyListQuery({ quantity: "3", type: "rotating", countries: "us" }));
  assert.deepEqual(rotating, ["proxy.example.com:1000:customer:secret_country-US"]);
  const sticky = buildProxyLines(connection, parseProxyListQuery({ quantity: "2", type: "sticky", protocol: "socks5", sessionTtl: "60" }));
  assert.equal(sticky.length, 2);
  assert.notEqual(sticky[0], sticky[1]);
  assert.match(sticky[0], /^proxy\.example\.com:1002:customer:secret_session-[0-9a-f]{8}_lifetime-60$/u);
  const several = buildProxyLines(connection, parseProxyListQuery({ type: "rotating", quantity: "1", countries: "us,de,gb" }));
  assert.deepEqual(several, ["proxy.example.com:1000:customer:secret_country-US", "proxy.example.com:1000:customer:secret_country-DE", "proxy.example.com:1000:customer:secret_country-GB"], "a rotating line per selected value, none dropped");
});

test("a seed makes sticky sessions repeatable; a new seed or new targeting gives new sessions", () => {
  const lines = (query: Record<string, string>) => buildProxyLines(connection, parseProxyListQuery({ type: "sticky", quantity: "3", ...query }));
  const first = lines({ seed: "a1b2c3d4" });
  assert.deepEqual(lines({ seed: "a1b2c3d4" }), first, "the same seed gives the same lines after a reload");
  assert.equal(new Set(first).size, 3, "each line has its own session");
  for (const line of first) assert.match(line, /_session-[0-9a-z]{8}_lifetime-30$/u, "session ids stay within the gateway's 6 to 10 characters");
  const rotated = lines({ seed: "ffff0000" });
  assert.ok(rotated.every((line, index) => line !== first[index]), "a new seed (New IP) changes every sticky line");
  const sessions = (list: string[]) => list.map((line) => /_session-([0-9a-f]+)_/u.exec(line)?.[1]);
  assert.notDeepEqual(sessions(lines({ seed: "a1b2c3d4", countries: "us" })), sessions(first), "changing the country never reuses another line's session");
  assert.notDeepEqual(lines({}), lines({}), "without a seed, sessions stay random");
  for (const seed of ["short", "A1B2C3D4", "g1b2c3d4", "a".repeat(33)]) assert.throws(() => parseProxyListQuery({ seed }), { code: "INVALID_SEED" }, seed);
});

test("hard and locked sessions use their own documented prefixes", () => {
  const [hard] = buildProxyLines(connection, parseProxyListQuery({ type: "sticky", sessionType: "hard" }));
  assert.match(hard, /secret_hardsession-[0-9a-f]{8}_lifetime-30$/u);
  const [locked] = buildProxyLines(connection, parseProxyListQuery({ type: "sticky", sessionType: "locked" }));
  assert.match(locked, /secret_lockedsession-[0-9a-f]{8}_lifetime-30$/u);
  for (const sessionType of ["other", "constructor", ""]) assert.throws(() => parseProxyListQuery({ sessionType }), { code: "INVALID_INPUT" }, sessionType);
  assert.deepEqual(buildProxyLines(connection, parseProxyListQuery({ type: "rotating", sessionType: "locked" })), ["proxy.example.com:1000:customer:secret"], "rotating lines carry no session");
});

test("HTTPS uses its own host and port and is refused when no HTTPS host is configured", () => {
  assert.throws(() => buildProxyLines(connection, parseProxyListQuery({ protocol: "https" })), { code: "PROTOCOL_UNAVAILABLE" });
  const lines = buildProxyLines({ ...connection, httpsHost: "secure.example.com" }, parseProxyListQuery({ protocol: "https" }));
  assert.deepEqual(lines, ["secure.example.com:1001:customer:secret"]);
  const userFirst = buildProxyLines({ ...connection, httpsHost: "secure.example.com" }, parseProxyListQuery({ protocol: "https", format: "user:pass@host:port" }));
  assert.deepEqual(userFirst, ["customer:secret@secure.example.com:1001"]);
});

test("region, continent, ISP, and ASN targeting append documented parameters", () => {
  const resolved = (query: Record<string, string>) => buildProxyLines(connection, resolveTargeting(parseProxyListQuery(query), residentialSettings));
  assert.deepEqual(resolved({ regions: "Western Cape" }), ["proxy.example.com:1000:customer:secret_region-western.cape"]);
  const texas = { ...residentialSettings, regions: { data: [{ id: "texas", name: "Texas" }] } };
  assert.deepEqual(buildProxyLines(connection, resolveTargeting(parseProxyListQuery({ regions: "texas", isps: "comcast" }), texas)), ["proxy.example.com:1000:customer:secret_region-texas_isp-comcast"], "a provider narrows a state, as the gateway documents (region-TX_isp-att)");
  assert.throws(() => resolveTargeting(parseProxyListQuery({ regions: "texas", isps: "telekom" }), texas), { code: "INVALID_ISP" }, "a provider must serve the state's country");
  assert.deepEqual(resolved({ continents: "North America" }), ["proxy.example.com:1000:customer:secret_continent-north.america"]);
  assert.throws(() => buildProxyLines(connection, parseProxyListQuery({ regions: "Western Cape" })), { code: "INVALID_INPUT" }, "an unresolved name never reaches a password");
  assert.deepEqual(buildProxyLines(connection, parseProxyListQuery({ countries: "us", isps: "comcast", asns: "AS7922" })), ["proxy.example.com:1000:customer:secret_country-US_isp-comcast_asn-AS7922"], "the gateway takes ASNs with their AS prefix");
});

test("conflicting location selections are rejected before any lookup", () => {
  assert.throws(() => parseProxyListQuery({ countries: "us", regions: "western.cape" }), { code: "INVALID_REGION" });
  assert.throws(() => parseProxyListQuery({ continents: "europe", countries: "de" }), { code: "INVALID_CONTINENT" });
  assert.throws(() => parseProxyListQuery({ continents: "europe", regions: "western.cape" }), { code: "INVALID_CONTINENT" });
  assert.throws(() => parseProxyListQuery({ cities: "berlin" }), { code: "INVALID_CITY" });
  assert.throws(() => parseProxyListQuery({ countries: "us,de", cities: "berlin" }), { code: "INVALID_CITY" });
  assert.throws(() => parseProxyListQuery({ asns: "12a" }), { code: "INVALID_INPUT" });
  assert.throws(() => parseProxyListQuery({ isps: "a/b" }), { code: "INVALID_INPUT" });
  assert.throws(() => parseProxyListQuery({ isps: "split_value" }), { code: "INVALID_INPUT" }, "the parameter separator is never allowed in a value");
});

test("place codes are trimmed, lowercased, and dotted, and every code shape is accepted back", () => {
  assert.equal(placeCode("  New   York "), "new.york");
  assert.deepEqual(parseProxyListQuery({ countries: "it", cities: "L'Aquila" }).cities, ["L'Aquila"], "kept as typed until resolved");
  assert.deepEqual(parseProxyListQuery({ regions: "Sa\u0303o Paulo" }).regions, ["São Paulo"], "in composed form");
  for (const name of ["İstanbul", "Sa\u0303o Paulo", "Zürich"]) {
    assert.deepEqual(parseProxyListQuery({ countries: "us", cities: placeCode(name) }).cities, [placeCode(name)], name);
  }
  assert.equal(placeCode("Sa\u0303o Paulo"), "são.paulo", "names are compared in composed form");
  for (const name of ["Washington, D.C.", "Brussels (Capital)"]) assert.equal(isPlaceCode(placeCode(name)), false, name);
  for (const code of ["Sao.Paulo", "new york", " padded", "sa\u0303o.paulo"]) assert.equal(isPlaceCode(code), false, `${code} would change when sent back`);
  for (const code of ["north.west", ".capaccio", "i̇stanbul", "são.paulo"]) assert.equal(isPlaceCode(code), true, code);
});

test("targeting is checked against the provider's current lists", () => {
  const check = (query: Record<string, string>) => resolveTargeting(parseProxyListQuery(query), residentialSettings);
  check({ countries: "us", cities: "new york", isps: "comcast", asns: "7922" });
  check({ regions: "western.cape" });
  check({ continents: "europe" });
  const northWest = { ...residentialSettings, regions: { data: [{ id: "north.west", name: "North-West" }] } };
  for (const typed of ["north.west", "North-West", "north-west"]) {
    assert.deepEqual(resolveTargeting(parseProxyListQuery({ regions: typed }), northWest).regions, ["north.west"], `${typed} resolves to the gateway code`);
  }
  assert.deepEqual(resolveTargeting(parseProxyListQuery({ continents: "North America" }), residentialSettings).continents, ["north.america"]);
  const clash = { ...residentialSettings, regions: { data: [{ id: "a.b", name: "X" }, { id: "x", name: "A B" }] } };
  assert.deepEqual(resolveTargeting(parseProxyListQuery({ regions: "x" }), clash).regions, ["x"], "an id wins over another place's name");
  const unsafe = { ...residentialSettings, regions: { data: [{ id: "foo_bar", name: "Foo Bar" }, { id: "Sao.Paulo", name: "Sao Paulo" }, { id: "a:b", name: "A" }] } };
  for (const typed of ["Foo Bar", "foo.bar", "Sao Paulo", "a"]) {
    assert.throws(() => resolveTargeting(parseProxyListQuery({ regions: typed }), unsafe), { code: "INVALID_REGION" }, `${typed} must not reach an unsafe id`);
  }
  const twins = { ...residentialSettings, regions: { data: [{ id: "punjab.in", name: "Punjab" }, { id: "punjab.pk", name: "Punjab" }] } };
  assert.throws(() => resolveTargeting(parseProxyListQuery({ regions: "Punjab" }), twins), { code: "INVALID_REGION", message: /choose it by code/u });
  assert.deepEqual(resolveTargeting(parseProxyListQuery({ regions: "punjab.pk" }), twins).regions, ["punjab.pk"]);
  const codeTwin = { ...residentialSettings, regions: { data: [{ id: "punjab", name: "Punjab" }, { id: "punjab.pk", name: "Punjab" }] } };
  assert.throws(() => resolveTargeting(parseProxyListQuery({ regions: "Punjab" }), codeTwin), { code: "INVALID_REGION", message: /choose it by code/u }, "a shared name is refused even when it equals one code");
  assert.deepEqual(resolveTargeting(parseProxyListQuery({ regions: "punjab" }), codeTwin).regions, ["punjab"], "typing the code exactly still selects it");
  assert.deepEqual(resolveTargeting(parseProxyListQuery({ regions: "north.west,North-West" }), northWest).regions, ["north.west"], "one entry per place");
  check({ isps: "telekom" });
  resolveTargeting(parseProxyListQuery({ asns: "7922" }), { ...residentialSettings, asn: ["AS7922"] });
  for (const listed of ["AS7922", "7922", "as7922"]) {
    assert.deepEqual(resolveTargeting(parseProxyListQuery({ asns: "as7922" }), { ...residentialSettings, asn: [listed] }).asns, ["AS7922"], `provider lists ${listed}`);
  }
  const cases: Array<[Record<string, string>, string]> = [
    [{ countries: "fr" }, "INVALID_COUNTRY"],
    [{ countries: "us", cities: "berlin" }, "INVALID_CITY"],
    [{ regions: "gauteng" }, "INVALID_REGION"],
    [{ isps: "constructor" }, "INVALID_ISP"],
    [{ countries: "us,de", isps: "comcast" }, "INVALID_ISP"],
    [{ continents: "atlantis" }, "INVALID_CONTINENT"],
    [{ continents: "asia" }, "INVALID_CONTINENT"],
    [{ asns: "1" }, "INVALID_ASN"],
  ];
  for (const [query, code] of cases) assert.throws(() => check(query), { code }, JSON.stringify(query));
});

test("a list's lookup is built once while the settings stay cached", () => {
  let nameReads = 0;
  const regions = { data: [{ id: "western.cape", get name() { nameReads += 1; return "Western Cape"; } }] };
  const cached = { ...residentialSettings, regions };
  resolveTargeting(parseProxyListQuery({ regions: "Western Cape" }), cached);
  const afterFirst = nameReads;
  resolveTargeting(parseProxyListQuery({ regions: "western.cape" }), cached);
  resolveTargeting(parseProxyListQuery({ regions: "Western Cape" }), cached);
  assert.ok(afterFirst > 0);
  assert.equal(nameReads, afterFirst, "later requests reuse the lookup");
});

test("the ASN list is read only when an ASN was selected, and once while cached", () => {
  let reads = 0;
  const asn = new Proxy(["AS7922"], { get(target, key, receiver) { if (key === "map") reads += 1; return Reflect.get(target, key, receiver); } });
  const counted = { ...residentialSettings, asn };
  resolveTargeting(parseProxyListQuery({ countries: "us" }), counted);
  assert.equal(reads, 0);
  resolveTargeting(parseProxyListQuery({ asns: "7922" }), counted);
  resolveTargeting(parseProxyListQuery({ asns: "7922" }), counted);
  assert.equal(reads, 1);
});

test("one ASN has one code however it is written", () => {
  for (const written of ["AS7922", "7922", "as07922", "007922"]) assert.equal(asnCode(written), "AS7922", written);
  assert.deepEqual(resolveTargeting(parseProxyListQuery({ asns: "07922" }), { ...residentialSettings, asn: ["AS07922"] }).asns, ["AS7922"]);
});

test("place lists are only read when that kind of place was selected", () => {
  let reads = 0;
  const counted = { ...residentialSettings, get regions() { reads += 1; return residentialSettings.regions; }, get cities() { reads += 1; return residentialSettings.cities; } };
  resolveTargeting(parseProxyListQuery({ isps: "comcast" }), counted);
  assert.equal(reads, 0);
});

test("both output formats place credentials and port correctly", () => {
  const hostFirst = buildProxyLines(connection, parseProxyListQuery({}));
  assert.deepEqual(hostFirst, ["proxy.example.com:1000:customer:secret"]);
  const userFirst = buildProxyLines(connection, parseProxyListQuery({ format: "user:pass@host:port", protocol: "socks5" }));
  assert.deepEqual(userFirst, ["customer:secret@proxy.example.com:1002"]);
});

test("quantity and session lifetime limits are enforced at both ends", () => {
  for (const quantity of ["1", "100"]) parseProxyListQuery({ quantity });
  for (const quantity of ["0", "101", "1.5", "x"]) assert.throws(() => parseProxyListQuery({ quantity }), { code: "INVALID_INPUT" });
  for (const sessionTtl of ["1", "1440"]) parseProxyListQuery({ sessionTtl });
  for (const sessionTtl of ["0", "1441"]) assert.throws(() => parseProxyListQuery({ sessionTtl }), { code: "INVALID_INPUT" });
  for (const field of ["protocol", "type", "format"]) assert.throws(() => parseProxyListQuery({ [field]: "other" }), { code: "INVALID_INPUT" });
});

test("filters are normalized, bounded, and distributed round-robin", () => {
  const withBuffalo = { ...residentialSettings, cities: { data: [...residentialSettings.cities.data, { id: "buffalo", name: "Buffalo", country_code: "US" }] } };
  const options = resolveTargeting(parseProxyListQuery({ type: "sticky", quantity: "4", countries: "us", cities: "New York, Buffalo" }), withBuffalo);
  assert.deepEqual(options.countries, ["US"]);
  assert.deepEqual(options.cities, ["new.york", "buffalo"]);
  const lines = buildProxyLines(connection, options);
  assert.deepEqual(lines.map((line) => /_city-([\w.]+)_/u.exec(line)?.[1]), ["new.york", "buffalo", "new.york", "buffalo"]);
  const countries = buildProxyLines(connection, parseProxyListQuery({ type: "sticky", quantity: "3", countries: "us, de" }));
  assert.deepEqual(countries.map((line) => /_country-(\w\w)/u.exec(line)?.[1]), ["US", "DE", "US"]);
  const field = (lines: string[], name: string) => lines.map((line) => new RegExp(`_${name}-([^_]+)`, "u").exec(line)?.[1]);
  const sticky = (query: Record<string, string>) => buildProxyLines(connection, parseProxyListQuery({ type: "sticky", quantity: "2", ...query }));
  const targeted = sticky({ isps: "comcast,telekom", asns: "7922,3320" });
  assert.deepEqual(field(targeted, "isp"), ["comcast", "telekom"]);
  assert.deepEqual(field(targeted, "asn"), ["AS7922", "AS3320"]);
  assert.deepEqual(field(sticky({ regions: "western.cape,gauteng" }), "region"), ["western.cape", "gauteng"]);
  assert.deepEqual(field(sticky({ continents: "europe,north.america" }), "continent"), ["europe", "north.america"]);

  assert.throws(() => parseProxyListQuery({ countries: Array.from({ length: 21 }, () => "us").join(",") }), { code: "INVALID_INPUT" });
  parseProxyListQuery({ countries: Array.from({ length: 20 }, () => "us").join(",") });
  assert.throws(() => parseProxyListQuery({ cities: "a".repeat(257) }), { code: "INVALID_INPUT" });
  assert.throws(() => parseProxyListQuery({ countries: ["us"] }), { code: "INVALID_INPUT" });
});

test("sticky sessions are unique across a full batch", () => {
  const lines = buildProxyLines(connection, parseProxyListQuery({ type: "sticky", quantity: "100" }));
  assert.equal(new Set(lines.map((line) => /_session-([0-9a-f]{8})/u.exec(line)?.[1])).size, 100);
});
