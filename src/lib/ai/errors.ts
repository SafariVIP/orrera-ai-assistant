import "server-only";

import { AppError } from "@/lib/api/errors";
import { mapGeminiError } from "@/lib/ai/error-mapping";

/** Maps Gemini SDK errors to client-safe AppErrors. Raw provider messages stay in logs. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const mapped = mapGeminiError(err);
  return new AppError(mapped.code, mapped.message);
}
