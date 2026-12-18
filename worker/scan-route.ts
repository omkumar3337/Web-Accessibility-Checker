/**
 * POST /api/scan — validates the URL, checks the cache, reserves a scan in the
 * Durable Object, runs the scan, and turns every failure into a friendly JSON
 * error.
 *
 * Order of operations (each step is cheap before the expensive one):
 *   1. parse body + URL guard (no network)
 *   2. cache lookup (KV read) — a hit returns with zero browser time
 *   3. reserve: quota + 20 s launch lock + daily budget, atomically in the DO
 *   4. DNS-over-HTTPS check that the hostname is public
 *   5. launch browser, scan, close browser
 *   6. record the browser time in the DO (or abort/refund if not launched)
 *   7. cache the report in KV
 *
 * If a request fails before a browser was actually launched, abortScan()
 * releases the launch slot and refunds its quota unit in one transaction.
 */

import type { Browser } from "@cloudflare/puppeteer";
import {
  clientIdFromRequest,
  getCachedScan,
  putCachedScan,
  scanCacheKey,
} from "./limits";
import type { Env } from "./env";
import { AppError, Errors, errorResponse, jsonResponse } from "./errors";
import { acquireBrowser, scanWithBrowser, type ScanResult } from "./scan";
import {
  RATE_LIMIT_MAX_SCANS,
  type BeginDenyReason,
  type BeginScanResult,
} from "./scan-state";
import { validateTargetUrl, verifyTargetIsPublic } from "./url-guard";

const MAX_BODY_CHARS = 4096;

function formatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const minutes = Math.ceil(s / 60);
  return `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

function limitError(
  reason: BeginDenyReason,
  retryAfterSeconds: number,
): AppError {
  switch (reason) {
    case "rate_limited":
      return Errors.rateLimited(
        `You've reached the limit of ${RATE_LIMIT_MAX_SCANS} new scans every 10 minutes. Please try again in ${formatWait(retryAfterSeconds)}. Tip: re-scanning a page from the last hour is always free.`,
        retryAfterSeconds,
      );
    case "busy":
      return Errors.busy(
        `The scanner is finishing another scan. Please try again in ${formatWait(retryAfterSeconds)}.`,
        retryAfterSeconds,
      );
    case "daily_limit":
      return Errors.dailyLimit(
        retryAfterSeconds,
        "The scanner has reached today's browser-time budget (it stops at about 9 minutes to stay inside the free 10-minute daily limit). The allowance resets at midnight UTC — please try again tomorrow.",
      );
  }
}

async function readUrlFromRequest(request: Request): Promise<string> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(contentType)) {
    throw Errors.invalidUrl('Send the URL as JSON, for example {"url":"https://example.com"}.');
  }
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_CHARS) {
    throw Errors.invalidUrl("That request is too large.");
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    throw Errors.invalidUrl("The request body couldn't be read. Please try again.");
  }
  if (text.length > MAX_BODY_CHARS) {
    throw Errors.invalidUrl("That request is too large.");
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw Errors.invalidUrl('Send the URL as JSON, for example {"url":"https://example.com"}.');
  }

  const url = (body as { url?: unknown } | null)?.url;
  if (typeof url !== "string") {
    throw Errors.invalidUrl("Enter a page URL to scan.");
  }
  return url;
}

export async function handleScan(request: Request, env: Env): Promise<Response> {
  try {
    const input = await readUrlFromRequest(request);

    // 1. Synchronous URL checks: scheme, credentials, port, private IPs, internal names.
    const check = validateTargetUrl(input);
    if (!check.ok) throw new AppError(check.code, check.message, 400);
    const target = check.url;

    // 2. Cached report? Repeat scans of the same page cost no browser time and
    //    do not count against the visitor's quota. This is the only KV read.
    const cacheKey = await scanCacheKey(target);
    const cached = await getCachedScan(env.SCAN_KV, cacheKey);
    if (cached) {
      return jsonResponse({ ...cached, cached: true }, 200, { "x-scan-cache": "HIT" });
    }

    // 3. Reserve one scan atomically in the Durable Object: per-visitor quota,
    //    20-second launch lock and daily browser-time budget.
    const clientId = clientIdFromRequest(request);
    const state = env.SCAN_STATE.getByName("global");
    let begin: BeginScanResult;
    try {
      begin = await state.beginScan(clientId, Date.now());
    } catch (error) {
      console.error("[scan] the limits Durable Object failed:", error);
      throw Errors.busy("The scanner is busy right now. Please try again in a moment.", 5);
    }
    if (!begin.ok) {
      console.log(
        JSON.stringify({
          event: "scan_denied",
          requestedUrl: target.href,
          reason: begin.reason,
          doRowsRead: begin.rowsRead,
          doRowsWritten: begin.rowsWritten,
        }),
      );
      throw limitError(begin.reason, begin.retryAfterSeconds);
    }

    const token = begin.token;
    let browserLaunched = false;
    let browserStartedAt = 0;
    let result: ScanResult | null = null;
    let scanError: unknown = null;

    try {
      // 4. DNS check: every address the hostname resolves to must be public.
      const dnsProblem = await verifyTargetIsPublic(target);
      if (dnsProblem) throw new AppError(dnsProblem.code, dnsProblem.message, 400);

      // 5. Launch, scan, and always close the browser (inside scanWithBrowser).
      browserStartedAt = Date.now();
      const browser: Browser = await acquireBrowser(env);
      browserLaunched = true;
      result = await scanWithBrowser(browser, target, input.trim());
    } catch (error) {
      scanError = error;
    }

    // 6. Record the browser time, or refund/release when no browser started.
    const endedAt = Date.now();
    if (browserLaunched) {
      const browserMs = Math.max(0, endedAt - browserStartedAt);
      try {
        const finish = await state.finishScan(token, browserMs, endedAt);
        console.log(
          JSON.stringify({
            event: result ? "scan_complete" : "scan_failed_after_launch",
            requestedUrl: target.href,
            url: result?.report.url ?? target.href,
            durationMs: result?.report.durationMs ?? null,
            browserMs,
            cached: false,
            requests: result?.diagnostics.requestsTotal ?? null,
            blockedRequests: result?.diagnostics.requestsBlocked ?? null,
            mediaSkipped: result?.diagnostics.mediaSkipped ?? null,
            doRowsRead: begin.rowsRead,
            doRowsWritten: begin.rowsWritten + finish.rowsWritten,
            errorCode:
              scanError instanceof AppError
                ? scanError.code
                : scanError
                  ? "internal"
                  : null,
          }),
        );
      } catch (error) {
        console.error("[scan] could not record finished scan:", error);
      }
    } else {
      try {
        const abort = await state.abortScan(token, clientId, endedAt);
        if (scanError) {
          console.log(
            JSON.stringify({
              event: "scan_aborted_before_launch",
              requestedUrl: target.href,
              errorCode: scanError instanceof AppError ? scanError.code : "internal",
              doRowsRead: begin.rowsRead,
              doRowsWritten: begin.rowsWritten + abort.rowsWritten,
            }),
          );
        }
      } catch (error) {
        console.error("[scan] could not release launch slot / refund quota:", error);
      }
    }

    if (scanError) throw scanError;
    if (!result) throw Errors.internal();

    // 7. Cache for an hour (the only KV write in this flow).
    await putCachedScan(env.SCAN_KV, cacheKey, result.report);
    return jsonResponse(result.report, 200, { "x-scan-cache": "MISS" });
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    console.error("[scan] unexpected error:", error);
    return errorResponse(Errors.internal());
  }
}
