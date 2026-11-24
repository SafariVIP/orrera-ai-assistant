import { NextResponse } from "next/server";

export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_FAILED"
  | "PAYLOAD_TOO_LARGE"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "GEMINI_MISSING"
  | "UNSUPPORTED_MODEL"
  | "EMPTY_RESPONSE"
  | "STREAM_INTERRUPTED"
  | "AI_TIMEOUT"
  | "AI_UNAVAILABLE"
  | "AI_REJECTED"
  | "AI_QUOTA"
  | "CONFIGURATION"
  | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  VALIDATION_FAILED: 422,
  PAYLOAD_TOO_LARGE: 413,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  GEMINI_MISSING: 503,
  UNSUPPORTED_MODEL: 400,
  EMPTY_RESPONSE: 502,
  STREAM_INTERRUPTED: 502,
  AI_TIMEOUT: 504,
  AI_UNAVAILABLE: 503,
  AI_REJECTED: 422,
  AI_QUOTA: 429,
  CONFIGURATION: 500,
  INTERNAL: 500,
};

/** An error that is safe to show to the client. */
export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
    this.status = STATUS[code];
  }
}

export type ErrorBody = {
  error: { code: ErrorCode; message: string; requestId: string; details?: unknown };
};

/** Converts any thrown value into a JSON response without leaking internals. */
export function errorResponse(err: unknown, requestId: string): NextResponse<ErrorBody> {
  const appError =
    err instanceof AppError
      ? err
      : new AppError("INTERNAL", "Something went wrong. Please try again.");
  return NextResponse.json(
    {
      error: {
        code: appError.code,
        message: appError.message,
        requestId,
        ...(appError.details !== undefined ? { details: appError.details } : {}),
      },
    },
    { status: appError.status, headers: { "x-request-id": requestId, ...appError.headers } },
  );
}
