import "server-only";

import type { Content } from "@google/genai";
import { buildProviderSystemInstruction } from "@/lib/ai/instructions";
import { getGenAI } from "@/lib/ai/client";
import { toAppError } from "@/lib/ai/errors";
import { createGeminiEventStream, GEMINI_STREAM_TIMEOUT_MS } from "@/lib/ai/stream-protocol";
import type { ChatStreamEvent } from "@/lib/chat/events";
import { logger } from "@/lib/logger";
import type { ChatMessage } from "@/lib/validation/chat";

/** Events sent to the browser as Server-Sent Events (shared definition: src/lib/chat/events.ts). */
export type { ChatStreamEvent };

function toContents(messages: ChatMessage[]): Content[] {
  return messages.map((m) => ({ role: m.role, parts: [{ text: m.content }] }));
}

type StreamChatInput = {
  model: string;
  messages: ChatMessage[];
  systemInstruction?: string;
  requestId: string;
  signal: AbortSignal;
};

/**
 * Streams a real Gemini response as SSE. The API key and provider SDK stay on
 * the server, and errors after headers are sent use the shared SSE contract.
 */
export function streamChat(input: StreamChatInput): ReadableStream<Uint8Array> {
  return createGeminiEventStream({
    model: input.model,
    requestId: input.requestId,
    signal: input.signal,
    timeoutMs: GEMINI_STREAM_TIMEOUT_MS,
    generate: (signal) =>
      getGenAI().models.generateContentStream({
          model: input.model,
          contents: toContents(input.messages),
          config: {
            systemInstruction: buildProviderSystemInstruction(input.systemInstruction),
            abortSignal: signal,
          },
        }),
    mapError: (error) => {
      const appError = toAppError(error);
      logger.error("gemini_stream_failed", {
        requestId: input.requestId,
        model: input.model,
        code: appError.code,
        errorName: error instanceof Error ? error.name : "unknown",
      });
      return { code: appError.code, message: appError.message };
    },
  });
}
