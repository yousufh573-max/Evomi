import assert from "node:assert/strict";
import test from "node:test";
import { readStamp, usageBars } from "./usageSeries.ts";

const now = new Date(Date.UTC(2026, 9, 20, 9, 30));

test("provider labels are read as UTC dates", () => {
  assert.equal(readStamp("2026-10-19 14:00")?.toISOString(), "2026-10-19T14:00:00.000Z");
  assert.equal(readStamp("2026-10-19")?.toISOString(), "2026-10-19T00:00:00.000Z");
  assert.equal(readStamp("2026-10-19T14:05:09Z")?.toISOString(), "2026-10-19T14:05:09.000Z");
  assert.equal(readStamp("yesterday"), null);
});

test("the last 24 hours show hourly bars up to now, empty ones at zero", () => {
  const bars = usageBars([{ label: "2026-10-20 08:00", usedGB: 0.5 }, { label: "2026-10-19 10:00", usedGB: 0.25 }], "24h", now);
  assert.equal(bars.length, 24);
  assert.equal(bars[0].label, "10:00");
  assert.equal(bars.at(-1)!.label, "09:00");
  assert.equal(bars.at(-2)!.usedGB, 0.5);
  assert.equal(bars.reduce((sum, bar) => sum + bar.usedGB, 0), 0.75);
});

test("every point the server counted keeps its bar, even outside the browser's window", () => {
  const bars = usageBars([{ label: "2026-10-19 01:00", usedGB: 0.25 }, { label: "2026-10-20 08:00", usedGB: 0.5 }], "24h", now);
  assert.equal(bars[0].label, "01:00");
  assert.equal(bars.reduce((sum, bar) => sum + bar.usedGB, 0), 0.75, "the bars add up to what the server counted");
  const ahead = usageBars([{ label: "2026-10-20 11:00", usedGB: 1 }], "24h", now);
  assert.equal(ahead.at(-1)!.usedGB, 1, "a server clock slightly ahead still shows its newest point");
});

test("week and month views have one bar per day", () => {
  assert.equal(usageBars([], "7d", now).length, 7);
  const month = usageBars([{ label: "2026-10-01", usedGB: 2 }], "30d", now);
  assert.equal(month.length, 30);
  assert.equal(month.find((bar) => bar.label === "1 Oct")?.usedGB, 2);
});

test("unreadable labels are shown as they came", () => {
  const bars = usageBars([{ label: "week 42", usedGB: 1 }], "7d", now);
  assert.deepEqual(bars, [{ at: null, label: "week 42", usedGB: 1 }]);
});
