import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_SETTINGS, MAX_STICKY_MINUTES, listRequest, makeSeed, passwordOptions, readSettings, SEED, settingsProblem, splitLine, testCommand,
} from "./proxyConfig.ts";

const credentials = { host: "gw.test", httpsHost: null, portHttp: 1000, portSocks5: 1002, username: "op_user", password: "k" };

test("settings saved by the previous page still load", () => {
  const old = { configVersion: 5, targeting: "filters", scope: "country", country: "DE", city: "Berlin, Los Angeles", rotation: "45", proxyType: "sticky", quantity: "7", lineFormat: "user:pass@host:port", protocol: "socks5", state: "x" };
  const settings = readSettings(old);
  assert.deepEqual(
    { scope: settings.scope, country: settings.country, cities: settings.cities, type: settings.type, minutes: settings.minutes, lines: settings.lines, format: settings.format, protocol: settings.protocol },
    { scope: "country", country: "DE", cities: ["berlin", "los.angeles"], type: "sticky", minutes: "45", lines: "7", format: "user:pass@host:port", protocol: "socks5" },
  );
  assert.equal("state" in settings, false);
});

test("version 5 'default targeting' keeps only the country", () => {
  const settings = readSettings({ targeting: "default", scope: "region", region: "california", country: "US", city: "dhaka" });
  assert.equal(settings.scope, "country");
  assert.deepEqual(settings.cities, []);
  assert.equal(settings.region, "");
});

test("the old separate region choice becomes a state within the country", () => {
  const settings = readSettings({ version: 6, scope: "region", region: "texas", country: "US", cities: ["austin"] });
  assert.deepEqual({ scope: settings.scope, region: settings.region, cities: settings.cities }, { scope: "country", region: "texas", cities: [] });
  const cities = readSettings({ version: 6, scope: "country", country: "US", cities: ["austin"], region: "" });
  assert.deepEqual({ region: cities.region, cities: cities.cities }, { region: "", cities: ["austin"] });
  assert.equal(readSettings({ version: 8, scope: "anywhere", region: "texas" }).region, "", "only a country has a state");
});

test("version 7 keeps only the place its area used, and a state wins over cities", () => {
  const state = readSettings({ version: 7, scope: "country", country: "US", area: "state", region: "texas", cities: ["austin"] });
  assert.deepEqual({ region: state.region, cities: state.cities }, { region: "texas", cities: [] });
  const whole = readSettings({ version: 7, scope: "country", country: "US", area: "whole", region: "texas", cities: ["austin"] });
  assert.deepEqual({ region: whole.region, cities: whole.cities }, { region: "", cities: [] });
  const city = readSettings({ version: 7, scope: "country", country: "US", area: "city", region: "texas", cities: ["austin"] });
  assert.deepEqual({ region: city.region, cities: city.cities }, { region: "", cities: ["austin"] });
  const legacyBoth = readSettings({ version: 6, scope: "region", country: "US", region: "texas", cities: ["austin"], isps: ["comcast"] });
  assert.deepEqual({ region: legacyBoth.region, cities: legacyBoth.cities, isps: legacyBoth.isps }, { region: "texas", cities: [], isps: [] }, "old filters beside a state are never revived");
  const parked = readSettings({ version: 9, scope: "country", country: "US", region: "texas", cities: ["austin"], isps: ["comcast"] });
  assert.deepEqual({ region: parked.region, cities: parked.cities, isps: parked.isps }, { region: "texas", cities: ["austin"], isps: ["comcast"] }, "a customer's own choices wait beside a state");
  assert.deepEqual(listRequest(parked, credentials, "abcd1234"), { type: "rotating", protocol: "socks5", format: "host:port:user:pass", regions: "texas", isps: "comcast" }, "providers apply with a state; cities wait");
  const switchedOff = readSettings({ version: 8, scope: "country", country: "US", region: "texas", cities: ["austin"], isps: ["comcast"] });
  assert.deepEqual({ cities: switchedOff.cities, isps: switchedOff.isps }, { cities: ["austin"], isps: [] }, "providers a version 8 page showed switched off beside a state are not sent now");
  assert.deepEqual(readSettings({ version: 8, scope: "country", country: "US", isps: ["comcast"] }).isps, ["comcast"], "providers in use without a state stay");
  assert.deepEqual(readSettings({ version: 9, scope: "anywhere", country: "US", isps: ["comcast"] }).isps, ["comcast"], "providers wait while Anywhere is chosen");
  assert.deepEqual(readSettings({ version: 8, scope: "anywhere", country: "US", region: "texas", isps: ["comcast"] }).isps, ["comcast"], "a leftover state under Anywhere was never in effect");
});

