import type { ErrorCode } from "@/lib/api/errors";

export type SafeGeminiError = { code: ErrorCode; message: string };

/** Reduces provider and transport failures to messages safe for the browser. */
export function mapGeminiError(error: unknown): SafeGeminiError {
  const record = typeof error === "object" && error !== null ? (error as Record<string, unknown>) : undefined;
  const status = typeof record?.status === "number" ? record.status : undefined;
  const name = typeof record?.name === "string" ? record.name : "";
  const code = typeof record?.code === "string" ? record.code : "";

  if (name === "TimeoutError" || code === "ETIMEDOUT" || status === 408 || status === 504) {
    return { code: "AI_TIMEOUT", message: "The AI service took too long to respond. Please try again." };
  }
  if (name === "AbortError") return { code: "BAD_REQUEST", message: "The request was cancelled." };
  if (status === 429) return { code: "AI_QUOTA", message: "The AI service is busy. Please try again shortly." };
  if (status === 400) return { code: "AI_REJECTED", message: "The AI service could not process this request." };
  if (status === 401 || status === 403 || status === 404) {
    return { code: "CONFIGURATION", message: "The AI service or selected model is not configured correctly." };
  }
  if (status !== undefined && status >= 500) {
    return { code: "AI_UNAVAILABLE", message: "The AI service is temporarily unavailable. Please try again shortly." };
  }
  return { code: "INTERNAL", message: "Something went wrong. Please try again." };
}
