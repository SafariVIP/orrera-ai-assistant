import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FIRST_TOKEN_TIMEOUT_FILES_MS, FIRST_TOKEN_TIMEOUT_LONG_MS, FIRST_TOKEN_TIMEOUT_SHORT_MS,
  firstTokenTimeoutMs, thinkingBudgetFor,
} from "./attempt-policy";

const hello = [{ role: "user" as const, content: "hello" }];
const long = [{ role: "user" as const, content: "x".repeat(900) }];
const withFile = [{ role: "user" as const, content: "summarise", fileParts: [{}] }];

test("short plain prompts are answered fast with thinking off", () => {
  assert.equal(thinkingBudgetFor(hello), 0);
  assert.equal(firstTokenTimeoutMs(hello), FIRST_TOKEN_TIMEOUT_SHORT_MS);
});

test("long prompts and files keep thinking and get longer deadlines", () => {
  assert.equal(thinkingBudgetFor(long), undefined);
  assert.equal(firstTokenTimeoutMs(long), FIRST_TOKEN_TIMEOUT_LONG_MS);
  assert.equal(thinkingBudgetFor(withFile), undefined);
  assert.equal(firstTokenTimeoutMs(withFile), FIRST_TOKEN_TIMEOUT_FILES_MS);
});

test("an explicit thinking override wins", () => {
  assert.equal(thinkingBudgetFor(hello, -1), undefined);
  assert.equal(thinkingBudgetFor(long, 0), 0);
  assert.equal(thinkingBudgetFor(long, 1024), 1024);
});
