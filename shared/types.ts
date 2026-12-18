/**
 * Types shared by the Worker (API) and the React app.
 * Keep this file free of DOM and Workers-specific types.
 */

export type Severity = "critical" | "serious" | "moderate" | "minor";

export const SEVERITIES: readonly Severity[] = ["critical", "serious", "moderate", "minor"];

/** One failing element for an issue. Every field is untrusted text from the scanned page. */
export interface IssueNode {
  /** CSS selector path for the element, e.g. "#main > form > input:nth-child(2)" */
  target: string;
  /** Truncated outerHTML of the element. Render as text only, never as HTML. */
  html: string;
  /** axe's machine-oriented explanation of why this node failed. */
  failureSummary: string;
}

/** One accessibility rule that failed on the page. */
export interface Issue {
  /** axe rule id, e.g. "image-alt". Not shown as the main label. */
  id: string;
  impact: Severity;
  /** Short plain-English name for the problem. */
  title: string;
  /** What is wrong. */
  what: string;
  /** Who this affects and how. */
  who: string;
  /** How to fix it, in plain English. */
  fix: string;
  /** A short code sample showing a fix, or null if a code sample does not make sense. */
  example: string | null;
  /** Link to the rule documentation (https only). */
  helpUrl: string;
  /** WCAG success criteria tags, e.g. ["wcag2a", "wcag111"]. */
  wcag: string[];
  /** Where the explanation came from: our local file or axe-core's own text. */
  source: "local" | "axe";
  /** Up to a few example failing elements. */
  nodes: IssueNode[];
  /** Total number of failing elements found (may be larger than nodes.length). */
  nodeCount: number;
}

export interface SeverityCounts {
  critical: number;
  serious: number;
  moderate: number;
  minor: number;
}

/** Response body of a successful POST /api/scan. */
export interface ScanReport {
  /** Final URL after redirects. */
  url: string;
  /** The URL the user asked for. */
  requestedUrl: string;
  scannedAt: string;
  durationMs: number;
  /** True when the result came from the cache and no browser was opened. */
  cached: boolean;
  /** Title of the scanned page (untrusted text). */
  pageTitle: string;
  axeVersion: string;
  /** Number of failed rules per severity. */
  counts: SeverityCounts;
  /** Number of failing elements per severity. */
  nodeCounts: SeverityCounts;
  /** Failed rules, sorted critical -> minor. */
  issues: Issue[];
  /** True if issues or nodes were capped to keep the response small. */
  truncated: boolean;
  /** Fixed text reminding the reader that automated checks are partial. */
  disclaimer: string;
}

export const DISCLAIMER =
  "This scan can only find some accessibility problems. Passing it does not prove that a page is accessible or complies with WCAG or the Equality Act. Always combine automated results with manual testing and real user feedback.";

/** Error body returned by the API for any non-2xx response. */
export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  /** Seconds to wait before retrying, when relevant (rate limit / busy). */
  retryAfterSeconds?: number;
}

export type ApiErrorCode =
  | "invalid_url"
  | "blocked_url"
  | "rate_limited"
  | "busy"
  | "daily_limit"
  | "scan_failed"
  | "not_found"
  | "not_implemented"
  | "internal";
