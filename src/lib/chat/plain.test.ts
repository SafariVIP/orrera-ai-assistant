import assert from "node:assert/strict";
import { test } from "node:test";
import { markdownToPlain } from "./plain";

test("removes the syntax people notice in a preview", () => {
  const md = "## Phases\n\n1. **Weeks 1–2**: lock `pricing`.\n- [x] Done\n> **Risk:** onboarding\n\n[docs](https://example.com)";
  assert.equal(markdownToPlain(md), "Phases Weeks 1–2: lock pricing. Done Risk: onboarding docs");
});

test("flattens tables and drops their rules", () => {
  const md = "| Week | Focus |\n| --- | --- |\n| 1 | Pricing |";
  assert.equal(markdownToPlain(md), "Week · Focus 1 · Pricing");
});

test("keeps code from fences and truncates long text on a word boundary", () => {
  assert.equal(markdownToPlain("```ts\nconst a = 1;\n```"), "const a = 1;");
  const long = markdownToPlain("word ".repeat(200), 40);
  assert.ok(long.endsWith("…") && long.length <= 41);
});
