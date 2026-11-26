import "server-only";
import { parseServerEnv, type ServerEnv } from "@/lib/env/server-config";

export type { ServerEnv };

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  cached = parseServerEnv(process.env);
  return cached;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function isAIConfigured(): boolean {
  return ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "OPENCODE_API_KEY"]
    .some((name) => Boolean(process.env[name]?.trim()));
}
