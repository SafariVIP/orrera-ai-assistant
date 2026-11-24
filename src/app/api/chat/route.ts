import type { NextRequest } from "next/server";
import { streamChat } from "@/lib/ai/chat-stream";
import { resolveModel } from "@/lib/ai/models";
import { authedRoute } from "@/lib/api/route";
import { AppError, errorResponse } from "@/lib/api/errors";
import { publicRoute } from "@/lib/api/public-route";
import { tryPublicEnv } from "@/lib/env/public";
import { serverEnv } from "@/lib/env/server";
import { chatRequestSchema, type ChatRequest } from "@/lib/validation/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Gemini streaming endpoint. Conversation state stays in the local client store.
 * Local development can use IP-limited guest chat without Supabase; production
 * keeps the existing authenticated route.
 */
const options = {
  body: chatRequestSchema,
  maxBodyBytes: 512_000,
  // Getter keeps env parsing lazy so `next build` works without secrets.
  get rateLimit() {
    return { name: "chat", max: serverEnv().RATE_LIMIT_CHAT_PER_MINUTE, windowMs: 60_000 };
  },
};

async function handleChat({ request, body, requestId }: { request: NextRequest; body: ChatRequest; requestId: string }) {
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
}

const authenticatedPost = authedRoute(options, handleChat);
const localGuestPost = publicRoute(options, handleChat);

export async function POST(request: NextRequest): Promise<Response> {
  if (tryPublicEnv()) return authenticatedPost(request);
  if (process.env.NODE_ENV !== "production") return localGuestPost(request);

  const requestId = crypto.randomUUID();
  return errorResponse(new AppError("CONFIGURATION", "Sign-in must be configured before chat is available."), requestId);
}
