/**
 * The scanner: open a public page in a real browser, run axe-core inside it,
 * close the browser, return a trimmed report.
 *
 * Free-plan rules this file is built around:
 *  - one browser per scan, always closed in `finally` (a forgotten close keeps
 *    burning the 10 daily browser minutes until the idle timeout),
 *  - timeouts on every step (20 s navigation, 3 s settle, 10 s inject, 15 s axe),
 *  - every network request the page makes goes through the URL guard,
 *  - only a small summary leaves the page, so Worker CPU stays tiny.
 */

import puppeteer from "@cloudflare/puppeteer";
import type { Browser, HTTPRequest, Page } from "@cloudflare/puppeteer";
import { lookupExplanation } from "../shared/explanations";
import {
  DISCLAIMER,
  type Issue,
  type ScanReport,
  type Severity,
  type SeverityCounts,
} from "../shared/types";
import { AXE_SOURCE, AXE_VERSION } from "./axe-source.generated";
import type { Env } from "./env";
import { AppError, Errors } from "./errors";
import { secondsUntilUtcMidnight } from "./time";
import {
  collectAxeResults,
  type RawAxeIssue,
  type RawAxeSummary,
} from "./in-page-axe";
import {
  createRequestGuard,
  verifyTargetIsPublic,
  type RequestGuard,
  type UrlCheckFailure,
} from "./url-guard";

const NAV_TIMEOUT_MS = 20_000;
const AXE_INJECT_TIMEOUT_MS = 10_000;
const AXE_RUN_TIMEOUT_MS = 15_000;
const SETTLE_TIMEOUT_MS = 3_000;
const VIEWPORT = { width: 1280, height: 900 };

const MAX_ISSUES = 40;
const MAX_NODES_PER_ISSUE = 3;
const MAX_HTML_LENGTH = 220;
const MAX_TEXT_LENGTH = 400;
const MAX_TARGET_LENGTH = 400;

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, serious: 1, moderate: 2, minor: 3 };

/** Internal counters for logs and tests. Never included in the public report. */
export interface ScanDiagnostics {
  requestsTotal: number;
  requestsAllowed: number;
  requestsBlocked: number;
  mediaSkipped: number;
  blockedByType: Record<string, number>;
  blockedLogged: number;
}

function newDiagnostics(): ScanDiagnostics {
  return {
    requestsTotal: 0,
    requestsAllowed: 0,
    requestsBlocked: 0,
    mediaSkipped: 0,
    blockedByType: {},
    blockedLogged: 0,
  };
}

const FALLBACK_WHO =
  "People who use screen readers, keyboard-only navigation or other assistive technology may be unable to use this part of the page.";
const FALLBACK_FIX =
  "Update the failing element so it meets the rule described above. The rule documentation linked below explains the requirement and shows examples.";

/** Hosts we are willing to link to as "rule documentation". */
const ALLOWED_HELP_HOSTS = new Set(["dequeuniversity.com", "www.dequeuniversity.com", "www.w3.org"]);

