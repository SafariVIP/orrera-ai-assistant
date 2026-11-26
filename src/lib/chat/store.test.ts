import assert from "node:assert/strict";
import { test } from "node:test";
import { ChatClientError, type StreamChatParams } from "./client";
import type { ChatStreamEvent } from "./events";
import { createChatStore, parsePersisted } from "./store";

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

type Script = (params: StreamChatParams) => AsyncGenerator<ChatStreamEvent, void, undefined>;

function setup(script: Script = async function* () { yield { type: "done" }; }, storage = new MemoryStorage()) {
  let t = 1_000;
  let n = 0;
  const calls: StreamChatParams[] = [];
  const store = createChatStore({
    storage,
    now: () => (t += 10),
    id: () => `id-${++n}`,
    stream: (params) => {
      calls.push(params);
      return script(params);
    },
  });
  store.init();
  return { store, storage, calls };
}

const reply = (...chunks: string[]): Script =>
  async function* () {
    yield { type: "start", model: "gem-test", requestId: "req" };
    for (const text of chunks) yield { type: "text", text };
    yield { type: "done" };
  };

test("init marks the store ready with empty data", () => {
  const { store } = setup();
  assert.equal(store.getState().ready, true);
  assert.deepEqual(store.getState().conversations, []);
  assert.equal(store.getServerState().ready, false);
});

test("send creates a titled conversation, streams the reply and finishes", async () => {
  const { store, calls } = setup(reply("Hello", ", world"));
  const out = store.send({ text: "  Say hello to the world  ", model: "gem", backend: "ready", systemInstruction: "Be brief." });
  assert.ok(out.ok);
  await out.done;

  const conv = store.getState().conversations[0];
  assert.ok(conv);
  assert.equal(conv.id, out.conversationId);
  assert.equal(conv.title, "Say hello to the world");
  assert.equal(conv.messages.length, 2);
  assert.equal(conv.messages[0]?.text, "Say hello to the world");
  const assistant = conv.messages[1];
  assert.equal(assistant?.text, "Hello, world");
  assert.equal(assistant?.status, "done");
  assert.equal(assistant?.model, "gem-test");

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]?.messages, [{ role: "user", content: "Say hello to the world" }]);
  assert.equal(calls[0]?.systemInstruction, "Be brief.");
  assert.equal(calls[0]?.model, "gem");
});

test("search messages keep grounding citations and only keep search suggestions in live memory", async () => {
  const { store, storage, calls } = setup(async function* () {
    yield { type: "start", model: "gem-test", requestId: "req" };
    yield { type: "text", text: "Current answer [1](https://example.org/source)" };
    yield { type: "sources", sources: [{ id: 1, title: "Official source", url: "https://example.org/source", domain: "example.org" }], queries: ["current information"], retrievedAt: "2026-11-25T00:00:00.000Z", suggestionsHtml: "transient Google search suggestions" };
    yield { type: "done" };
  });
  const out = store.send({ text: "What is current?", webSearch: true, backend: "ready" });
  assert.ok(out.ok);
  await out.done;
  const assistant = store.getState().conversations[0]?.messages[1];
  assert.equal(assistant?.webSearch, true);
  assert.equal(assistant?.sources?.[0]?.url, "https://example.org/source");
  assert.deepEqual(assistant?.searchQueries, ["current information"]);
  assert.equal(assistant?.searchSuggestionsHtml, "transient Google search suggestions");
  assert.equal(calls[0]?.webSearch, true);
  const saved = [...storage.data.values()].join("\n");
  assert.match(saved, /example\.org\/source/);
  assert.doesNotMatch(saved, /transient Google search suggestions/);
});

test("follow-up messages include the earlier turns", async () => {
  const { store, calls } = setup(reply("ok"));
  const first = store.send({ text: "one", backend: "ready" });
  assert.ok(first.ok);
  await first.done;
  const second = store.send({ conversationId: first.conversationId, text: "two", backend: "ready" });
  assert.ok(second.ok);
  await second.done;
  assert.deepEqual(calls[1]?.messages, [
    { role: "user", content: "one" },
    { role: "model", content: "ok" },
    { role: "user", content: "two" },
  ]);
  assert.equal(store.getState().conversations.length, 1);
});

