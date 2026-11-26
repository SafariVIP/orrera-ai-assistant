import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { syncRequestSchema, userPreferencesSchema } from "./schema";

const conversationId = "c1c21b73-e4ef-484b-aa0e-d2e47f620037";
const messageId = "0d765e7d-d775-41ca-a61d-8a13565a5c6c";

test("sync schema accepts an owned conversation snapshot with a message", () => {
  const result = syncRequestSchema.safeParse({ conversations: [{
    id: conversationId,
    title: "Report",
    createdAt: 100,
    updatedAt: 200,
    messages: [{ id: messageId, role: "assistant", text: "Summary", createdAt: 150, status: "done" }],
  }] });
  assert.equal(result.success, true);
});

test("sync schema accepts bounded source citations and rejects unsupported schemes", () => {
  const base = { id: messageId, role: "assistant", text: "Answer", createdAt: 150, status: "done", webSearch: true };
  assert.equal(syncRequestSchema.safeParse({ conversations: [{
    id: conversationId, title: "Search", createdAt: 100, updatedAt: 200,
    messages: [{ ...base, sources: [{ id: 1, title: "Source", url: "https://example.org/page", domain: "example.org" }], searchRetrievedAt: "2026-11-25T00:00:00.000Z" }],
  }] }).success, true);
  assert.equal(syncRequestSchema.safeParse({ conversations: [{
    id: conversationId, title: "Search", createdAt: 100, updatedAt: 200,
    messages: [{ ...base, sources: [{ id: 1, title: "Bad", url: "javascript:alert(1)", domain: "example.org" }] }],
  }] }).success, false);
});

test("clients cannot submit owner IDs or extra database columns", () => {
  const result = syncRequestSchema.safeParse({ projects: [{
    id: conversationId,
    user_id: "8fd93e57-9ec8-4dcf-a40d-7c134b832a64",
    name: "Injected owner",
    description: "",
    instructions: "",
    color: "jade",
    createdAt: 100,
    updatedAt: 100,
  }] });
  assert.equal(result.success, false);
});

test("sync schema rejects malformed IDs, oversized content and unsupported project colors", () => {
  assert.equal(syncRequestSchema.safeParse({ deletedConversationIds: ["../../other-user"] }).success, false);
  assert.equal(syncRequestSchema.safeParse({ saved: [{ id: conversationId, key: "k", kind: "response", title: "t", content: "x".repeat(200_001), createdAt: 1 }] }).success, false);
  assert.equal(syncRequestSchema.safeParse({ projects: [{ id: conversationId, name: "p", description: "", instructions: "", color: "rainbow", createdAt: 1, updatedAt: 1 }] }).success, false);
});

test("preferences accept only supported themes and bounded values", () => {
  assert.equal(userPreferencesSchema.safeParse({ theme: "dark", defaultModel: "", customInstructions: "", language: "ur", webSearch: false, saveHistory: true }).success, true);
  assert.equal(userPreferencesSchema.safeParse({ theme: "auto", defaultModel: "", customInstructions: "", language: "en", webSearch: false, saveHistory: true }).success, false);
});

test("Part 4 migration scopes exposed data policies to the current user", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0002_user_persistence.sql"), "utf8");
  for (const table of ["projects", "project_instructions", "user_preferences", "library_items"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
    assert.match(sql, new RegExp(`\\(select auth\\.uid\\(\\)\\) = user_id`, "i"));
  }
  assert.match(sql, /enforce_conversation_project_owner/i);
  assert.match(sql, /attachments\s+add column project_id uuid references public\.projects/i);
  assert.match(sql, /enforce_attachment_owner_links/i);
  assert.match(sql, /attachments: update own/i);
  assert.match(sql, /profiles: insert own/i);
  assert.doesNotMatch(sql, /create policy[^;]+using\s*\(\s*true\s*\)/i);
});

test("Part 5 migration deduplicates files, caps Storage size and preserves Library files after chat deletion", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0003_file_library.sql"), "utf8");
  assert.match(sql, /unique index attachments_user_sha256_idx/i);
  assert.match(sql, /20971520/);
  assert.match(sql, /attachments_conversation_id_fkey[\s\S]*on delete set null/i);
  assert.match(sql, /application\/zip/);
});

test("Part 9 migration keeps atomic rate-limit policies private and enforces them per authenticated user", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0004_shared_rate_limits.sql"), "utf8");
  for (const table of ["api_rate_limit_policies", "api_rate_limits"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
    assert.match(sql, new RegExp(`revoke all on public\\.api_rate_limit_policies, public\\.api_rate_limits from public, anon, authenticated`, "i"));
  }
  assert.match(sql, /auth\.uid\(\)/i);
  assert.match(sql, /on conflict \(user_id, scope\) do update/i);
  assert.match(sql, /grant execute on function public\.consume_api_rate_limit\(text\) to authenticated/i);
  assert.match(sql, /references auth\.users \(id\) on delete cascade/i);
  assert.doesNotMatch(sql, /create policy[^;]+using\s*\(\s*true\s*\)/i);
});
