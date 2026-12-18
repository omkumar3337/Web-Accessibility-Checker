import { useId } from "react";
import type { Issue } from "../../shared/types";
import { formatNumber, pluralize } from "../lib/format";
import { SEVERITY_META } from "../lib/severity";
import { CopyButton } from "./CopyButton";

/**
 * One failed rule, with the plain-English explanation, an example fix and the
 * failing elements. Every value that came from the scanned page (title, selector,
 * HTML snippet, failure summary) is rendered as text, never as HTML.
 */
export function IssueCard({ issue }: { issue: Issue }) {
  const headingId = useId();
  const meta = SEVERITY_META[issue.impact];
  const shownElements = issue.nodes.length;
  const totalElements = Math.max(issue.nodeCount, shownElements);

  return (
    <article
      aria-labelledby={headingId}
      className="issue-card overflow-hidden rounded-xl border border-line bg-white shadow-sm"
    >
      <header className="issue-head border-b border-line bg-paper/60 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.barClass}`} aria-hidden="true" />
            {meta.label}
          </span>
          {issue.wcag.map((criterion) => (
            <span
              key={criterion}
              className="rounded border border-line bg-white px-2 py-0.5 font-mono text-xs text-muted"
            >
              WCAG {criterion}
            </span>
          ))}
          <span className="ml-auto font-mono text-xs text-muted" title="axe-core rule id">
            {issue.id}
          </span>
        </div>
        <h4 id={headingId} className="mt-3 text-xl font-semibold tracking-tight text-ink">
          {issue.title}
        </h4>
      </header>

      <div className="px-4 py-5 sm:px-5">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-semibold text-ink">What is wrong</dt>
            <dd className="mt-1 text-[15px] leading-relaxed text-muted">{issue.what}</dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-ink">Who it affects</dt>
            <dd className="mt-1 text-[15px] leading-relaxed text-muted">{issue.who}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-sm font-semibold text-ink">How to fix it</dt>
            <dd className="mt-1 text-[15px] leading-relaxed text-muted">{issue.fix}</dd>
          </div>
        </dl>

        {issue.example ? (
          <figure className="code-figure mt-5 overflow-hidden rounded-lg border border-line bg-[#f6f4ef]">
            <figcaption className="flex items-center justify-between gap-3 border-b border-line bg-white/70 px-3.5 py-2">
              <span className="text-sm font-semibold text-ink">Example fix</span>
              <CopyButton text={issue.example} label="example code" />
            </figcaption>
            <pre className="px-3.5 py-3 font-mono text-[13px] leading-relaxed text-ink whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              <code>{issue.example}</code>
            </pre>
          </figure>
        ) : null}

        {shownElements > 0 ? (
          <section aria-label={`Failing elements for ${issue.title}`} className="mt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h5 className="text-sm font-semibold text-ink">
                Failing {pluralize(totalElements, "element")}{" "}
                <span className="font-normal text-muted">({formatNumber(totalElements)})</span>
              </h5>
              {totalElements > shownElements ? (
                <p className="text-sm text-muted">
                  Showing {shownElements} of {formatNumber(totalElements)}.
                </p>
              ) : null}
            </div>

            <ul className="mt-2.5 space-y-2.5" role="list">
              {issue.nodes.map((node, index) => (
                <li
                  key={`${node.target}-${index}`}
                  className="node-card rounded-lg border border-line bg-paper/50 px-3.5 py-3"
                >
                  <p className="font-mono text-xs text-muted">
                    Element {index + 1}
                    {totalElements > shownElements ? ` of ${formatNumber(totalElements)}` : ""}
                  </p>
                  <dl className="mt-1.5 grid gap-2.5 text-[13px] leading-relaxed">
                    <div>
                      <dt className="text-xs font-semibold text-ink">Selector</dt>
                      <dd className="mt-0.5">
                        <code className="font-mono text-ink break-all [overflow-wrap:anywhere]">
                          {node.target || "(no selector reported)"}
                        </code>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-ink">HTML</dt>
                      <dd className="mt-0.5">
                        <pre className="font-mono text-ink whitespace-pre-wrap break-all [overflow-wrap:anywhere]">
                          <code>{node.html || "(no HTML reported)"}</code>
                        </pre>
                      </dd>
                    </div>
                    {node.failureSummary ? (
                      <div>
                        <dt className="text-xs font-semibold text-ink">Why it failed</dt>
                        <dd className="mt-0.5 whitespace-pre-wrap break-words text-muted [overflow-wrap:anywhere]">
                          {node.failureSummary}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-4">
          <a
            href={issue.helpUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[15px] font-medium text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
          >
            Read the rule documentation
            <span className="hidden font-normal text-muted print:inline break-all">
              {" "}
              ({issue.helpUrl})
            </span>
            <span className="sr-only"> for {issue.title} (opens in a new tab)</span>
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true" fill="none">
              <path
                d="M6 3h7v7M13 3 5 11M11 9v4H3V5h4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
          <p className="text-xs text-muted">
            {issue.source === "local"
              ? "Plain-English explanation written for AccessCheck"
              : "Explanation from axe-core"}
          </p>
        </div>
      </div>
    </article>
  );
}
