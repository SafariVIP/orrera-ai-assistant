import "server-only";

import type { NextRequest } from "next/server";
import { AppError } from "@/lib/api/errors";
import { limitAuthenticatedUser, type RateLimitScope } from "@/lib/api/rate-limit";
import { getGenAI } from "@/lib/ai/client";
import { logger } from "@/lib/logger";
import { createClient, getAuthUser, type ServerSupabase } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

export type AttachmentRow = Database["public"]["Tables"]["attachments"]["Row"];

export async function requireFileRequest(request: NextRequest, limitName: RateLimitScope) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) throw new AppError("FORBIDDEN", "This request is not allowed.");
  const supabase = await createClient(request.signal);
  const user = await getAuthUser(supabase);
  if (!user) throw new AppError("UNAUTHORIZED", "Sign in to access your private files.");
  const result = await limitAuthenticatedUser(supabase, limitName, user.id);
  if (!result.success) throw new AppError("RATE_LIMITED", "You're making file requests too quickly. Wait a moment and try again.");
  return { supabase, user };
}

export async function readOwnedAttachment(supabase: ServerSupabase, id: string) {
  const { data, error } = await supabase.from("attachments").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError("NOT_FOUND", "This file is no longer available in your library.");
  return data;
}

export async function deleteGeminiReference(uri: string | null) {
  if (!uri) return;
  const match = uri.match(/\/files\/([a-z0-9-]+)(?:$|\?)/i);
  if (!match?.[1]) return;
  try {
    await getGenAI().files.delete({ name: `files/${match[1]}` });
  } catch (error) {
    // Gemini files expire automatically. Failure here should not prevent the
    // user's durable private copy from being removed.
    logger.warn("gemini_file_cleanup_failed", { errorName: error instanceof Error ? error.name : "unknown" });
  }
}
