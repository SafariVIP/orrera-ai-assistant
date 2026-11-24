import type { ChatStreamEvent } from "./events";
import type { HistoryMessage } from "./history";
import { readSseEvents } from "./sse";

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
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  endpoint?: string;
};

function isStreamEvent(value: unknown): value is ChatStreamEvent {
  if (typeof value !== "object" || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return type === "start" || type === "text" || type === "done" || type === "error";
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

  for await (const event of readSseEvents(res.body)) {
    if (isStreamEvent(event)) yield event;
  }
}
