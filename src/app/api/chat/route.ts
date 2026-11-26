import type { NextRequest } from "next/server";
import { streamChat } from "@/lib/ai/chat-stream";
import { resolveModel } from "@/lib/ai/models";
import { authedRoute } from "@/lib/api/route";
import { AppError, errorResponse } from "@/lib/api/errors";
import { publicRoute } from "@/lib/api/public-route";
import { tryPublicEnv } from "@/lib/env/public";
import { chatRequestSchema, type ChatRequest } from "@/lib/validation/chat";
import { resolveChatFiles } from "@/lib/files/gemini";
import type { ServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Gemini streaming endpoint. Conversation state stays in the local client store.
 * Local development can use IP-limited guest chat without Supabase; production
 * keeps the existing authenticated route.
 */
const options = {
  body: chatRequestSchema,
  maxBodyBytes: 512_000,
  rateLimit: { name: "chat", max: 20, windowMs: 60_000 },
} as const;

async function handleChat({ request, body, requestId, supabase }: { request: NextRequest; body: ChatRequest; requestId: string; supabase?: ServerSupabase }) {
  const hasAttachments = body.messages.some((message) => (message.attachmentIds?.length ?? 0) > 0);
  if (hasAttachments && !supabase) {
    throw new AppError("FILES_REQUIRE_AUTH", "Sign in to analyze uploaded files. Your files are kept in a private account library.");
  }
  const messages = supabase && hasAttachments
    ? await resolveChatFiles(body.messages, supabase, request.signal)
    : body.messages;
  const stream = streamChat({
    model: resolveModel(body.model),
    messages,
    systemInstruction: body.systemInstruction,
    requestId,
    signal: request.signal,
    webSearch: body.webSearch,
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
