import assert from "node:assert/strict";
import { test } from "node:test";
import { mapGeminiError } from "./error-mapping";

test("maps authentication, quota, unavailable, and timeout failures to safe messages", () => {
  assert.equal(mapGeminiError({ status: 403 }).code, "CONFIGURATION");
  assert.equal(mapGeminiError({ status: 429 }).code, "AI_QUOTA");
  assert.equal(mapGeminiError({ status: 503 }).code, "AI_UNAVAILABLE");
  assert.equal(mapGeminiError({ status: 504 }).code, "AI_TIMEOUT");
  assert.equal(mapGeminiError(new DOMException("cancel", "AbortError")).code, "BAD_REQUEST");
});

test("does not forward provider exception text to the client", () => {
  const mapped = mapGeminiError(new Error("secret-bearing provider detail"));
  assert.equal(mapped.code, "INTERNAL");
  assert.doesNotMatch(mapped.message, /secret-bearing/);
});

test("tells a daily quota exhaustion apart from a brief busy spell without leaking provider text", () => {
  const daily = mapGeminiError(Object.assign(new Error('{"error":{"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded for metric GenerateRequestsPerDayPerProjectPerModel"}}'), { status: 429 }));
  assert.equal(daily.code, "AI_QUOTA");
  assert.match(daily.message, /Today's free AI quota/);
  assert.doesNotMatch(daily.message, /RESOURCE_EXHAUSTED|GenerateRequests/);
  const busy = mapGeminiError(Object.assign(new Error("Too many requests per minute"), { status: 429 }));
  assert.match(busy.message, /busy/);
});
