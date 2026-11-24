/**
 * Server-Sent Events sent by POST /api/chat. Lives in a client-safe module so
 * both the route (server) and the browser client share one definition.
 */
export type ChatStreamEvent =
  | { type: "start"; model: string; requestId: string }
  | { type: "text"; text: string }
  | { type: "done"; usage?: { inputTokens?: number; outputTokens?: number }; finishReason?: string }
  | { type: "error"; code: string; message: string };
