import type { ChatStreamEvent } from "@/lib/chat/events";

type ProviderChunk = {
  text?: string | null;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } | null;
  candidates?: Array<{ finishReason?: string | null }> | null;
};

type StreamFailure = { code: string; message: string };

export type GeminiEventStreamInput = {
  model: string;
  requestId: string;
  signal: AbortSignal;
  timeoutMs?: number;
  generate: (signal: AbortSignal) => Promise<AsyncIterable<ProviderChunk>>;
  mapError: (error: unknown) => StreamFailure;
};

export const GEMINI_STREAM_TIMEOUT_MS = 50_000;

/** Converts real provider chunks into an abortable, timeout-bounded SSE response. */
export function createGeminiEventStream(input: GeminiEventStreamInput): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const localAbort = new AbortController();
  const timeoutAbort = new AbortController();
  const signal = AbortSignal.any([input.signal, localAbort.signal, timeoutAbort.signal]);
  const timeoutId = setTimeout(
    () => timeoutAbort.abort(new DOMException("The AI request timed out.", "TimeoutError")),
    input.timeoutMs ?? GEMINI_STREAM_TIMEOUT_MS,
  );
  let cancelled = false;

  const send = (controller: ReadableStreamDefaultController<Uint8Array>, event: ChatStreamEvent) => {
    if (cancelled || input.signal.aborted) return;
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  };

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      send(controller, { type: "start", model: input.model, requestId: input.requestId });
      let usage: { inputTokens?: number; outputTokens?: number } | undefined;
      let finishReason: string | undefined;
      let textLength = 0;

      try {
        const providerStream = await input.generate(signal);
        for await (const chunk of providerStream) {
          if (cancelled || input.signal.aborted) return;
          if (timeoutAbort.signal.aborted) throw timeoutAbort.signal.reason;

          if (typeof chunk.text === "string" && chunk.text.length > 0) {
            textLength += chunk.text.length;
            send(controller, { type: "text", text: chunk.text });
          }
          if (chunk.usageMetadata) {
            usage = {
              inputTokens: chunk.usageMetadata.promptTokenCount,
              outputTokens: chunk.usageMetadata.candidatesTokenCount,
            };
          }
          finishReason = chunk.candidates?.[0]?.finishReason ?? finishReason;
        }

        if (cancelled || input.signal.aborted) return;
        if (timeoutAbort.signal.aborted) throw timeoutAbort.signal.reason;
        if (textLength === 0) {
          send(controller, { type: "error", code: "EMPTY_RESPONSE", message: "The model returned an empty response." });
        } else {
          send(controller, { type: "done", usage, finishReason });
        }
      } catch (error) {
        if (!cancelled && !input.signal.aborted) {
          const failure = input.mapError(error);
          send(controller, { type: "error", code: failure.code, message: failure.message });
        }
      } finally {
        clearTimeout(timeoutId);
        if (!cancelled) controller.close();
      }
    },
    cancel(reason) {
      cancelled = true;
      clearTimeout(timeoutId);
      localAbort.abort(reason);
    },
  });
}
