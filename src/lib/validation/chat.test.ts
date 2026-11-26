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

test("accepts file-only user turns and rejects file IDs on model turns or over the request limit", () => {
  const id = "3e39452d-d8ed-4f0a-86e2-f48dcc2b5318";
  assert.equal(chatRequestSchema.safeParse({ messages: [{ role: "user", content: "", attachmentIds: [id] }] }).success, true);
  assert.equal(chatRequestSchema.safeParse({ messages: [{ role: "model", content: "file", attachmentIds: [id] }, { role: "user", content: "question" }] }).success, false);
  const attachments = Array.from({ length: 21 }, (_, index) => index % 2
    ? { role: "model" as const, content: "answer" }
    : { role: "user" as const, content: "question", attachmentIds: [`00000000-0000-4000-8000-${Math.floor(index / 2).toString().padStart(12, "0")}`] });
  assert.equal(chatRequestSchema.safeParse({ messages: attachments }).success, false);
});
