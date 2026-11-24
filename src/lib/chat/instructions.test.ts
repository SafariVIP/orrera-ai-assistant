import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSystemInstruction, MAX_SYSTEM_INSTRUCTION_CHARS } from "./instructions";

test("returns undefined when there is nothing to send", () => {
  assert.equal(buildSystemInstruction({}), undefined);
  assert.equal(buildSystemInstruction({ workspace: "  ", custom: "" }), undefined);
});

test("orders workspace, project, then user context", () => {
  const out = buildSystemInstruction({ custom: "Prefer short answers.", workspace: "Be a coach.", project: "Launch plan." });
  assert.ok(out);
  assert.ok(out.indexOf("Be a coach.") < out.indexOf("Launch plan."));
  assert.ok(out.indexOf("Launch plan.") < out.indexOf("Prefer short answers."));
});

test("never exceeds the server limit", () => {
  const out = buildSystemInstruction({ custom: "x".repeat(20_000) });
  assert.equal(out?.length, MAX_SYSTEM_INSTRUCTION_CHARS);
});
