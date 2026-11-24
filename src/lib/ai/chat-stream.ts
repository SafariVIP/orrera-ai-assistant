import "server-only";

import type { Content } from "@google/genai";
import { getGenAI } from "@/lib/ai/client";
import { toAppError } from "@/lib/ai/errors";
import { logger } from "@/lib/logger";
import type { ChatMessage } from "@/lib/validation/chat";

/** Events sent to the browser as Server-Sent Events. */
export type ChatStreamEvent =
  | { type: "start"; model: string; requestId: string }
  | { type: "text"; text: string }
  | { type: "done"; usage?: { inputTokens?: number; outputTokens?: number }; finishReason?: string }
  | { type: "error"; code: string; message: string };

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
 * Streams a Gemini response as SSE. Errors after the stream has started are
 * sent as an "error" event because HTTP headers were already sent.
 */
export function streamChat(input: StreamChatInput): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, event: ChatStreamEvent) =>
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      send(controller, { type: "start", model: input.model, requestId: input.requestId });
      try {
        const stream = await getGenAI().models.generateContentStream({
          model: input.model,
          contents: toContents(input.messages),
          config: {
            systemInstruction: input.systemInstruction,
            abortSignal: input.signal,
          },
        });

        let usage: { inputTokens?: number; outputTokens?: number } | undefined;
        let finishReason: string | undefined;
        for await (const chunk of stream) {
          const text = chunk.text;
          if (text) send(controller, { type: "text", text });
          if (chunk.usageMetadata) {
            usage = {
              inputTokens: chunk.usageMetadata.promptTokenCount,
              outputTokens: chunk.usageMetadata.candidatesTokenCount,
            };
          }
          finishReason = chunk.candidates?.[0]?.finishReason ?? finishReason;
        }
        send(controller, { type: "done", usage, finishReason });
      } catch (err) {
        const appError = toAppError(err);
        logger.error("gemini_stream_failed", {
          requestId: input.requestId,
          model: input.model,
          error: err instanceof Error ? err.message : String(err),
        });
        send(controller, { type: "error", code: appError.code, message: appError.message });
      } finally {
        controller.close();
      }
    },
  });
}
