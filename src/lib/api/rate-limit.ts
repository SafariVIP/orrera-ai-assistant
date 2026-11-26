import "server-only";
import { AppError } from "@/lib/api/errors";
import { logger } from "@/lib/logger";
import type { ServerSupabase } from "@/lib/supabase/server";

export type RateLimitResult = { success: boolean; remaining: number; resetAt: number };
export const RATE_LIMIT_SCOPES = [
  "account-delete", "avatar-delete", "avatar-upload", "chat", "data-read", "data-write",
  "file-check", "file-delete", "file-download", "file-list", "file-upload", "live-token",
  "profile-write", "research", "workspaces",
] as const;
export type RateLimitScope = (typeof RATE_LIMIT_SCOPES)[number];

const FALLBACK_POLICY: Record<RateLimitScope, { max: number; windowMs: number }> = {
  "account-delete": { max: 2, windowMs: 60_000 },
  "avatar-delete": { max: 8, windowMs: 60_000 },
  "avatar-upload": { max: 8, windowMs: 60_000 },
  chat: { max: 20, windowMs: 60_000 },
  "data-read": { max: 120, windowMs: 60_000 },
  "data-write": { max: 120, windowMs: 60_000 },
  "file-check": { max: 120, windowMs: 60_000 },
  "file-delete": { max: 60, windowMs: 60_000 },
  "file-download": { max: 120, windowMs: 60_000 },
  "file-list": { max: 120, windowMs: 60_000 },
  "file-upload": { max: 30, windowMs: 60_000 },
  "live-token": { max: 5, windowMs: 60_000 },
  "profile-write": { max: 20, windowMs: 60_000 },
  research: { max: 5, windowMs: 60_000 },
  workspaces: { max: 20, windowMs: 60_000 },
};

export interface RateLimiter {
  /** Development-only public route limiter. Production user routes use Postgres. */
  limit(key: string, max: number, windowMs: number): Promise<RateLimitResult>;
}

/**
 * Fixed-window, in-process limiter. Good for development and a single
 * instance only. Replace with a shared store (Postgres function or Redis)
 * before running multiple instances or serverless at scale. See docs/ARCHITECTURE.md.
 */
class MemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  async limit(key: string, max: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    if (this.buckets.size > 10_000) this.sweep(now);
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      const resetAt = now + windowMs;
      this.buckets.set(key, { count: 1, resetAt });
      return { success: true, remaining: max - 1, resetAt };
    }
    bucket.count += 1;
    return {
      success: bucket.count <= max,
      remaining: Math.max(0, max - bucket.count),
      resetAt: bucket.resetAt,
    };
  }

  private sweep(now: number) {
    for (const [k, v] of this.buckets) if (v.resetAt <= now) this.buckets.delete(k);
  }
}

const globalForLimiter = globalThis as unknown as { __rateLimiter?: RateLimiter };
let missingMigrationWarningLogged = false;

export const rateLimiter: RateLimiter =
  globalForLimiter.__rateLimiter ?? (globalForLimiter.__rateLimiter = new MemoryRateLimiter());

/** Shared, atomic limiter for authenticated requests. Policies live in migration 0004. */
export async function limitAuthenticatedUser(
  supabase: ServerSupabase,
  scope: RateLimitScope,
  userId: string,
): Promise<RateLimitResult> {
  let response: Awaited<ReturnType<typeof supabase.rpc<"consume_api_rate_limit">>>;
  try {
    response = await supabase.rpc("consume_api_rate_limit", { p_scope: scope });
  } catch {
    throw new AppError("RATE_LIMIT_UNAVAILABLE", "Request protection is temporarily unavailable. Please try again shortly.");
  }
  const { data, error } = response;
  if (error && (error.code === "PGRST202" || error.code === "42883")) {
    // Keep existing deployments usable while migration 0004 is being applied.
    // This degraded fallback is process-local and must not replace the shared DB limiter.
    if (!missingMigrationWarningLogged) {
      logger.warn("rate_limit_migration_missing_fallback_enabled", { migration: "0004", scope });
      missingMigrationWarningLogged = true;
    }
    const policy = FALLBACK_POLICY[scope];
    return rateLimiter.limit(`missing-rate-limit-migration:${userId}:${scope}`, policy.max, policy.windowMs);
  }
  const result = Array.isArray(data) ? data[0] : null;
  const resetAt = result?.reset_at ? Date.parse(result.reset_at) : Number.NaN;
  if (error || !result || !Number.isFinite(resetAt) || typeof result.allowed !== "boolean" || typeof result.remaining !== "number") {
    throw new AppError("RATE_LIMIT_UNAVAILABLE", "Request protection is temporarily unavailable. Please try again shortly.");
  }
  return { success: result.allowed, remaining: result.remaining, resetAt };
}
