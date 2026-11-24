import assert from "node:assert/strict";
import { test } from "node:test";
import { formatRelative } from "./time";

const now = Date.UTC(2026, 10, 24, 12, 0, 0);
const ago = (ms: number) => now - ms;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

test("formatRelative buckets", () => {
  assert.equal(formatRelative(ago(5_000), now), "just now");
  assert.equal(formatRelative(ago(5 * MIN), now), "5 min ago");
  assert.equal(formatRelative(ago(3 * HOUR), now), "3 h ago");
  assert.equal(formatRelative(ago(DAY + HOUR), now), "yesterday");
  assert.equal(formatRelative(ago(4 * DAY), now), "4 d ago");
  assert.match(formatRelative(ago(20 * DAY), now), /Nov|Oct/);
});

test("future timestamps never go negative", () => {
  assert.equal(formatRelative(now + 10_000, now), "just now");
});
