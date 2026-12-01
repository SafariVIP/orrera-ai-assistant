import assert from "node:assert/strict";
import { test } from "node:test";
import { BRAND } from "@/config/brand";
import { createModelOptions, resolveConfiguredModel, UnsupportedGeminiModelError } from "./model-config";

test("model options are built from configuration and duplicate IDs are removed", () => {
  assert.deepEqual(createModelOptions("gemini-main", "gemini-fast"), [
    { id: "gemini-main", tier: "default", label: BRAND.modelName },
    { id: "gemini-fast", tier: "fast", label: `${BRAND.modelName} · Fast` },
  ]);
  assert.deepEqual(createModelOptions("gemini-main", "gemini-main"), [
    { id: "gemini-main", tier: "default", label: BRAND.modelName },
  ]);
});

test("only configured models resolve", () => {
  const options = createModelOptions("gemini-main", "gemini-fast");
  assert.equal(resolveConfiguredModel(undefined, options), "gemini-main");
  assert.equal(resolveConfiguredModel("gemini-fast", options), "gemini-fast");
  assert.throws(() => resolveConfiguredModel("made-up-model", options), UnsupportedGeminiModelError);
});
