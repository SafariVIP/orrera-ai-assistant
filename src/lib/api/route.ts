import "server-only";

import type { NextRequest } from "next/server";
import type { z } from "zod";
import { AppError, errorResponse } from "@/lib/api/errors";
import { limitAuthenticatedUser, type RateLimitScope } from "@/lib/api/rate-limit";
import { tryPublicEnv } from "@/lib/env/public";
import { logger } from "@/lib/logger";
import { createClient, getAuthUser, type AuthUser, type ServerSupabase } from "@/lib/supabase/server";

const DEFAULT_MAX_BODY_BYTES = 1_000_000;

/**
 * True when the request carries a verified signed-in user. Authentication is
 * optional, so callers use this to prefer per-account handling and otherwise
 * fall back to the guest path.
 */
export async function hasAuthenticatedUser(request: NextRequest): Promise<boolean> {
  if (!tryPublicEnv()) return false;
  try {
    const supabase = await createClient(request.signal);
    return (await getAuthUser(supabase)) !== null;
  } catch {
    return false;
  }
}

export type RouteContext<TBody> = {
  request: NextRequest;
  body: TBody;
  user: AuthUser;
  supabase: ServerSupabase;
  requestId: string;
};

type AuthedRouteOptions<TBody> = {
  /** Zod schema for the JSON body. Omit for routes without a body. */
  body?: z.ZodType<TBody>;
  maxBodyBytes?: number;
  rateLimit?: { name: RateLimitScope; max: number; windowMs: number };
};

/**
 * Wraps a Route Handler with the standard pipeline:
 * request id -> auth (verified JWT) -> rate limit -> body size -> Zod validation -> handler -> safe errors.
 */
export function authedRoute<TBody = undefined>(
  options: AuthedRouteOptions<TBody>,
  handler: (ctx: RouteContext<TBody>) => Promise<Response>,
) {
  return async function route(request: NextRequest): Promise<Response> {
    const requestId = crypto.randomUUID();
    try {
      const origin = request.headers.get("origin");
      if (origin && origin !== request.nextUrl.origin) {
        throw new AppError("FORBIDDEN", "This request is not allowed.");
      }
      const supabase = await createClient(request.signal);
      const user = await getAuthUser(supabase);
      if (!user) throw new AppError("UNAUTHORIZED", "Please sign in to continue.");

      if (options.rateLimit) {
        const { name } = options.rateLimit;
        const result = await limitAuthenticatedUser(supabase, name, user.id);
        if (!result.success) {
          const retryAfter = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
          throw new AppError("RATE_LIMITED", "Too many requests. Please wait a moment.", undefined, {
            "retry-after": String(retryAfter),
          });
        }
      }

      let body = undefined as TBody;
      if (options.body) {
        const maxBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
        const raw = await request.text();
        if (new TextEncoder().encode(raw).byteLength > maxBytes) {
          throw new AppError("PAYLOAD_TOO_LARGE", "The request is too large.");
        }
        let json: unknown;
        try {
          json = JSON.parse(raw);
        } catch {
          throw new AppError("BAD_REQUEST", "The request body must be valid JSON.");
        }
        const parsed = options.body.safeParse(json);
        if (!parsed.success) {
          throw new AppError(
            "VALIDATION_FAILED",
            "The request is invalid.",
            parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
          );
        }
        body = parsed.data;
      }

      const response = await handler({ request, body, user, supabase, requestId });
      response.headers.set("x-request-id", requestId);
      return response;
    } catch (err) {
      if (!(err instanceof AppError) || err.status >= 500) {
        logger.error("route_failed", {
          requestId,
          path: request.nextUrl.pathname,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return errorResponse(err, requestId);
    }
  };
}