test("broken storage falls back to defaults", () => {
  for (const bad of [null, 42, "text", { format: "host-only", protocol: "ftp", scope: "planet" }]) {
    const settings = readSettings(bad);
    assert.equal(settings.format, DEFAULT_SETTINGS.format);
    assert.equal(settings.protocol, "socks5");
    assert.equal(settings.scope, "country");
  }
});

test("sticky limits match the server: 1 to 1440 minutes, 1 to 100 lines", () => {
  assert.equal(MAX_STICKY_MINUTES, 1440);
  const sticky = { ...DEFAULT_SETTINGS, type: "sticky" as const };
  assert.equal(settingsProblem({ ...sticky, minutes: "1440", lines: "100" }), null);
  assert.match(settingsProblem({ ...sticky, minutes: "1441" }) ?? "", /1 to 1440/u);
  assert.match(settingsProblem({ ...sticky, minutes: "2.5" }) ?? "", /whole number/u);
  assert.match(settingsProblem({ ...sticky, lines: "0" }) ?? "", /1 to 100/u);
  assert.equal(settingsProblem({ ...DEFAULT_SETTINGS, minutes: "abc" }), null, "rotating lines ignore the sticky length");
  assert.equal(settingsProblem({ ...DEFAULT_SETTINGS, region: "", cities: [] }), null, "no state means the whole country");
  assert.match(settingsProblem({ ...DEFAULT_SETTINGS, country: "" }) ?? "", /Choose a country/u);
  assert.equal(settingsProblem({ ...DEFAULT_SETTINGS, scope: "anywhere" }), null, "anywhere needs no place");
});

test("the request sends listed codes unchanged and only the chosen scope", () => {
  const request = listRequest({ ...DEFAULT_SETTINGS, cities: ["new.york", ".capaccio"] }, credentials, "abcd1234");
  assert.deepEqual(request, { type: "rotating", protocol: "socks5", format: "host:port:user:pass", countries: "US", cities: "new.york,.capaccio" });
  const sticky = listRequest({ ...DEFAULT_SETTINGS, type: "sticky", scope: "anywhere", minutes: "60", lines: "3" }, credentials, "abcd1234");
  assert.deepEqual(sticky, { type: "sticky", protocol: "socks5", format: "host:port:user:pass", quantity: 3, sessionTtl: 60, seed: "abcd1234" });
  const continent = readSettings({ version: 8, scope: "continent", continent: "europe", country: "DE", region: "bavaria", cities: ["munich"], isps: ["telekom"] });
  assert.deepEqual({ scope: continent.scope, country: continent.country, region: continent.region, cities: continent.cities, isps: continent.isps }, { scope: "country", country: "DE", region: "", cities: [], isps: [] }, "a saved continent falls back to its country without the filters it hid");
  assert.equal(listRequest({ ...DEFAULT_SETTINGS, protocol: "https" }, credentials, "abcd1234").protocol, "http", "no HTTPS host, no HTTPS");
  assert.equal(listRequest({ ...DEFAULT_SETTINGS, isps: ["comcast"] }, credentials, "abcd1234").isps, "comcast", "ISPs go with a country");
  assert.equal("asns" in listRequest({ ...DEFAULT_SETTINGS, asns: ["AS7922"] }, credentials, "abcd1234"), false, "ASN filters stay off");
  const state = listRequest({ ...DEFAULT_SETTINGS, region: "texas", cities: ["austin"], isps: ["comcast"] }, credentials, "abcd1234");
  assert.deepEqual(state, { type: "rotating", protocol: "socks5", format: "host:port:user:pass", regions: "texas", isps: "comcast" }, "a state replaces the country (the gateway refuses both) and keeps its providers (region-TX_isp-att)");
  assert.deepEqual(listRequest({ ...DEFAULT_SETTINGS, scope: "anywhere" }, credentials, "abcd1234"), { type: "rotating", protocol: "socks5", format: "host:port:user:pass" }, "anywhere sends no location");
});

test("lines split the same way in both formats", () => {
  const parts = { host: "gw.test", port: "1000", login: "op_user", password: "key_country-US_session-ab12cd34" };
  assert.deepEqual(splitLine("gw.test:1000:op_user:key_country-US_session-ab12cd34", "host:port:user:pass"), parts);
  assert.deepEqual(splitLine("op_user:key_country-US_session-ab12cd34@gw.test:1000", "user:pass@host:port"), parts);
  assert.equal(splitLine("nonsense", "host:port:user:pass"), null);
  assert.deepEqual(passwordOptions(parts.password), { key: "key", options: [{ name: "country", value: "US" }, { name: "session", value: "ab12cd34" }] });
  assert.equal(testCommand("gw.test:1000:op_user:key", "host:port:user:pass", "socks5"), 'curl -x "socks5://op_user:key@gw.test:1000" https://api.ipify.org/');
});

test("new seeds pass the server's seed rule", () => {
  for (let index = 0; index < 20; index += 1) assert.match(makeSeed(), SEED);
});