test("rejects empty, oversized, busy and unknown-conversation sends", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const { store } = setup(async function* () {
    yield { type: "text", text: "x" };
    await gate;
    yield { type: "done" };
  });
  assert.deepEqual(store.send({ text: "   ", backend: "ready" }), { ok: false, reason: "empty" });
  assert.deepEqual(store.send({ text: "x".repeat(32_001), backend: "ready" }), { ok: false, reason: "too_long" });
  assert.deepEqual(store.send({ conversationId: "nope", text: "hi", backend: "ready" }), { ok: false, reason: "not_found" });

  const first = store.send({ text: "hi", backend: "ready" });
  assert.ok(first.ok);
  assert.equal(store.isStreaming(first.conversationId), true);
  assert.deepEqual(store.send({ conversationId: first.conversationId, text: "again", backend: "ready" }), {
    ok: false,
    reason: "busy",
  });
  release();
  await first.done;
  assert.equal(store.isStreaming(first.conversationId), false);
});

test("an error event keeps partial text and records the code", async () => {
  const { store } = setup(async function* () {
    yield { type: "text", text: "partial" };
    yield { type: "error", code: "AI_QUOTA", message: "The AI service is busy. Please try again shortly." };
  });
  const out = store.send({ text: "q", backend: "ready" });
  assert.ok(out.ok);
  await out.done;
  const m = store.getState().conversations[0]?.messages[1];
  assert.equal(m?.status, "error");
  assert.equal(m?.text, "partial");
  assert.equal(m?.error?.code, "AI_QUOTA");
});

test("HTTP-level failures surface their code (e.g. signed out)", async () => {
  const { store } = setup(async function* () {
    throw new ChatClientError("UNAUTHORIZED", "Please sign in to continue.", 401);
  });
  const out = store.send({ text: "q", backend: "ready" });
  assert.ok(out.ok);
  await out.done;
  const m = store.getState().conversations[0]?.messages[1];
  assert.equal(m?.status, "error");
  assert.equal(m?.error?.code, "UNAUTHORIZED");
});

test("an empty model response is reported, not shown as success", async () => {
  const { store } = setup();
  const out = store.send({ text: "q", backend: "ready" });
  assert.ok(out.ok);
  await out.done;
  const m = store.getState().conversations[0]?.messages[1];
  assert.equal(m?.status, "error");
  assert.equal(m?.error?.code, "EMPTY_RESPONSE");
});

test("unavailable backend fails immediately without calling the network", async () => {
  const { store, calls } = setup();
  const out = store.send({ text: "q", backend: "unavailable" });
  assert.ok(out.ok);
  await out.done;
  assert.equal(calls.length, 0);
  assert.equal(store.getState().conversations[0]?.messages[1]?.error?.code, "PREVIEW_MODE");
});

