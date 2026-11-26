import type { NextRequest } from "next/server";
import { authedRoute, hasAuthenticatedUser } from "@/lib/api/route";
import { publicRoute } from "@/lib/api/public-route";
import { resolveModel } from "@/lib/ai/models";
import { streamResearch } from "@/lib/web/research";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 240;

const bodySchema = z.object({
  objective: z.string().trim().min(12).max(2_000),
  model: z.string().regex(/^[a-z][a-z0-9.-]{0,99}$/).optional(),
}).strict();

const options = {
  body: bodySchema,
  maxBodyBytes: 8_000,
  rateLimit: { name: "research", max: 5, windowMs: 60_000 },
} as const;

async function handleResearch({ request, body, requestId }: { request: NextRequest; body: z.infer<typeof bodySchema>; requestId: string }) {
  const stream = streamResearch({ model: resolveModel(body.model), objective: body.objective, requestId, signal: request.signal });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}

const authenticatedPost = authedRoute(options, handleResearch);
const localGuestPost = publicRoute(options, handleResearch);

export async function POST(request: NextRequest): Promise<Response> {
  if (await hasAuthenticatedUser(request)) return authenticatedPost(request);
  return localGuestPost(request);
}
