import { z } from "zod";
import { GEMINI_MODEL_ID_PATTERN } from "@/lib/ai/model-config";

const modelId = z.string().regex(GEMINI_MODEL_ID_PATTERN, "must be a valid Gemini model ID");

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  GEMINI_API_KEY: z.string().trim().min(1).optional(),
  GEMINI_DEFAULT_MODEL: modelId.default("gemini-3.5-flash"),
  GEMINI_FAST_MODEL: modelId.default("gemini-3.5-flash-lite"),
  /** -1 = model default thinking, 0 = off, N = token budget. Unset = auto (off for short prompts). */
  GEMINI_THINKING_BUDGET: z.coerce.number().int().min(-1).max(24576).optional(),
  GROQ_API_KEY: z.string().trim().min(1).optional(),
  GROQ_CHAT_MODEL: z.string().trim().min(1).default("openai/gpt-oss-20b"),
  OPENROUTER_API_KEY: z.string().trim().min(1).optional(),
  OPENROUTER_CHAT_MODEL: z.string().trim().min(1).default("openrouter/free"),
  OPENCODE_API_KEY: z.string().trim().min(1).optional(),
  OPENCODE_CHAT_MODEL: z.string().trim().min(1).default("kimi-k3"),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;

export type GeminiCredential = { configured: false } | { configured: true; apiKey: string };

export function resolveGeminiCredential(value?: string): GeminiCredential {
  const apiKey = value?.trim();
  return apiKey ? { configured: true, apiKey } : { configured: false };
}

/** Parses server configuration without ever including secret values in errors. */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const parsed = serverSchema.safeParse({
    ...source,
    // Treat empty strings from local env files as "not set".
    GEMINI_API_KEY: source.GEMINI_API_KEY || undefined,
    GEMINI_THINKING_BUDGET: source.GEMINI_THINKING_BUDGET || undefined,
    GROQ_API_KEY: source.GROQ_API_KEY || undefined,
    OPENROUTER_API_KEY: source.OPENROUTER_API_KEY || undefined,
    OPENCODE_API_KEY: source.OPENCODE_API_KEY || undefined,
    SUPABASE_SECRET_KEY: source.SUPABASE_SECRET_KEY || undefined,
  });
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid server environment: ${names}. See .env.example.`);
  }
  return parsed.data;
}
