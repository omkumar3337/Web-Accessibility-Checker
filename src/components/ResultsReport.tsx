import { useEffect, useMemo, useRef } from "react";
import { SEVERITIES, type ScanReport } from "../../shared/types";
import {
  formatDateTime,
  formatDuration,
  formatNumber,
  hostnameOf,
  pluralize,
  safeHttpUrl,
} from "../lib/format";
import { SEVERITY_META } from "../lib/severity";
import { Disclaimer } from "./Disclaimer";
import { IssueCard } from "./IssueCard";

interface SeverityGroup {
  severity: (typeof SEVERITIES)[number];
  issues: ScanReport["issues"];
}

/**
 * The finished scan report: summary, severity groups, every issue and a
 * print stylesheet for "Save as PDF". The report never claims compliance.
 */
export function ResultsReport({ report }: { report: ScanReport }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const finalUrl = safeHttpUrl(report.url);
  const totalIssues = report.issues.length;
  const totalElements = report.nodeCounts
    ? SEVERITIES.reduce((sum, severity) => sum + (report.nodeCounts[severity] ?? 0), 0)
    : report.issues.reduce((sum, issue) => sum + issue.nodeCount, 0);

  const groups = useMemo<SeverityGroup[]>(
    () =>
      SEVERITIES.map((severity) => ({
        severity,
        issues: report.issues.filter((issue) => issue.impact === severity),
      })),
    [report],
  );

  // Move keyboard and screen-reader focus to the result summary after a scan.
  useEffect(() => {
    headingRef.current?.focus();
  }, [report]);

  // Give the printed PDF a useful default filename (browsers use document.title).
  const pdfTitle = `AccessCheck report - ${hostnameOf(report.url)} - ${formatDateTime(report.scannedAt)}`;
  useEffect(() => {
    const previousTitle = document.title;
    const beforePrint = () => {
      document.title = pdfTitle;
    };
    const afterPrint = () => {
      document.title = previousTitle;
    };
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
      document.title = previousTitle;
    };
  }, [pdfTitle]);

  const headline =
    totalIssues === 0
      ? "No automated problems found"
      : `${formatNumber(totalIssues)} accessibility ${pluralize(totalIssues, "problem")} found`;
  const elementSummary = `${formatNumber(totalElements)} failing ${pluralize(totalElements, "element")}`;

  return (
    <section
      aria-labelledby="report-heading"
      className="report mt-10 scroll-mt-4 sm:mt-12 print:mt-0"
    >
      <div className="report-shell overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        {/* Report header and the Save as PDF action */}
        <div className="flex flex-col gap-5 border-b border-line px-5 py-6 sm:flex-row sm:items-start sm:justify-between sm:gap-8 sm:px-8 sm:py-7 print:border-b-2 print:border-ink print:px-0 print:pb-5 print:pt-0">
          <div className="min-w-0">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-accent">Scan report</p>
            <h2
              id="report-heading"
              ref={headingRef}
              tabIndex={-1}
              className="report-heading mt-2 font-display text-3xl leading-tight tracking-tight text-ink outline-none sm:text-4xl"
            >
              {headline}
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">
              {totalIssues === 0
                ? "The automated rules tested on this page did not report any problems."
                : `Found across ${elementSummary} on this page.`}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-start gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              aria-describedby="pdf-hint"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-strong"
            >
              <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true" fill="none">
                <path
                  d="M10 3v9m0 0 3.5-3.5M10 12 6.5 8.5M4 14.5V16h12v-1.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Save as PDF
            </button>
            <p id="pdf-hint" className="max-w-[15rem] text-xs leading-relaxed text-muted">
              Opens your browser&rsquo;s print dialog. Choose <strong>Save as PDF</strong> as the
              destination.
            </p>
          </div>
        </div>

        <div className="px-5 py-6 sm:px-8 sm:py-8 print:px-0 print:py-0">
          {/* Which page was scanned */}
          <div className="rounded-xl border border-line bg-paper/70 px-4 py-4 sm:px-5 print:bg-white">
            <p className="text-xs font-semibold tracking-wide text-muted">Page scanned</p>
            <p className="mt-1 text-lg font-semibold leading-snug text-ink break-words [overflow-wrap:anywhere]">
              {report.pageTitle.trim() || "Untitled page"}
            </p>
            <p className="mt-1 text-[15px] leading-relaxed">
              {finalUrl ? (
                <a
                  href={finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-accent underline decoration-accent/40 underline-offset-2 break-all hover:decoration-accent"
                >
                  {report.url}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                <span className="text-muted break-all">{report.url}</span>
              )}
            </p>
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-muted">
              <div className="flex gap-1.5">
                <dt>Scanned</dt>
                <dd>
                  <time dateTime={report.scannedAt}>{formatDateTime(report.scannedAt)}</time>
                </dd>
              </div>
              <div className="flex gap-1.5">
                <dt>Scan time</dt>
                <dd>{formatDuration(report.durationMs)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>Engine</dt>
                <dd>axe-core {report.axeVersion || "unknown version"}</dd>
              </div>
            </dl>
            {report.cached ? (
              <p className="mt-3 inline-flex items-start gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm leading-relaxed text-muted">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>
                  Cached result. This page was scanned earlier and is being served from the
                  one-hour cache, so no new browser scan was run.
                </span>
              </p>
            ) : null}
          </div>

          {/* Severity totals, doubling as jump links to each group */}
          <h3 className="mt-7 font-mono text-xs font-normal uppercase tracking-[0.16em] text-muted">
            Problems by severity
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {groups.map(({ severity }) => {
              const meta = SEVERITY_META[severity];
              const count = report.counts?.[severity] ?? 0;
              const elements = report.nodeCounts?.[severity] ?? 0;
              const inner = (
                <>
                  <span
                    className={`absolute inset-x-0 top-0 h-1.5 ${meta.barClass}`}
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-ink">{meta.label}</span>
                  <span className="mt-2 flex items-baseline gap-1.5">
                    <span className="font-display text-4xl leading-none text-ink">
                      {formatNumber(count)}
                    </span>
                    <span className="text-sm text-muted">{pluralize(count, "issue")}</span>
                  </span>
                  <span className="mt-1.5 text-sm leading-snug text-muted">
                    {count === 0
                      ? "None found"
                      : `${formatNumber(elements)} failing ${pluralize(elements, "element")}`}
                  </span>
                </>
              );

              return count > 0 ? (
                <a
                  key={severity}
                  href={`#severity-${severity}`}
                  className="summary-tile relative flex flex-col overflow-hidden rounded-xl border border-line bg-paper/40 px-4 pb-4 pt-5 transition-colors hover:border-ink/45 hover:bg-white"
                >
                  {inner}
                  <span className="sr-only">Jump to {meta.label.toLowerCase()} issues</span>
                </a>
              ) : (
                <div
                  key={severity}
                  className="summary-tile relative flex flex-col overflow-hidden rounded-xl border border-line bg-paper/40 px-4 pb-4 pt-5"
                >
                  {inner}
                </div>
              );
            })}
          </div>

          {report.truncated ? (
            <p className="mt-5 rounded-lg border border-amber-900/25 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950">
              This page has more failures than fit in one report. Up to 40 rule types and 3
              example elements per rule are shown. Fix these, then scan again to see what
              remains.
            </p>
          ) : null}

          {totalIssues === 0 ? (
            <div className="mt-8 rounded-xl border border-accent/25 bg-accent/[0.04] px-5 py-5">
              <h3 className="text-lg font-semibold text-ink">
                Automated checks found no problems in the rules tested
              </h3>
              <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-muted">
                That does not mean the page is accessible. Automated checks cannot judge whether
                content makes sense, whether every keyboard focus is visible, or whether custom
                widgets work well with assistive technology. Combine this report with manual
                testing and feedback from real users.
              </p>
            </div>
          ) : (
            groups
              .filter((group) => group.issues.length > 0)
              .map(({ severity, issues }) => {
                const meta = SEVERITY_META[severity];
                const elements = report.nodeCounts?.[severity] ?? 0;
                const headingId = `severity-${severity}-heading`;
                return (
                  <section
                    key={severity}
                    id={`severity-${severity}`}
                    aria-labelledby={headingId}
                    className="severity-section mt-10 scroll-mt-4"
                  >
                    <div className="border-b-2 border-ink pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-6 w-1.5 rounded-full ${meta.barClass}`}
                            aria-hidden="true"
                          />
                          <h3
                            id={headingId}
                            className="font-display text-2xl leading-none tracking-tight text-ink sm:text-3xl"
                          >
                            {meta.label}
                          </h3>
                        </div>
                        <p className="text-sm text-muted">
                          {formatNumber(issues.length)} {pluralize(issues.length, "issue")}
                          {issues.length > 0
                            ? `, ${formatNumber(elements)} failing ${pluralize(elements, "element")}`
                            : ""}
                        </p>
                      </div>
                      <p className="mt-2 text-[15px] leading-relaxed text-muted">{meta.meaning}</p>
                    </div>

                    <ol className="mt-5 space-y-5" role="list">
                      {issues.map((issue, index) => (
                        <li key={`${issue.id}-${index}`}>
                          <IssueCard issue={issue} />
                        </li>
                      ))}
                    </ol>
                  </section>
                );
              })
          )}

          <div className="mt-10 space-y-4 border-t border-line pt-6 print:mt-8">
            <Disclaimer />
            <p className="text-xs leading-relaxed text-muted">
              How this scan worked: one visit to the page in a real browser, checked with
              axe-core {report.axeVersion || "unknown version"} using WCAG 2.0 and 2.1 A/AA rules,
              WCAG 2.2 AA rules and best-practice rules. Only the page as loaded at scan time is checked;
              later changes, other screen sizes, interactive states and pages behind a login are
              not included.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
