import assert from "node:assert/strict";
import { test } from "node:test";
import { describeChatError } from "./error-copy";

test("signed-out errors offer sign-in, not retry", () => {
  const copy = describeChatError("UNAUTHORIZED");
  assert.equal(copy.needsSignIn, true);
  assert.equal(copy.canRetry, false);
});

test("preview mode explains itself and cannot be retried", () => {
  const copy = describeChatError("PREVIEW_MODE");
  assert.match(copy.body, /\.env\.local/);
  assert.equal(copy.canRetry, false);
});

test("transient service errors are retryable and keep the server wording", () => {
  const copy = describeChatError("AI_UNAVAILABLE", "The AI service is temporarily unavailable.");
  assert.equal(copy.canRetry, true);
  assert.equal(copy.body, "The AI service is temporarily unavailable.");
});

test("unknown codes fall back to a generic, retryable message", () => {
  const copy = describeChatError("SOMETHING_NEW");
  assert.equal(copy.canRetry, true);
  assert.ok(copy.title.length > 0 && copy.body.length > 0);
});
