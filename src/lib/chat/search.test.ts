import assert from "node:assert/strict";
import { test } from "node:test";
import { searchConversations, splitHighlight, tokenize } from "./search";

const now = Date.UTC(2026, 10, 24);
const conv = (id: string, title: string, texts: string[], ageDays = 1) => ({
  id,
  title,
  updatedAt: now - ageDays * 86_400_000,
  messages: texts.map((text) => ({ text })),
});

const data = [
  conv("a", "Debounce a function in TypeScript", ["Write a typed debounce helper"]),
  conv("b", "Window functions in SQL", ["Explain SQL window functions", "PARTITION BY splits rows"]),
  conv("c", "Weekend plans", ["Debounce is not mentioned here but typescript is"]),
];

test("tokenize lowercases, splits and caps tokens", () => {
  assert.deepEqual(tokenize("  Foo   BAR "), ["foo", "bar"]);
  assert.equal(tokenize("a b c d e f g h i j").length, 8);
  assert.deepEqual(tokenize("   "), []);
});

test("title matches outrank message matches", () => {
  const hits = searchConversations(data, "debounce", 10, now);
  assert.deepEqual(hits.map((h) => h.conversation.id), ["a", "c"]);
  assert.equal(hits[0]?.field, "title");
  assert.equal(hits[1]?.field, "message");
});

test("all tokens must match somewhere", () => {
  assert.deepEqual(searchConversations(data, "debounce sql", 10, now), []);
  assert.deepEqual(searchConversations(data, "partition rows", 10, now).map((h) => h.conversation.id), ["b"]);
});

test("message hits carry a snippet around the match", () => {
  const hit = searchConversations(data, "partition", 10, now)[0];
  assert.ok(hit?.snippet);
  assert.equal(hit.snippet.match.toLowerCase(), "partition");
  assert.ok(hit.snippet.after.startsWith(" BY"));
});

test("empty query returns nothing", () => {
  assert.deepEqual(searchConversations(data, "  ", 10, now), []);
});

test("splitHighlight marks every occurrence case-insensitively", () => {
  assert.deepEqual(splitHighlight("Plan the PLAN", ["plan"]), [
    { text: "Plan", hit: true },
    { text: " the ", hit: false },
    { text: "PLAN", hit: true },
  ]);
  assert.deepEqual(splitHighlight("nothing", []), [{ text: "nothing", hit: false }]);
});
