import assert from "node:assert/strict";
import { test } from "node:test";
import { backendFor } from "./backend";

test("requires Gemini and supports local development chat without Supabase", () => {
  assert.deepEqual(backendFor({ preview: false, supabase: true, ai: true, gemini: true, localChat: false }), { backend: "ready" });
  assert.deepEqual(backendFor({ preview: true, supabase: false, ai: true, gemini: false, localChat: true }), { backend: "ready" });
  assert.deepEqual(backendFor({ preview: true, supabase: false, ai: false, gemini: false, localChat: false }), { backend: "unavailable", unavailableCode: "GEMINI_MISSING" });
  assert.deepEqual(backendFor({ preview: true, supabase: false, ai: true, gemini: true, localChat: false }), { backend: "unavailable", unavailableCode: "PREVIEW_MODE" });
});
