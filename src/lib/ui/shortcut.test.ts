import assert from "node:assert/strict";
import { test } from "node:test";
import { formatShortcut } from "./shortcut";

test("Apple platforms use compact glyphs", () => {
  assert.equal(formatShortcut("⌘", "K"), "⌘K");
  assert.equal(formatShortcut("⌘", "⇧", "O"), "⌘⇧O");
});

test("other platforms spell modifiers out", () => {
  assert.equal(formatShortcut("Ctrl", "K"), "Ctrl+K");
  assert.equal(formatShortcut("Ctrl", "⇧", "O"), "Ctrl+Shift+O");
});
