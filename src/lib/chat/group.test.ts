import assert from "node:assert/strict";
import { test } from "node:test";
import { groupByRecency } from "./group";

const DAY = 86_400_000;

test("groups by local calendar day, pinned first, newest first inside groups", () => {
  const now = new Date(2026, 10, 24, 15, 0, 0).getTime();
  const at = (daysAgo: number, hour = 12) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, 0, 0, 0);
    return d.getTime();
  };
  const items = [
    { id: "old", updatedAt: at(90) },
    { id: "today-early", updatedAt: at(0, 8) },
    { id: "today-late", updatedAt: at(0, 14) },
    { id: "yday", updatedAt: at(1, 23) },
    { id: "week", updatedAt: at(4) },
    { id: "month", updatedAt: at(20) },
    { id: "pinned", updatedAt: at(40), pinned: true },
  ];
  const groups = groupByRecency(items, now);
  assert.deepEqual(
    groups.map((g) => g.key),
    ["pinned", "today", "yesterday", "week", "month", "older"],
  );
  assert.deepEqual(groups[1]?.items.map((i) => i.id), ["today-late", "today-early"]);
  assert.equal(groups[0]?.items[0]?.id, "pinned");
});

test("omits empty groups", () => {
  const now = Date.now();
  const groups = groupByRecency([{ id: "a", updatedAt: now - DAY * 0.001 }], now);
  assert.deepEqual(groups.map((g) => g.key), ["today"]);
});
