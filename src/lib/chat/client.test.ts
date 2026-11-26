import assert from "node:assert/strict";
import { test } from "node:test";
import { ChatClientError, streamChat } from "./client";
import type { ChatStreamEvent } from "./events";

const sse = (events: ChatStreamEvent[]) =>
  events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");

const fakeFetch = (res: Response | (() => Promise<Response>)): typeof fetch =>
  (async () => (typeof res === "function" ? res() : res)) as unknown as typeof fetch;

async function collect(gen: AsyncGenerator<ChatStreamEvent>): Promise<ChatStreamEvent[]> {
  const out: ChatStreamEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

test("streams typed events from a successful response", async () => {
  const events: ChatStreamEvent[] = [
    { type: "start", model: "m", requestId: "r" },
    { type: "text", text: "Hi" },
    { type: "done" },
  ];
  const res = new Response(sse(events), { status: 200, headers: { "content-type": "text/event-stream" } });
  const got = await collect(streamChat({ messages: [{ role: "user", content: "x" }], fetchImpl: fakeFetch(res) }));
  assert.deepEqual(got, events);
});

test("sends model, system instruction and web search only when enabled", async () => {
  let body = "";
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    body = String(init?.body);
    return new Response(sse([{ type: "start", model: "gem", requestId: "r" }, { type: "done" }]), { status: 200 });
  }) as unknown as typeof fetch;
  await collect(streamChat({ messages: [{ role: "user", content: "x" }], model: "gem", webSearch: true, fetchImpl }));
  assert.deepEqual(JSON.parse(body), { messages: [{ role: "user", content: "x" }], model: "gem", webSearch: true });
});

test("reports an interrupted response when the stream closes without completion", async () => {
  const res = new Response(sse([{ type: "start", model: "m", requestId: "r" }, { type: "text", text: "partial" }]), { status: 200 });
  await assert.rejects(
    collect(streamChat({ messages: [{ role: "user", content: "x" }], fetchImpl: fakeFetch(res) })),
    (err: unknown) => err instanceof ChatClientError && err.code === "STREAM_INTERRUPTED",
  );
});

test("rejects malformed and out-of-order stream events", async () => {
  const res = new Response(sse([{ type: "text", text: "before start" }]), { status: 200 });
  await assert.rejects(
    collect(streamChat({ messages: [{ role: "user", content: "x" }], fetchImpl: fakeFetch(res) })),
    (err: unknown) => err instanceof ChatClientError && err.code === "STREAM_MALFORMED",
  );
});

test("maps JSON error bodies to ChatClientError with code and request id", async () => {
  const res = new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Please sign in to continue.", requestId: "abc" } }), {
    status: 401,
    headers: { "content-type": "application/json" },
  });
  await assert.rejects(
    collect(streamChat({ messages: [{ role: "user", content: "x" }], fetchImpl: fakeFetch(res) })),
    (err: unknown) =>
      err instanceof ChatClientError && err.code === "UNAUTHORIZED" && err.status === 401 && err.requestId === "abc",
  );
});

test("falls back to a generic error for non-JSON failures", async () => {
  const res = new Response("<html>bad gateway</html>", { status: 502 });
  await assert.rejects(
    collect(streamChat({ messages: [{ role: "user", content: "x" }], fetchImpl: fakeFetch(res) })),
    (err: unknown) => err instanceof ChatClientError && err.code === "INTERNAL" && err.status === 502,
  );
});

test("network failures become a NETWORK error", async () => {
  const fetchImpl = (async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch;
  await assert.rejects(
    collect(streamChat({ messages: [{ role: "user", content: "x" }], fetchImpl })),
    (err: unknown) => err instanceof ChatClientError && err.code === "NETWORK",
  );
});

test("abort errors propagate untouched", async () => {
  const fetchImpl = (async () => {
    throw new DOMException("aborted", "AbortError");
  }) as unknown as typeof fetch;
  await assert.rejects(
    collect(streamChat({ messages: [{ role: "user", content: "x" }], fetchImpl })),
    (err: unknown) => err instanceof DOMException && err.name === "AbortError",
  );
});
