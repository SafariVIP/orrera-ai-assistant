import assert from "node:assert/strict";
import { test } from "node:test";
import { chatRequestSchema, MAX_CHAT_HISTORY_CHARS } from "./chat";

test("accepts a clean alternating user/model conversation ending with the user", () => {
  const result = chatRequestSchema.safeParse({
    messages: [{ role: "user", content: "Earlier question" }, { role: "model", content: "Earlier answer" }, { role: "user", content: "Current question" }],
    model: "gemini-3.8-flash",
  });
  assert.equal(result.success, true);
});

test("rejects blank, malformed, non-alternating, and oversized histories", () => {
  assert.equal(chatRequestSchema.safeParse({ messages: [{ role: "user", content: "  " }] }).success, false);
  assert.equal(chatRequestSchema.safeParse({ messages: [{ role: "model", content: "orphan" }, { role: "user", content: "question" }] }).success, false);
  assert.equal(chatRequestSchema.safeParse({ messages: [{ role: "user", content: "one" }, { role: "user", content: "two" }] }).success, false);
  assert.equal(chatRequestSchema.safeParse({ messages: [{ role: "user", content: "question" }], model: "../../other" }).success, false);
  assert.equal(chatRequestSchema.safeParse({ messages: [{ role: "user", content: "x".repeat(MAX_CHAT_HISTORY_CHARS + 1) }] }).success, false);
});
