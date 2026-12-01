import "server-only";

import type { Content, Part } from "@google/genai";
import { resolveModelCandidates } from "@/lib/ai/models";
import { generateWithProviderFallback } from "@/lib/ai/provider-fallback";
import { BRAND } from "@/config/brand";
import { toAppError } from "@/lib/ai/errors";
import { createGeminiEventStream, GEMINI_STREAM_TIMEOUT_MS } from "@/lib/ai/stream-protocol";
import type { ChatStreamEvent } from "@/lib/chat/events";
import { logger } from "@/lib/logger";
import type { ChatMessage } from "@/lib/validation/chat";
import { googleSearchAnswer } from "@/lib/web/grounding";

/** Events sent to the browser as Server-Sent Events (shared definition: src/lib/chat/events.ts). */
export type { ChatStreamEvent };

export type ResolvedChatMessage = ChatMessage & { fileParts?: Part[] };

function toContents(messages: ResolvedChatMessage[]): Content[] {
  return messages.map((m) => ({
    role: m.role,
    parts: [...(m.content ? [{ text: m.content }] : []), ...(m.fileParts ?? [])],
  }));
}

type StreamChatInput = {
  model: string;
  messages: ResolvedChatMessage[];
  systemInstruction?: string;
  requestId: string;
  signal: AbortSignal;
  webSearch?: boolean;
};

/**
 * Streams Orrera responses as SSE. Provider credentials stay on the server.
 */
export function streamChat(input: StreamChatInput): ReadableStream<Uint8Array> {
  if (input.webSearch) return streamGroundedChat(input);
  return createGeminiEventStream({
    model: BRAND.modelName,
    requestId: input.requestId,
    signal: input.signal,
    timeoutMs: GEMINI_STREAM_TIMEOUT_MS,
    generate: (signal) => generateWithProviderFallback({
      model: input.model,
      // Try the selected model first, then the other configured Gemini model(s), before other providers.
      models: resolveModelCandidates(input.model),
      messages: input.messages,
      systemInstruction: input.systemInstruction,
      signal,
    }),
    mapError: (error) => {
      const appError = toAppError(error);
      logger.error("orrera_stream_failed", {
        requestId: input.requestId,
        model: input.model,
        code: appError.code,
        errorName: error instanceof Error ? error.name : "unknown",
      });
      return { code: appError.code, message: appError.message };
    },
  });
}

function streamGroundedChat(input: StreamChatInput): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const localAbort = new AbortController();
  const timeoutAbort = new AbortController();
  const signal = AbortSignal.any([input.signal, localAbort.signal, timeoutAbort.signal]);
  const timeoutId = setTimeout(() => timeoutAbort.abort(new DOMException("The web search request timed out.", "TimeoutError")), 115_000);
  let cancelled = false;
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, event: ChatStreamEvent) => {
    if (!cancelled && !input.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  };
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      send(controller, { type: "start", model: input.model, requestId: input.requestId });
      try {
        const result = await googleSearchAnswer({ model: input.model, contents: toContents(input.messages), systemInstruction: input.systemInstruction, signal });
        if (cancelled || input.signal.aborted) return;
        if (timeoutAbort.signal.aborted) throw timeoutAbort.signal.reason;
        send(controller, { type: "text", text: result.text });
        send(controller, {
          type: "sources",
          sources: result.sources,
          queries: result.queries,
          retrievedAt: new Date().toISOString(),
          ...(result.suggestionsHtml ? { suggestionsHtml: result.suggestionsHtml } : {}),
        });
        send(controller, { type: "done" });
      } catch (error) {
        if (!cancelled && !input.signal.aborted) {
          const mapped = error instanceof DOMException && error.name === "TimeoutError"
            ? { code: "AI_TIMEOUT", message: "Web search took too long. Try again with a narrower question." }
            : toAppError(error);
          logger.error("gemini_grounded_search_failed", { requestId: input.requestId, model: input.model, code: mapped.code });
          send(controller, { type: "error", code: mapped.code, message: mapped.message });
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
