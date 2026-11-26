import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_CHAT_HISTORY_CHARS } from "@/lib/validation/chat";
import { buildHistory, MAX_HISTORY_MESSAGES } from "./history";
import type { Message } from "./types";

const m = (role: Message["role"], text: string, status: Message["status"] = "done"): Message => ({
  id: `${role}-${text}`,
  role,
  text,
  createdAt: 0,
  status,
});

test("maps roles and keeps order", () => {
  assert.deepEqual(buildHistory([m("user", "hi"), m("assistant", "hello"), m("user", "more")]), [
    { role: "user", content: "hi" },
    { role: "model", content: "hello" },
    { role: "user", content: "more" },
  ]);
});

test("keeps attachment-only user turns and their file IDs for follow-up analysis", () => {
  const user = { ...m("user", ""), attachments: [{ id: "3e39452d-d8ed-4f0a-86e2-f48dcc2b5318", name: "brief.pdf", size: 2048, type: "application/pdf" }] };
  const history = buildHistory([user, m("assistant", "The brief says ..."), m("user", "Summarize the second section")]);
  assert.deepEqual(history[0], { role: "user", content: "", attachmentIds: ["3e39452d-d8ed-4f0a-86e2-f48dcc2b5318"] });
  assert.deepEqual(history[2], { role: "user", content: "Summarize the second section" });
});

test("skips failed, in-flight and empty assistant messages and merges the resulting user run", () => {
  const history = buildHistory([
    m("user", "first"),
    m("assistant", "boom", "error"),
    m("user", "second"),
    m("assistant", "", "streaming"),
  ]);
  assert.deepEqual(history, [{ role: "user", content: "first\n\nsecond" }]);
});

test("keeps partial answers that were stopped by the user", () => {
  const history = buildHistory([m("user", "q"), m("assistant", "partial", "stopped"), m("user", "next")]);
  assert.equal(history.length, 3);
  assert.equal(history[1]?.content, "partial");
});

test("always starts with a user message", () => {
  assert.deepEqual(buildHistory([m("assistant", "orphan"), m("user", "q")]), [{ role: "user", content: "q" }]);
});

test("caps length and entry size", () => {
  const many: Message[] = [];
  for (let i = 0; i < 150; i++) many.push(m(i % 2 === 0 ? "user" : "assistant", `msg ${i}`));
  const history = buildHistory(many);
  assert.ok(history.length <= MAX_HISTORY_MESSAGES);
  assert.equal(history[0]?.role, "user");

  const big = buildHistory([m("user", "x".repeat(40_000))]);
  assert.equal(big[0]?.content.length, 32_000);
});

test("keeps recent turns within the aggregate context budget", () => {
  const long = "x".repeat(32_000);
  const history = buildHistory([
    m("user", long),
    m("assistant", long),
    m("user", long),
    m("assistant", long),
    m("user", "latest question"),
  ]);
  assert.ok(history.reduce((total, message) => total + message.content.length, 0) <= MAX_CHAT_HISTORY_CHARS);
  assert.equal(history[0]?.role, "user");
  assert.equal(history.at(-1)?.content, "latest question");
});
