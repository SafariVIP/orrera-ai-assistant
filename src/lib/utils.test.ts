import assert from "node:assert/strict";
import { test } from "node:test";
import { clamp, formatBytes, initials, safeRedirectPath } from "./utils";

test("formatBytes", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1023), "1023 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(20 * 1024 * 1024), "20 MB");
  assert.equal(formatBytes(-1), "");
});

test("initials", () => {
  assert.equal(initials("Ada Lovelace"), "AL");
  assert.equal(initials("  grace  "), "G");
  assert.equal(initials("  "), "?");
});

test("clamp", () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
});

test("safeRedirectPath still blocks open redirects", () => {
  assert.equal(safeRedirectPath("//evil.com"), "/");
  assert.equal(safeRedirectPath("/projects"), "/projects");
  assert.equal(safeRedirectPath(null, "/"), "/");
});