function withTimeout<T>(promise: Promise<T>, ms: number, makeError: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(makeError()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ---------------------------------------------------------------------------
// Launching
// ---------------------------------------------------------------------------

/** Turn an exception from puppeteer.launch() into a message we are happy to show. */
function classifyLaunchError(error: unknown): AppError {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 300);
  const lower = message.toLowerCase();
  console.warn("[scan] browser launch failed:", message);

  // Documented error when the daily 10 browser minutes are used up:
  // "Unable to create new browser: code: 429: message: Browser time limit exceeded for today"
  if (lower.includes("time limit exceeded") || lower.includes("browser time")) {
    return Errors.dailyLimit(secondsUntilUtcMidnight(Date.now()));
  }
  // Other 429s: the 20-second new-browser limit or the 3 concurrent browser limit.
  if (lower.includes("429") || lower.includes("too many") || lower.includes("concurrent") || lower.includes("rate limit")) {
    return Errors.busy(
      "The scanner is busy right now. On the free plan a new scan can only start every 20 seconds — please try again in a few seconds.",
      20,
    );
  }
  return Errors.scanFailed("The scanner couldn't start a browser right now. Please try again in a moment.");
}

/**
 * Start a browser. Throws an AppError with a friendly message on failure.
 * The caller MUST pass the returned browser to scanWithBrowser(), which closes it.
 */
export async function acquireBrowser(env: Env): Promise<Browser> {
  try {
    return await puppeteer.launch(env.BROWSER);
  } catch (error) {
    throw classifyLaunchError(error);
  }
}

// ---------------------------------------------------------------------------
// Request handling inside the page
// ---------------------------------------------------------------------------

function isMainFrameNavigation(request: HTTPRequest, page: Page): boolean {
  try {
    return request.isNavigationRequest() && request.frame() === page.mainFrame();
  } catch {
    return false;
  }
}

/**
 * Decide what happens to each request the page makes. Anything that is not http(s)
 * and could reach the network (file:, ws:, …) is blocked, as is every host that is
 * private, internal, or not verifiably public.
 */
async function handleRequest(
  request: HTTPRequest,
  page: Page,
  guard: RequestGuard,
  diagnostics: ScanDiagnostics,
  onBlockedNavigation: () => void,
): Promise<void> {
  try {
    const url = request.url();
    const isHttp = url.startsWith("http://") || url.startsWith("https://");
    const resourceType = request.resourceType();
    diagnostics.requestsTotal += 1;

    const allowed = await guard.isAllowed(url);
    if (!allowed) {
      diagnostics.requestsBlocked += 1;
      diagnostics.blockedByType[resourceType] = (diagnostics.blockedByType[resourceType] ?? 0) + 1;

      // Log a bounded sample: enough to prove iframe/script/image/redirect
      // coverage without letting an ad-heavy page flood the logs.
      if (diagnostics.blockedLogged < 20) {
        diagnostics.blockedLogged += 1;
        let host = "unparseable";
        try {
          const parsed = new URL(url);
          host = parsed.hostname || parsed.protocol;
        } catch {
          /* keep "unparseable" */
        }
        console.log(
          JSON.stringify({
            event: "request_blocked",
            host,
            resourceType,
            navigation: isHttp && isMainFrameNavigation(request, page),
          }),
        );
      }

      if (isHttp && isMainFrameNavigation(request, page)) onBlockedNavigation();
      await request.abort("blockedbyclient");
      return;
    }

    // Media (video/audio) is the heaviest thing a page can load and never changes
    // an accessibility result. Fonts ARE kept: icon fonts can carry text that
    // affects accessible names.
    if (isHttp && resourceType === "media") {
      diagnostics.mediaSkipped += 1;
      await request.abort("blockedbyclient");
      return;
    }

    diagnostics.requestsAllowed += 1;
    await request.continue();
  } catch {
    // The request may already have been handled or the page closed.
    try {
      await request.abort("failed");
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------------------
// Scanning
// ---------------------------------------------------------------------------

export interface ScanResult {
  report: ScanReport;
  diagnostics: ScanDiagnostics;
}

/** Run the scan in an already-launched browser. Always closes the browser in `finally`. */
export async function scanWithBrowser(
  browser: Browser,
  target: URL,
  requestedUrl: string,
): Promise<ScanResult> {
  const started = Date.now();
  try {
    return await scanInBrowser(browser, target, requestedUrl, started);
  } finally {
    try {
      await browser.close();
    } catch {
      // The session is already gone; nothing left to do.
    }
  }
}

async function scanInBrowser(
  browser: Browser,
  target: URL,
  requestedUrl: string,
  started: number,
): Promise<ScanResult> {
  const page = await browser.newPage();
  const guard = createRequestGuard();
  const diagnostics = newDiagnostics();
  let blockedNavigation = false;

  try {
    await page.setViewport(VIEWPORT);
    await page.setRequestInterception(true);

    // Service workers can make requests outside Puppeteer's page interception.
    // Bypassing them forces those requests through the network stack we guard.
    try {
      await page.setBypassServiceWorker(true);
    } catch (error) {
      console.warn(
        "[scan] could not bypass service workers; some requests may skip the URL guard:",
        error instanceof Error ? error.message : String(error),
      );
    }

    // A popup target would not inherit this page's request guard. Refuse
    // window.open() before any page script runs; the scanner never clicks links,
    // so target="_blank" is not a concern.
    await page.evaluateOnNewDocument("window.open = () => null;");

    // Fetch interception does not see WebSocket handshakes. Block ws:/wss:
    // entirely through CDP; an accessibility snapshot does not need a socket.
    try {
      const cdp = await page.createCDPSession();
      await cdp.send("Network.enable");
      await cdp.send("Network.setBlockedURLs", { urls: ["ws://*", "wss://*"] });
    } catch (error) {
      console.warn(
        "[scan] could not block WebSockets; ws:/wss: requests may skip the URL guard:",
        error instanceof Error ? error.message : String(error),
      );
    }

    page.on("dialog", (dialog) => {
      void dialog.dismiss().catch(() => {});
    });
    // Keep this as a second line of defence; window.open() is already disabled.
    page.on("popup", (popup) => {
      if (popup) void popup.close().catch(() => {});
    });
    page.on("request", (request) => {
      void handleRequest(request, page, guard, diagnostics, () => {
        blockedNavigation = true;
      });
    });

    // 1. Open the page.
    let response;
    try {
      response = await page.goto(target.href, {
        waitUntil: "domcontentloaded",
        timeout: NAV_TIMEOUT_MS,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (blockedNavigation || message.includes("ERR_BLOCKED_BY_CLIENT")) {
        throw Errors.blockedUrl(
          "That page tried to reach a private, local or internal address, so the scan was stopped.",
        );
      }
      if (/timeout|timed out/i.test(message)) {
        throw Errors.scanFailed(
          "The page took too long to load (over 20 seconds), so the scan was stopped.",
        );
      }
      throw Errors.scanFailed(
        "The page couldn't be loaded. The site may be down, or it may be blocking automated visitors.",
      );
    }

    // 2. The final address after redirects must still be public. Normally the request
    //    guard already verified this host when the document request passed through it,
    //    so reuse that verdict instead of making a second DoH lookup (fewer subrequests,
    //    and one less place for a transient DNS error to fail a page that already loaded).
    //    If the guard somehow never cleared this host, fall back to a fresh check.
    let finalUrl: URL;
    try {
      finalUrl = new URL(page.url());
    } catch {
      throw Errors.scanFailed("The page ended up at an address we couldn't read.");
    }
    if (finalUrl.protocol !== "http:" && finalUrl.protocol !== "https:") {
      throw Errors.blockedUrl("That page redirected somewhere other than a web page, so the scan was stopped.");
    }
    if (!guard.wasHostCleared(finalUrl.href)) {
      const finalProblem: UrlCheckFailure | null = await verifyTargetIsPublic(finalUrl);
      if (finalProblem) throw new AppError(finalProblem.code, finalProblem.message, 400);
    }

    // 3. Only real HTML pages can be checked.
    const status = response?.status() ?? 0;
    if (status >= 400) throw httpStatusError(status);

    const contentType = (response?.headers()["content-type"] ?? "").toLowerCase();
    if (contentType && !/text\/html|application\/xhtml\+xml/.test(contentType)) {
      const shortType = contentType.split(";")[0]?.trim() || "unknown content";
      throw Errors.scanFailed(
        `That address isn't a web page (it returned ${shortType}). Only HTML pages can be scanned.`,
      );
    }

    // 4. Give client-rendered pages a moment to settle, without letting them hold the scan.
    await page.waitForNetworkIdle({ idleTime: 500, timeout: SETTLE_TIMEOUT_MS }).catch(() => {});

    // 5. Inject axe-core. Passing the source as an expression evaluates it through the
    //    DevTools protocol, which still works on pages with a strict Content-Security-Policy
    //    (an injected <script> tag would be refused by CSP). The "+ ;typeof axe" tail makes
    //    the expression evaluate to a primitive string, since Cloudflare's page.evaluate()
    //    only reliably returns primitives.
    try {
      await withTimeout(
        page.evaluate(`${AXE_SOURCE}\n;typeof axe`),
        AXE_INJECT_TIMEOUT_MS,
        () => Errors.scanFailed("Loading the accessibility checks took too long on that page, so the scan was stopped."),
      );
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw Errors.scanFailed(
        "The accessibility checks couldn't be loaded on that page. It may be blocking scripts or navigating away while loading.",
      );
    }

    // 6. Run axe in the page and bring back only the trimmed summary as a JSON string.
    let summaryJson: string;
    try {
      const raw: unknown = await withTimeout(
        page.evaluate(collectAxeResults),
        AXE_RUN_TIMEOUT_MS,
        () =>
          Errors.scanFailed(
            "The accessibility checks took too long on that page (over 15 seconds), so the scan was stopped.",
          ),
      );
      summaryJson = typeof raw === "string" ? raw : "";
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw Errors.scanFailed(
        "The accessibility checks couldn't run on that page. It may still be loading or using scripts that block analysis.",
      );
    }

    const summary = parseSummary(summaryJson);
    if (!summary) {
      throw Errors.scanFailed("The accessibility checks returned an unexpected result, so the report couldn't be built.");
    }

    const report = buildReport(summary, finalUrl.href, requestedUrl, started);
    console.log(
      JSON.stringify({
        event: "scan_guard",
        url: finalUrl.href,
        requests: diagnostics.requestsTotal,
        allowed: diagnostics.requestsAllowed,
        blocked: diagnostics.requestsBlocked,
        mediaSkipped: diagnostics.mediaSkipped,
        blockedByType: diagnostics.blockedByType,
      }),
    );
    return { report, diagnostics };
  } finally {
    try {
      await page.close();
    } catch {
      /* the browser is about to close anyway */
    }
  }
}

/** The summary comes from the page, so validate its shape before trusting it. */
function parseSummary(json: string): RawAxeSummary | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as Partial<RawAxeSummary> | null;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.issues)) return null;
    const issues: RawAxeIssue[] = parsed.issues
      .filter((item): item is RawAxeIssue => typeof item === "object" && item !== null)
      .map((item) => ({
        id: String(item.id ?? ""),
        impact: typeof item.impact === "string" ? item.impact : null,
        help: String(item.help ?? ""),
        description: String(item.description ?? ""),
        helpUrl: String(item.helpUrl ?? ""),
        tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
        nodeCount: Number(item.nodeCount) || 0,
        nodes: (Array.isArray(item.nodes) ? item.nodes : []).map((node) => ({
          target: String(node?.target ?? ""),
          html: String(node?.html ?? ""),
          failureSummary: String(node?.failureSummary ?? ""),
        })),
      }));
    return {
      axeVersion: String(parsed.axeVersion ?? ""),
      pageTitle: String(parsed.pageTitle ?? ""),
      totalViolations: Number(parsed.totalViolations) || issues.length,
      issues,
      truncated: Boolean(parsed.truncated),
    };
  } catch {
    return null;
  }
}

function httpStatusError(status: number): AppError {
  if (status === 401 || status === 403) {
    return Errors.scanFailed(
      `The site refused access (HTTP ${status}). Some sites block automated visitors; try another page on the site.`,
    );
  }
  if (status === 404) {
    return Errors.scanFailed("The page was not found (HTTP 404). Check the address and try again.");
  }
  if (status === 429) {
    return Errors.scanFailed("The site is limiting visitors right now (HTTP 429). Try again in a little while.");
  }
  if (status >= 500) {
    return Errors.scanFailed(`The site had a server error (HTTP ${status}), so the page couldn't be checked.`);
  }
  return Errors.scanFailed(`The page responded with HTTP ${status}, so it couldn't be checked.`);
}

// ---------------------------------------------------------------------------
// Building the report
// ---------------------------------------------------------------------------

function toSeverity(raw: string | null | undefined): Severity {
  return raw === "critical" || raw === "serious" || raw === "moderate" || raw === "minor"
    ? raw
    : "moderate";
}

function emptyCounts(): SeverityCounts {
  return { critical: 0, serious: 0, moderate: 0, minor: 0 };
}

/** "wcag111" -> "1.1.1", "wcag1412" -> "1.4.12". Level tags like "wcag21aa" are skipped. */
function wcagCriteria(tags: string[]): string[] {
  const out: string[] = [];
  for (const tag of tags) {
    const match = /^wcag(\d{3,4})$/.exec(String(tag));
    if (!match) continue;
    const digits = match[1]!;
    const formatted =
      digits.length === 3 ? `${digits[0]}.${digits[1]}.${digits[2]}` : `${digits[0]}.${digits[1]}.${digits.slice(2)}`;
    if (!out.includes(formatted)) out.push(formatted);
  }
  return out;
}

/** Only https links to known documentation hosts; otherwise build the standard axe docs URL. */
function safeHelpUrl(raw: string, axeVersion: string, ruleId: string): string {
  const fallback = `https://dequeuniversity.com/rules/axe/${encodeURIComponent(axeVersion)}/${encodeURIComponent(ruleId)}?application=axeAPI`;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !ALLOWED_HELP_HOSTS.has(url.hostname)) return fallback;
    return url.href;
  } catch {
    return fallback;
  }
}

