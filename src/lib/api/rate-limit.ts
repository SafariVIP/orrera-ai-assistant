import "server-only";

export type RateLimitResult = { success: boolean; remaining: number; resetAt: number };

export interface RateLimiter {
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

export const rateLimiter: RateLimiter =
  globalForLimiter.__rateLimiter ?? (globalForLimiter.__rateLimiter = new MemoryRateLimiter());
