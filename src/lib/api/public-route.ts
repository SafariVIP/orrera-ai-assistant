import "server-only";

import type { NextRequest } from "next/server";
import type { z } from "zod";
import { AppError, errorResponse } from "@/lib/api/errors";
import { guestAccessAllowed } from "@/lib/api/guest-policy";
import { getClientIdentifier } from "@/lib/api/client-identifier";
import { rateLimiter, type RateLimitScope } from "@/lib/api/rate-limit";
import { logger } from "@/lib/logger";

const DEFAULT_MAX_BODY_BYTES = 1_000_000;
/** All guests combined may make at most this many times one client's per-window allowance. */
const GUEST_SHARED_MULTIPLIER = 5;

export type PublicRouteContext<TBody> = { request: NextRequest; body: TBody; requestId: string };

type PublicRouteOptions<TBody> = {
  body?: z.ZodType<TBody>;
  maxBodyBytes?: number;
  rateLimit?: { name: RateLimitScope; max: number; windowMs: number };
};

/** Validates local guest requests and rate-limits them by client address. */
export function publicRoute<TBody = undefined>(
  options: PublicRouteOptions<TBody>,
  handler: (context: PublicRouteContext<TBody>) => Promise<Response>,
) {
  return async function route(request: NextRequest): Promise<Response> {
    const requestId = crypto.randomUUID();
    try {
      if (!guestAccessAllowed()) throw new AppError("UNAUTHORIZED", "Please sign in to continue.");
      if (options.rateLimit) {
        const { name, max, windowMs } = options.rateLimit;
        const key = `${name}:${getClientIdentifier(request.headers)}`;
        const result = await rateLimiter.limit(key, max, windowMs);
        // Client addresses come from headers a caller may be able to forge, so also cap all
        // guests together. Rotating fake IPs can then no longer exceed the shared ceiling.
        const shared = await rateLimiter.limit(`${name}:all-guests`, max * GUEST_SHARED_MULTIPLIER, windowMs);
        if (!result.success || !shared.success) {
          const resetAt = !result.success ? result.resetAt : shared.resetAt;
          const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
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
            parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
          );
        }
        body = parsed.data;
      }

      const response = await handler({ request, body, requestId });
      response.headers.set("x-request-id", requestId);
      return response;
    } catch (error) {
      if (!(error instanceof AppError) || error.status >= 500) {
        logger.error("public_route_failed", {
          requestId,
          path: request.nextUrl.pathname,
          errorName: error instanceof Error ? error.name : "unknown",
        });
      }
      return errorResponse(error, requestId);
    }
  };
}
