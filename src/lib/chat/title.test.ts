import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveTitle } from "./title";

test("uses the first non-empty line and strips markdown noise", () => {
  assert.equal(deriveTitle("\n\n  # **Plan** my `week`  \nsecond line"), "Plan my week");
});

test("falls back for empty input", () => {
  assert.equal(deriveTitle("   \n "), "New chat");
});

test("truncates on a word boundary with an ellipsis", () => {
  const title = deriveTitle("Help me plan the launch of a brand new note-taking application for teams", 40);
  assert.ok(title.endsWith("…"));
  assert.ok(title.length <= 41);
  assert.ok(!title.slice(0, -1).endsWith(" "));
});

test("does not truncate short titles", () => {
  assert.equal(deriveTitle("Short title"), "Short title");
});
