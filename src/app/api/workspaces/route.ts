import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, errorResponse } from "@/lib/api/errors";
import { authedRoute } from "@/lib/api/route";
import { publicRoute } from "@/lib/api/public-route";
import { resolveModel } from "@/lib/ai/models";
import { tryPublicEnv } from "@/lib/env/public";
import { WORKSPACE_IDS, generateWorkspaceResponse } from "@/lib/workspaces/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 100;

const bodySchema = z.object({
  workspace: z.enum(WORKSPACE_IDS),
  task: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(12_000),
  context: z.string().max(30_000).optional(),
  history: z.array(z.object({ role: z.enum(["user", "model"]), content: z.string().max(4_000) }).strict()).max(6).optional(),
  model: z.string().regex(/^[a-z][a-z0-9.-]{0,99}$/).optional(),
}).strict();

const options = {
  body: bodySchema,
  maxBodyBytes: 100_000,
  rateLimit: { name: "workspaces", max: 20, windowMs: 60_000 },
} as const;

async function handle({ request, body }: { request: NextRequest; body: z.infer<typeof bodySchema> }) {
  const answer = await generateWorkspaceResponse(body, resolveModel(body.model), request.signal);
  return Response.json({ answer, workspace: body.workspace, generatedAt: new Date().toISOString() });
}

const authenticatedPost = authedRoute(options, handle);
const localGuestPost = publicRoute(options, handle);

export async function POST(request: NextRequest): Promise<Response> {
  if (tryPublicEnv()) return authenticatedPost(request);
  if (process.env.NODE_ENV !== "production") return localGuestPost(request);
  return errorResponse(new AppError("CONFIGURATION", "Sign-in must be configured before AI workspaces are available."), crypto.randomUUID());
}
