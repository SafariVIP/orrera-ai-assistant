import assert from "node:assert/strict";
import { test } from "node:test";
import { mapGeminiError } from "./error-mapping";
import { createGeminiEventStream, type GeminiEventStreamInput } from "./stream-protocol";
import { readSseEvents } from "@/lib/chat/sse";

async function collect(stream: ReadableStream<Uint8Array>): Promise<unknown[]> {
  const events: unknown[] = [];
  for await (const event of readSseEvents(stream)) events.push(event);
  return events;
}

function input(overrides: Partial<GeminiEventStreamInput> = {}): GeminiEventStreamInput {
  return {
    model: "gemini-test",
    requestId: "request-test",
    signal: new AbortController().signal,
    generate: async () => ({
      async *[Symbol.asyncIterator]() {
        yield { text: "hello" };
        yield { text: " world", usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2 }, candidates: [{ finishReason: "STOP" }] };
      },
    }),
    mapError: mapGeminiError,
    ...overrides,
  };
}

test("streams real provider chunks incrementally and completes with usage", async () => {
  const events = await collect(createGeminiEventStream(input()));
  assert.deepEqual(events, [
    { type: "start", model: "gemini-test", requestId: "request-test" },
    { type: "text", text: "hello" },
    { type: "text", text: " world" },
    { type: "done", usage: { inputTokens: 4, outputTokens: 2 }, finishReason: "STOP" },
  ]);
});

test("empty provider output becomes an explicit error event", async () => {
  const events = await collect(
    createGeminiEventStream(input({ generate: async () => ({ async *[Symbol.asyncIterator]() {} }) })),
  );
  assert.deepEqual(events.at(-1), { type: "error", code: "EMPTY_RESPONSE", message: "The model returned an empty response." });
});

test("request cancellation aborts the provider and does not report a generation failure", async () => {
  const request = new AbortController();
  let providerSignal: AbortSignal | undefined;
  const stream = createGeminiEventStream(input({
    signal: request.signal,
    generate: async (signal) => {
      providerSignal = signal;
      return {
        async *[Symbol.asyncIterator]() {
          await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
          throw signal.reason;
        },
      };
    },
  }));
  const reader = stream.getReader();
  const first = await reader.read();
  assert.ok(first.value);
  request.abort(new DOMException("cancelled", "AbortError"));
  const rest = await reader.read();
  assert.equal(rest.done, true);
  assert.equal(providerSignal?.aborted, true);
  await reader.cancel();
});

test("request timeout maps to a safe timeout event", async () => {
  const stream = createGeminiEventStream(input({
    timeoutMs: 10,
    generate: async (signal) => ({
      async *[Symbol.asyncIterator]() {
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
        throw signal.reason;
      },
    }),
  }));
  const events = await collect(stream);
  assert.deepEqual(events.at(-1), {
    type: "error",
    code: "AI_TIMEOUT",
    message: "The AI service took too long to respond. Please try again.",
  });
});
