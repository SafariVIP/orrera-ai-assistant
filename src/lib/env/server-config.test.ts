import assert from "node:assert/strict";
import { test } from "node:test";
import { parseServerEnv, resolveGeminiCredential } from "./server-config";

test("server configuration defaults models and allows a missing key for build and health checks", () => {
  const env = parseServerEnv({});
  assert.equal(env.GEMINI_API_KEY, undefined);
  assert.equal(env.GEMINI_DEFAULT_MODEL, "gemini-3.5-flash");
  assert.equal(env.GEMINI_FAST_MODEL, "gemini-3.5-flash-lite");
  assert.equal(env.RATE_LIMIT_CHAT_PER_MINUTE, 20);
});

test("server config validates model identifiers and never echoes secret values", () => {
  assert.throws(
    () => parseServerEnv({ GEMINI_API_KEY: "private-value", GEMINI_DEFAULT_MODEL: "../invalid" }),
    (error: unknown) => error instanceof Error && /GEMINI_DEFAULT_MODEL/.test(error.message) && !error.message.includes("private-value"),
  );
});

test("missing or blank Gemini keys stay unconfigured; a real key is retained server-side", () => {
  assert.deepEqual(resolveGeminiCredential(), { configured: false });
  assert.deepEqual(resolveGeminiCredential("   "), { configured: false });
  assert.deepEqual(resolveGeminiCredential("server-key"), { configured: true, apiKey: "server-key" });
});