test("stop aborts the stream and keeps what was received", async () => {
  const { store } = setup(async function* (params) {
    yield { type: "text", text: "Hel" };
    await new Promise<never>((_, reject) => {
      params.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
  });
  const out = store.send({ text: "q", backend: "ready" });
  assert.ok(out.ok);
  await new Promise((r) => setTimeout(r, 10));
  store.stop(out.conversationId);
  await out.done;
  const m = store.getState().conversations[0]?.messages[1];
  assert.equal(m?.status, "stopped");
  assert.equal(m?.text, "Hel");
});

test("regenerate replaces the last assistant reply (also after a failure)", async () => {
  let attempt = 0;
  const { store, calls } = setup(async function* () {
    attempt++;
    if (attempt === 1) throw new ChatClientError("AI_UNAVAILABLE", "The AI service is temporarily unavailable.", 503);
    yield { type: "text", text: "second try" };
    yield { type: "done" };
  });
  const first = store.send({ text: "q", backend: "ready" });
  assert.ok(first.ok);
  await first.done;
  assert.equal(store.getState().conversations[0]?.messages[1]?.status, "error");

  const again = store.regenerate(first.conversationId, { backend: "ready" });
  assert.ok(again.ok);
  await again.done;
  const messages = store.getState().conversations[0]?.messages ?? [];
  assert.equal(messages.length, 2);
  assert.equal(messages[1]?.text, "second try");
  assert.equal(messages[1]?.status, "done");
  assert.deepEqual(calls[1]?.messages, [{ role: "user", content: "q" }]);
});

test("data persists across store instances and stale streaming messages become stopped", async () => {
  const storage = new MemoryStorage();
  const a = setup(reply("saved reply"), storage);
  const out = a.store.send({ text: "remember me", backend: "ready" });
  assert.ok(out.ok);
  await out.done;
  a.store.flush();

  const b = setup(undefined, storage);
  assert.equal(b.store.getState().conversations[0]?.title, "remember me");
  assert.equal(b.store.getState().conversations[0]?.messages[1]?.text, "saved reply");

  const raw = JSON.parse(storage.getItem("assistant:data:v1") ?? "{}");
  raw.conversations[0].messages[1].status = "streaming";
  const parsed = parsePersisted(JSON.stringify(raw));
  assert.equal(parsed?.conversations[0]?.messages[1]?.status, "stopped");
});

test("corrupt or foreign storage is ignored safely", () => {
  assert.equal(parsePersisted("{not json"), null);
  assert.equal(parsePersisted(JSON.stringify({ version: 2 })), null);
  const parsed = parsePersisted(JSON.stringify({ version: 1, conversations: [{ nope: true }, { id: "x", messages: [{ role: "robot" }] }], projects: "bad" }));
  assert.equal(parsed?.conversations.length, 1);
  assert.equal(parsed?.conversations[0]?.messages.length, 0);
  assert.deepEqual(parsed?.projects, []);
});

test("rename, pin and delete conversations", async () => {
  const { store } = setup(reply("a"));
  const out = store.send({ text: "hello there", backend: "ready" });
  assert.ok(out.ok);
  await out.done;
  const id = out.conversationId;

  store.renameConversation(id, "  A   better   title ");
  assert.equal(store.getConversation(id)?.title, "A better title");
  store.renameConversation(id, "   ");
  assert.equal(store.getConversation(id)?.title, "A better title");

  store.togglePin(id);
  assert.equal(store.getConversation(id)?.pinned, true);
  store.togglePin(id);
  assert.equal(store.getConversation(id)?.pinned, undefined);

  store.deleteConversation(id);
  assert.equal(store.getConversation(id), undefined);
});

test("projects: create, update, delete (chats leave the project, not the app)", async () => {
  const { store } = setup(reply("a"));
  const project = store.createProject({ name: "  Launch  ", description: "d", instructions: "Be brief", color: "amber" });
  assert.equal(project.name, "Launch");
  const out = store.send({ text: "in project", backend: "ready", projectId: project.id });
  assert.ok(out.ok);
  await out.done;
  assert.equal(store.getConversation(out.conversationId)?.projectId, project.id);

  store.updateProject(project.id, { name: "Launch 2", instructions: "Be very brief" });
  assert.equal(store.getState().projects[0]?.name, "Launch 2");
  assert.equal(store.getState().projects[0]?.instructions, "Be very brief");

  store.deleteProject(project.id);
  assert.equal(store.getState().projects.length, 0);
  assert.equal(store.getConversation(out.conversationId)?.projectId, undefined);
});

test("toggleSaved adds, then removes, by key", () => {
  const { store } = setup();
  const item = { key: "response:m1", kind: "response" as const, title: "T", content: "C" };
  assert.equal(store.toggleSaved(item), true);
  assert.equal(store.getState().saved.length, 1);
  assert.equal(store.toggleSaved(item), false);
  assert.equal(store.getState().saved.length, 0);
});

test("sample data seeds once, can be cleared, and does not return after deleteAll", () => {
  const storage = new MemoryStorage();
  const make = () => {
    const store = createChatStore({ storage, now: () => 5_000_000_000, id: () => "x" });
    store.init({ seedSamples: true });
    return store;
  };
  const a = make();
  assert.ok(a.getState().conversations.length >= 5);
  assert.ok(a.getState().conversations.every((c) => c.sample));
  assert.equal(a.hasSamples(), true);
  a.clearSamples();
  assert.equal(a.hasSamples(), false);
  assert.equal(a.getState().conversations.length, 0);
  a.flush();

  const b = make();
  assert.equal(b.getState().conversations.length, 0, "must not reseed after the first run");
});

test("subscribers are notified and can unsubscribe", async () => {
  const { store } = setup(reply("a"));
  let calls = 0;
  const off = store.subscribe(() => calls++);
  const out = store.send({ text: "q", backend: "ready" });
  assert.ok(out.ok);
  await out.done;
  assert.ok(calls >= 3);
  off();
  const before = calls;
  store.createProject({ name: "p" });
  assert.equal(calls, before);
});

test("exportJson contains the user's data", async () => {
  const { store } = setup(reply("a"));
  const out = store.send({ text: "export me", backend: "ready" });
  assert.ok(out.ok);
  await out.done;
  const parsed = JSON.parse(store.exportJson());
  assert.equal(parsed.conversations[0].title, "export me");
  assert.ok(typeof parsed.exportedAt === "string");
});
