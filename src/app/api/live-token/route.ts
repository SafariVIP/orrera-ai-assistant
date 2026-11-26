import type { NextRequest } from "next/server";
import type { CreateAuthTokenConfig } from "@google/genai";
import { getLiveGenAI } from "@/lib/ai/client";
import { AppError, errorResponse } from "@/lib/api/errors";
import { authedRoute } from "@/lib/api/route";
import { publicRoute } from "@/lib/api/public-route";
import { tryPublicEnv } from "@/lib/env/public";
import { LIVE_MODEL, LIVE_VOICES, createLiveConfig } from "@/lib/voice/live-config";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  sessionHandle: z.string().trim().min(1).max(2_048).optional(),
  voiceName: z.enum(LIVE_VOICES).default("Kore"),
}).strict();

const options = {
  body: requestSchema,
  maxBodyBytes: 4_096,
  rateLimit: { name: "live-token", max: 5, windowMs: 60_000 },
} as const;

async function createToken(voiceName: (typeof LIVE_VOICES)[number], sessionHandle?: string) {
  const config: CreateAuthTokenConfig = {
    uses: 1,
    expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
    newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
    liveConnectConstraints: {
      model: LIVE_MODEL,
      config: createLiveConfig(sessionHandle, voiceName),
    },
  };

  try {
    const token = await getLiveGenAI().authTokens.create({ config });
    if (!token.name) throw new Error("Orrera did not return a Live voice token.");
    return Response.json({ token: token.name, model: LIVE_MODEL, config: createLiveConfig(sessionHandle, voiceName) }, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("AI_UNAVAILABLE", "Orrera Live voice could not start. Check your account configuration and try again.");
  }
}

const authenticatedPost = authedRoute(options, async ({ body }) => createToken(body.voiceName, body.sessionHandle));
const localGuestPost = publicRoute(options, async ({ body }) => createToken(body.voiceName, body.sessionHandle));

export async function POST(request: NextRequest): Promise<Response> {
  if (tryPublicEnv()) return authenticatedPost(request);
  if (process.env.NODE_ENV !== "production") return localGuestPost(request);
  const requestId = crypto.randomUUID();
  return errorResponse(new AppError("CONFIGURATION", "Sign-in must be configured before Live voice is available."), requestId);
}
