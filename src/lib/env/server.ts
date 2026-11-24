import "server-only";
import { z } from "zod";

/**
 * Server-only environment. Importing this module from a Client Component
 * fails the build (via "server-only"), so secrets cannot leak to the browser.
 * Parsed lazily so `next build` and the health check work before keys exist.
 */
const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  GEMINI_DEFAULT_MODEL: z.string().min(1).default("gemini-3.8-flash"),
  GEMINI_FAST_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  RATE_LIMIT_CHAT_PER_MINUTE: z.coerce.number().int().positive().default(20),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverSchema.safeParse({
    ...process.env,
    // Treat empty strings from .env files as "not set".
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || undefined,
  });
  if (!parsed.success) {
    // Report variable names only, never values.
    const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid server environment: ${names}. See .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}
