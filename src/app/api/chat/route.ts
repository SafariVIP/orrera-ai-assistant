import { streamChat } from "@/lib/ai/chat-stream";
import { resolveModel } from "@/lib/ai/models";
import { authedRoute } from "@/lib/api/route";
import { serverEnv } from "@/lib/env/server";
import { chatRequestSchema } from "@/lib/validation/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Foundation streaming endpoint (no persistence yet; that is Part 2).
 * Auth, rate limiting, validation and model allowlisting run before any Gemini call.
 */
export const POST = authedRoute(
  {
    body: chatRequestSchema,
    maxBodyBytes: 512_000,
    // Getter keeps env parsing lazy so `next build` works without secrets.
    get rateLimit() {
      return { name: "chat", max: serverEnv().RATE_LIMIT_CHAT_PER_MINUTE, windowMs: 60_000 };
    },
  },
  async ({ request, body, requestId }) => {
    const stream = streamChat({
      model: resolveModel(body.model),
      messages: body.messages,
      systemInstruction: body.systemInstruction,
      requestId,
      signal: request.signal,
    });
    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
      },
    });
  },
);
