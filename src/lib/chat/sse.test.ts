import assert from "node:assert/strict";
import { test } from "node:test";
import { readSseEvents } from "./sse";

const enc = new TextEncoder();

function streamOf(chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === "string" ? enc.encode(chunk) : chunk);
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<unknown[]> {
  const out: unknown[] = [];
  for await (const e of readSseEvents(stream)) out.push(e);
  return out;
}

test("parses events split at arbitrary chunk boundaries", async () => {
  const payload = 'data: {"type":"start","model":"m"}\n\ndata: {"type":"text","text":"Hel"}\n\ndata: {"type":"text","text":"lo"}\n\n';
  const chunks: string[] = [];
  for (let i = 0; i < payload.length; i += 7) chunks.push(payload.slice(i, i + 7));
  const events = await collect(streamOf(chunks));
  assert.deepEqual(events, [
    { type: "start", model: "m" },
    { type: "text", text: "Hel" },
    { type: "text", text: "lo" },
  ]);
});

test("handles CRLF separators and multi-line data", async () => {
  const events = await collect(streamOf(['data: {"a":\r\ndata: 1}\r\n\r\ndata: {"b":2}\r\n\r\n']));
  assert.deepEqual(events, [{ a: 1 }, { b: 2 }]);
});

test("does not split a multi-byte character across chunks", async () => {
  const bytes = enc.encode('data: {"type":"text","text":"héllo 👋"}\n\n');
  const cut = bytes.indexOf(0xf0) + 2; // inside the 4-byte emoji
  const events = await collect(streamOf([bytes.slice(0, cut), bytes.slice(cut)]));
  assert.deepEqual(events, [{ type: "text", text: "héllo 👋" }]);
});

test("ignores comments, unknown fields and malformed json", async () => {
  const events = await collect(
    streamOf([": keep-alive\n\nevent: ping\nid: 1\n\ndata: not json\n\ndata: {\"ok\":true}\n\n"]),
  );
  assert.deepEqual(events, [{ ok: true }]);
});

test("flushes a final event without a trailing blank line", async () => {
  const events = await collect(streamOf(['data: {"type":"done"}']));
  assert.deepEqual(events, [{ type: "done" }]);
});
