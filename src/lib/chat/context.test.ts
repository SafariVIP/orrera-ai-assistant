import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveChatContext } from "./context";

const projects = [{ id: "p1", instructions: "Prefer checklists." }];

test("a new chat takes workspace and project from the draft", () => {
  const out = resolveChatContext({ draft: { workspaceId: "code-reviewer", projectId: "p1" }, projects, customInstructions: "I use TypeScript." });
  assert.equal(out.workspaceId, "code-reviewer");
  assert.equal(out.projectId, "p1");
  assert.match(out.systemInstruction ?? "", /senior engineer/);
  assert.match(out.systemInstruction ?? "", /Prefer checklists\./);
  assert.match(out.systemInstruction ?? "", /I use TypeScript\./);
});

test("an existing conversation ignores the draft", () => {
  const out = resolveChatContext({
    conversation: {},
    draft: { workspaceId: "code-reviewer", projectId: "p1" },
    projects,
    customInstructions: "",
  });
  assert.deepEqual(out, {});
});

test("deleted projects and unknown workspaces are dropped, not errors", () => {
  const out = resolveChatContext({ draft: { workspaceId: "nope", projectId: "gone" }, projects, customInstructions: "" });
  assert.deepEqual(out, {});
});

test("custom instructions alone still produce a system instruction", () => {
  const out = resolveChatContext({ draft: {}, projects: [], customInstructions: "Answer briefly." });
  assert.match(out.systemInstruction ?? "", /Answer briefly\./);
  assert.equal(out.workspaceId, undefined);
});
