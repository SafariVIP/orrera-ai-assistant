import assert from "node:assert/strict";
import { test } from "node:test";
import { conversationToMarkdown } from "./export";
import type { Conversation } from "./types";
import { safeFilename } from "../ui/download";

const conv: Conversation = {
  id: "c",
  title: "Plan a trip",
  createdAt: 0,
  updatedAt: 0,
  messages: [
    { id: "1", role: "user", text: "Where to?", createdAt: 0, status: "done" },
    { id: "2", role: "assistant", text: "", createdAt: 0, status: "error" },
    { id: "3", role: "assistant", text: "Lisbon.", createdAt: 0, status: "done" },
  ],
};

test("exports a readable transcript and skips empty failed replies", () => {
  const md = conversationToMarkdown(conv);
  assert.equal(md, "# Plan a trip\n\n## You\n\nWhere to?\n\n## Assistant\n\nLisbon.\n");
});

test("safeFilename strips unsafe characters", () => {
  assert.equal(safeFilename("Plan: a/trip?"), "Plan-atrip");
  assert.equal(safeFilename("???"), "export");
});
