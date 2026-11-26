import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeSnapshot, encodeConversation, encodeProject } from "./codec";

const userId = "8fd93e57-9ec8-4dcf-a40d-7c134b832a64";
const conversationId = "c1c21b73-e4ef-484b-aa0e-d2e47f620037";
const messageId = "0d765e7d-d775-41ca-a61d-8a13565a5c6c";

test("conversation codec preserves user messages, attachment metadata, pins and project links", () => {
  const conversation = {
    id: conversationId,
    title: "Quarterly report",
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_100,
    pinned: true,
    projectId: "e1caa77c-d0d0-4020-95a6-da426af65720",
    messages: [{
      id: messageId,
      role: "user" as const,
      text: "Summarize this report",
      createdAt: 1_700_000_000_050,
      status: "done" as const,
      attachments: [{ id: "5cfaf160-f7c4-4c56-8fa9-991bb167c6de", name: "report.pdf", size: 1024, type: "application/pdf" }],
    }],
  };
  const encoded = encodeConversation(conversation, userId);
  assert.equal(encoded.conversation.user_id, userId);
  assert.equal(encoded.conversation.pinned, true);
  assert.equal(encoded.messages[0]?.role, "user");
  assert.deepEqual(encoded.messages[0]?.parts, { attachments: conversation.messages[0]?.attachments });
});

test("snapshot decode restores related rows and marks abandoned streams stopped", () => {
  const snapshot = decodeSnapshot({
    userId,
    conversations: [{ id: conversationId, title: "Report", created_at: "2026-11-25T00:00:00.000Z", updated_at: "2026-11-25T00:01:00.000Z", pinned: true, project_id: "e1caa77c-d0d0-4020-95a6-da426af65720", workspace_id: "research" }],
    messages: [{ id: messageId, conversation_id: conversationId, role: "model", text_content: "Saved answer", status: "streaming", created_at: "2026-11-25T00:00:30.000Z", parts: { attachments: [{ id: "5cfaf160-f7c4-4c56-8fa9-991bb167c6de", name: "report.pdf", size: 1024, type: "application/pdf" }] } }],
    projects: [{ id: "e1caa77c-d0d0-4020-95a6-da426af65720", name: "Research", description: "", color: "jade", created_at: "2026-11-25T00:00:00.000Z", updated_at: "2026-11-25T00:00:00.000Z" }],
    instructions: [{ project_id: "e1caa77c-d0d0-4020-95a6-da426af65720", instructions: "Cite each claim." }],
    saved: [],
    preferences: { theme: "dark", language: "ur", save_history: false },
    profile: { display_name: "A User", avatar_path: "8fd93e57-9ec8-4dcf-a40d-7c134b832a64/avatar.png" },
  });

  assert.equal(snapshot.conversations[0]?.messages[0]?.role, "assistant");
  assert.equal(snapshot.conversations[0]?.messages[0]?.status, "stopped");
  assert.equal(snapshot.conversations[0]?.messages[0]?.attachments?.[0]?.name, "report.pdf");
  assert.equal(snapshot.projects[0]?.instructions, "Cite each claim.");
  assert.equal(snapshot.preferences?.saveHistory, false);
  assert.equal(snapshot.profile.displayName, "A User");
});

test("conversation codec round-trips real search citations and skips transient suggestion markup", () => {
  const source = { id: 1, title: "Official results", url: "https://example.org/results", domain: "example.org" };
  const conversation = {
    id: conversationId,
    title: "Search question",
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_100,
    messages: [{
      id: messageId,
      role: "assistant" as const,
      text: "Answer [1](https://example.org/results)",
      createdAt: 1_700_000_000_050,
      status: "done" as const,
      webSearch: true,
      sources: [source],
      searchQueries: ["official results"],
      searchRetrievedAt: "2026-11-25T00:00:00.000Z",
      searchSuggestionsHtml: "must not persist",
    }],
  };
  const encoded = encodeConversation(conversation, userId);
  assert.deepEqual(encoded.messages[0]?.parts, {
    attachments: [],
    webSearch: true,
    sources: [source],
    searchQueries: ["official results"],
    searchRetrievedAt: "2026-11-25T00:00:00.000Z",
  });
  const decoded = decodeSnapshot({
    userId,
    conversations: [{ id: conversationId, title: "Search question", created_at: "2026-11-25T00:00:00.000Z", updated_at: "2026-11-25T00:01:00.000Z" }],
    messages: [{ id: messageId, conversation_id: conversationId, role: "model", text_content: conversation.messages[0]?.text ?? "", status: "done", created_at: "2026-11-25T00:00:30.000Z", parts: encoded.messages[0]?.parts }],
    projects: [], instructions: [], saved: [], preferences: null, profile: null,
  });
  const message = decoded.conversations[0]?.messages[0];
  assert.equal(message?.webSearch, true);
  assert.equal(message?.sources?.[0]?.url, source.url);
  assert.equal(message?.searchRetrievedAt, "2026-11-25T00:00:00.000Z");
  assert.equal(message?.searchSuggestionsHtml, undefined);
});

test("project encoder attaches verified owner id to both project and instructions", () => {
  const encoded = encodeProject({ id: "e1caa77c-d0d0-4020-95a6-da426af65720", name: "Research", description: "", instructions: "Use citations.", color: "jade", createdAt: 100, updatedAt: 200 }, userId);
  assert.equal(encoded.project.user_id, userId);
  assert.equal(encoded.instructions.user_id, userId);
  assert.equal(encoded.instructions.project_id, encoded.project.id);
});
