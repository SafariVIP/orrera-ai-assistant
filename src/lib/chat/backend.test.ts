import assert from "node:assert/strict";
import { test } from "node:test";
import { backendFor } from "./backend";

test("ready only when both services are configured", () => {
  assert.deepEqual(backendFor({ preview: false, supabase: true, gemini: true }), { backend: "ready" });
  assert.deepEqual(backendFor({ preview: true, supabase: false, gemini: false }), { backend: "unavailable", unavailableCode: "PREVIEW_MODE" });
  assert.deepEqual(backendFor({ preview: false, supabase: true, gemini: false }), { backend: "unavailable", unavailableCode: "GEMINI_MISSING" });
});
