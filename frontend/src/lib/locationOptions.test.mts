import assert from "node:assert/strict";
import test from "node:test";
import { keepListed, locationCache, placeLabel, stillApplies } from "./locationOptions.ts";

const place = (code: string, name: string, count = 0) => ({ code, name, count });

test("one request per list, kept for 15 minutes", async () => {
  let clock = 0;
  const calls: string[] = [];
  const load = locationCache(async (list, country) => {
    calls.push(`${list}:${country}`);
    return [place("berlin", "Berlin")];
  }, () => clock);
  await Promise.all([load("city", "DE"), load("city", "DE"), load("asn", "DE"), load("asn", "US")]);
  assert.deepEqual(calls, ["city:DE", "asn:DE"], "networks are not per country");
  clock = 14 * 60 * 1000;
  await load("city", "DE");
  assert.equal(calls.length, 2);
  clock = 16 * 60 * 1000;
  await load("city", "DE");
  assert.equal(calls.length, 3);
});

test("a city or ISP list for a country the customer left is ignored", () => {
  assert.equal(stillApplies("city", "DE", "US"), false);
  assert.equal(stillApplies("isp", "DE", "DE"), true);
  assert.equal(stillApplies("region", "DE", "US"), false, "states belong to one country");
  assert.equal(stillApplies("asn", "DE", "US"), true);
});

test("counts show only when the server reports them", () => {
  assert.equal(placeLabel(place("US", "United States", 12400)), "United States (12,400 IPs)");
  assert.equal(placeLabel(place("AX", "Åland Islands")), "Åland Islands");
  assert.equal(placeLabel({ code: "punjab.pk", name: "Punjab", label: "Punjab (punjab.pk)", count: 0 }), "Punjab (punjab.pk)");
});

test("remembered places map to current codes and vanished ones drop", () => {
  const options = [place("new.york", "New York"), place(".capaccio", " Capaccio")];
  assert.deepEqual(keepListed(["New York", ".capaccio", "atlantis"], options), ["new.york", ".capaccio"]);
});
