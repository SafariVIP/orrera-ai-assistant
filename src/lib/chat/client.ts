import type { ChatStreamEvent } from "./events";
import type { HistoryMessage } from "./history";
import { readSseEvents } from "./sse";
import { normalizeWebSources } from "@/lib/web/types";

/** Error with a stable `code` the UI maps to friendly copy. Codes mirror ErrorCode on the server, plus client-side ones. */
export class ChatClientError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ChatClientError";
  }
}

export type StreamChatParams = {
  messages: HistoryMessage[];
  model?: string;
  systemInstruction?: string;
  webSearch?: boolean;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  endpoint?: string;
};

function parseStreamEvent(value: unknown): ChatStreamEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const event = value as Record<string, unknown>;
  if (event.type === "start" && typeof event.model === "string" && typeof event.requestId === "string") {
    return { type: "start", model: event.model, requestId: event.requestId };
  }
  if (event.type === "text" && typeof event.text === "string") return { type: "text", text: event.text };
  if (event.type === "sources" && typeof event.retrievedAt === "string") {
    return {
      type: "sources",
      sources: normalizeWebSources(event.sources),
      queries: Array.isArray(event.queries) ? event.queries.filter((query): query is string => typeof query === "string").slice(0, 5) : [],
      retrievedAt: event.retrievedAt,
      ...(typeof event.suggestionsHtml === "string" ? { suggestionsHtml: event.suggestionsHtml.slice(0, 40_000) } : {}),
    };
  }
  if (event.type === "error" && typeof event.code === "string" && typeof event.message === "string") {
    return { type: "error", code: event.code, message: event.message };
  }
  if (event.type === "done") {
    return {
      type: "done",
      ...(typeof event.finishReason === "string" ? { finishReason: event.finishReason } : {}),
      ...(typeof event.usage === "object" && event.usage !== null ? { usage: event.usage as { inputTokens?: number; outputTokens?: number } } : {}),
    };
  }
  return null;
}

async function readError(res: Response): Promise<ChatClientError> {
  let code = "INTERNAL";
  let message = "Something went wrong. Please try again.";
  let requestId = res.headers.get("x-request-id") ?? undefined;
  try {
    const json = (await res.json()) as { error?: { code?: string; message?: string; requestId?: string } };
    if (json.error?.code) code = json.error.code;
    if (json.error?.message) message = json.error.message;
    requestId = json.error?.requestId ?? requestId;
  } catch {
    // Non-JSON error body (proxy page, HTML 404, ...). Keep the generic message.
  }
  if (res.status === 404 && code === "INTERNAL") code = "NOT_FOUND";
  return new ChatClientError(code, message, res.status, requestId);
}

/**
 * Streams a reply from POST /api/chat.
 * Throws ChatClientError for HTTP-level failures; stream-level failures arrive
 * as an `error` event. AbortError from `signal` propagates unchanged.
 */
export async function* streamChat(params: StreamChatParams): AsyncGenerator<ChatStreamEvent, void, undefined> {
  const doFetch = params.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(params.endpoint ?? "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream" },
      body: JSON.stringify({
        messages: params.messages,
        ...(params.model ? { model: params.model } : {}),
        ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
        ...(params.webSearch ? { webSearch: true } : {}),
      }),
      signal: params.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new ChatClientError("NETWORK", "Can't reach the server. Check your connection and try again.");
  }

  if (!res.ok) throw await readError(res);
  if (!res.body) throw new ChatClientError("INTERNAL", "The server returned an empty response.");

  let started = false;
  let completed = false;
  try {
    for await (const raw of readSseEvents(res.body)) {
      const event = parseStreamEvent(raw);
      if (!event) {
        const type = typeof raw === "object" && raw !== null ? (raw as { type?: unknown }).type : undefined;
        if (type === "start" || type === "text" || type === "done" || type === "error") {
          throw new ChatClientError("STREAM_MALFORMED", "The server returned a malformed response. Please retry.");
        }
        continue;
      }
      if (event.type === "start") {
        if (started || completed) throw new ChatClientError("STREAM_MALFORMED", "The server returned a malformed response. Please retry.");
        started = true;
      } else if (!started || completed) {
        throw new ChatClientError("STREAM_MALFORMED", "The server returned a malformed response. Please retry.");
      }

      if (event.type === "done" || event.type === "error") completed = true;
      yield event;
      if (completed) break;
    }
  } catch (error) {
    if (error instanceof ChatClientError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new ChatClientError("NETWORK", "The connection was interrupted. Check your connection and try again.");
  }

  if (!completed) throw new ChatClientError("STREAM_INTERRUPTED", "The AI response ended unexpectedly. Please retry.");
}
