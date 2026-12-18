import type { ApiErrorBody, ApiErrorCode } from "../shared/types";

/** An error whose message is safe and useful to show to the person using the app. */
export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly retryAfterSeconds: number | undefined;

  constructor(code: ApiErrorCode, message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Common API errors. Status codes: 4xx = the request, 5xx = the scanner. */
export const Errors = {
  invalidUrl: (message: string) => new AppError("invalid_url", message, 400),
  blockedUrl: (message: string) => new AppError("blocked_url", message, 400),
  rateLimited: (message: string, retryAfterSeconds: number) =>
    new AppError("rate_limited", message, 429, retryAfterSeconds),
  busy: (message: string, retryAfterSeconds: number) =>
    new AppError("busy", message, 429, Math.max(1, Math.ceil(retryAfterSeconds))),
  dailyLimit: (retryAfterSeconds: number, message?: string) =>
    new AppError(
      "daily_limit",
      message ??
        "The scanner has used all of today's free browser time. The free daily allowance resets at midnight UTC — please try again tomorrow.",
      503,
      retryAfterSeconds,
    ),
  scanFailed: (message: string) => new AppError("scan_failed", message, 502),
  internal: () =>
    new AppError("internal", "Something went wrong on our side. Please try again in a moment.", 500),
};

const JSON_HEADERS: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

export function errorResponse(error: AppError): Response {
  const headers: Record<string, string> = {};
  if (error.retryAfterSeconds !== undefined) {
    headers["retry-after"] = String(Math.max(1, Math.ceil(error.retryAfterSeconds)));
  }
  const body: ApiErrorBody = { code: error.code, message: error.message };
  if (error.retryAfterSeconds !== undefined) {
    body.retryAfterSeconds = Math.max(1, Math.ceil(error.retryAfterSeconds));
  }
  return jsonResponse(body, error.status, headers);
}
