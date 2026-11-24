import "server-only";

import { ApiError } from "@google/genai";
import { AppError } from "@/lib/api/errors";

/** Maps Gemini SDK errors to client-safe AppErrors. Raw provider messages stay in logs. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof ApiError) {
    if (err.status === 429) return new AppError("AI_QUOTA", "The AI service is busy. Please try again shortly.");
    if (err.status === 400) return new AppError("AI_REJECTED", "The AI service could not process this request.");
    if (err.status === 401 || err.status === 403)
      return new AppError("CONFIGURATION", "The AI service is not configured correctly.");
    if (err.status === 404) return new AppError("CONFIGURATION", "The selected AI model is not available.");
    return new AppError("AI_UNAVAILABLE", "The AI service is temporarily unavailable.");
  }
  if (err instanceof Error && err.name === "AbortError") {
    return new AppError("BAD_REQUEST", "The request was cancelled.");
  }
  return new AppError("INTERNAL", "Something went wrong. Please try again.");
}