export function buildReport(
  summary: RawAxeSummary,
  finalUrl: string,
  requestedUrl: string,
  started: number,
): ScanReport {
  const axeVersion = summary.axeVersion || AXE_VERSION;
  const issues: Issue[] = [];

  for (const raw of summary.issues.slice(0, MAX_ISSUES)) {
    const id = String(raw.id ?? "").slice(0, 80);
    if (!id) continue;

    const explanation = lookupExplanation(id);
    const nodes = (Array.isArray(raw.nodes) ? raw.nodes : [])
      .slice(0, MAX_NODES_PER_ISSUE)
      .map((node) => ({
        target: String(node.target ?? "").slice(0, MAX_TARGET_LENGTH),
        html: String(node.html ?? "").slice(0, MAX_HTML_LENGTH),
        failureSummary: String(node.failureSummary ?? "").slice(0, MAX_TEXT_LENGTH),
      }));

    issues.push({
      id,
      impact: toSeverity(raw.impact),
      title: explanation?.title ?? (String(raw.help ?? "").slice(0, 200) || `Rule: ${id}`),
      what:
        explanation?.what ??
        (String(raw.description ?? "").slice(0, 400) ||
          String(raw.help ?? "").slice(0, 200) ||
          "This element does not meet an accessibility rule."),
      who: explanation?.who ?? FALLBACK_WHO,
      fix: explanation?.fix ?? FALLBACK_FIX,
      example: explanation?.example ?? null,
      helpUrl: safeHelpUrl(String(raw.helpUrl ?? ""), axeVersion, id),
      wcag: wcagCriteria(Array.isArray(raw.tags) ? raw.tags : []),
      source: explanation ? "local" : "axe",
      nodes,
      nodeCount: Math.max(nodes.length, Number(raw.nodeCount) || 0),
    });
  }

  issues.sort(
    (a, b) =>
      SEVERITY_ORDER[a.impact] - SEVERITY_ORDER[b.impact] ||
      b.nodeCount - a.nodeCount ||
      a.id.localeCompare(b.id),
  );

  const counts = emptyCounts();
  const nodeCounts = emptyCounts();
  for (const issue of issues) {
    counts[issue.impact] += 1;
    nodeCounts[issue.impact] += issue.nodeCount;
  }

  return {
    url: finalUrl,
    requestedUrl,
    scannedAt: new Date().toISOString(),
    durationMs: Math.max(0, Date.now() - started),
    cached: false,
    pageTitle: String(summary.pageTitle ?? "").slice(0, 200),
    axeVersion,
    counts,
    nodeCounts,
    issues,
    truncated: Boolean(summary.truncated) || summary.totalViolations > issues.length,
    disclaimer: DISCLAIMER,
  };
}
