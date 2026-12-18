import type { ApiErrorBody, ApiErrorCode, ScanReport } from "../../shared/types";

/** Error thrown by scanUrl for every failure: network, HTTP error, or bad payload. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: ApiErrorCode,
    message: string,
    options: { status?: number; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = options.status;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.code === "string" && typeof candidate.message === "string";
}

/**
 * Ask the Worker to scan a URL.
 * Throws ApiError with a message that is safe to show to the user.
 */
export async function scanUrl(input: string, signal?: AbortSignal): Promise<ScanReport> {
  let response: Response;
  try {
    response = await fetch("/api/scan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: input }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      "internal",
      "Could not reach the scanner. Check your internet connection and try again.",
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response (for example a Cloudflare error page). Handled below.
  }

  if (!response.ok) {
    if (isApiErrorBody(body)) {
      throw new ApiError(body.code, body.message, {
        status: response.status,
        retryAfterSeconds: body.retryAfterSeconds,
      });
    }
    throw new ApiError("internal", `The scan failed (HTTP ${response.status}). Please try again.`, {
      status: response.status,
    });
  }

  return body as ScanReport;
}
