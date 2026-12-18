/**
 * Runs INSIDE the scanned page (passed to page.evaluate), not in the Worker.
 *
 * Two reasons it lives here:
 *  - the axe "run" needs the page's DOM and the global `axe` that was injected before,
 *  - trimming the results here keeps the Worker's CPU time near zero: only a small
 *    summary travels back to the Worker instead of axe's full report.
 *
 * IMPORTANT: this function is serialized with Function.prototype.toString() and
 * evaluated in the browser, so it must be completely self-contained. It may not
 * reference imports, module constants or any other outer variable. All helpers and
 * limits are declared inside the function body, and browser globals are read via
 * `globalThis` (the Worker TypeScript config has no DOM types).
 *
 * It returns a JSON string, not an object, because Cloudflare's docs say
 * page.evaluate() reliably returns only primitive values. The Worker parses it.
 */

export interface RawAxeNode {
  target: string;
  html: string;
  failureSummary: string;
}

export interface RawAxeIssue {
  id: string;
  impact: string | null;
  help: string;
  description: string;
  helpUrl: string;
  tags: string[];
  nodeCount: number;
  nodes: RawAxeNode[];
}

export interface RawAxeSummary {
  axeVersion: string;
  pageTitle: string;
  totalViolations: number;
  issues: RawAxeIssue[];
  truncated: boolean;
}

export async function collectAxeResults(): Promise<string> {
  const MAX_ISSUES = 40; // rules reported
  const MAX_NODES = 3; // example elements per rule
  const MAX_HTML = 220; // characters of outerHTML per element
  const MAX_TEXT = 400; // characters of failure summary
  const MAX_TARGET = 400; // characters of the CSS selector path

  const g = globalThis as any;
  const axe = g.axe;
  const doc = g.document;

  const results = await axe.run(doc, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
    },
  });

  const violations: any[] = Array.isArray(results.violations) ? results.violations : [];
  const rank: Record<string, number> = { minor: 1, moderate: 2, serious: 3, critical: 4 };

  // A rule's impact is the worst impact among its failing elements.
  const impactOf = (violation: any): string => {
    let best = typeof violation.impact === "string" ? violation.impact : "";
    let bestRank = rank[best] ?? 0;
    const nodes: any[] = Array.isArray(violation.nodes) ? violation.nodes : [];
    for (const node of nodes) {
      const nodeRank = rank[node.impact] ?? 0;
      if (nodeRank > bestRank) {
        bestRank = nodeRank;
        best = String(node.impact);
      }
    }
    return bestRank > 0 ? best : "moderate";
  };

  // axe gives target as an array of selectors; nested arrays are frame selectors.
  const targetOf = (target: any): string => {
    if (Array.isArray(target)) {
      return target
        .map((part) => (Array.isArray(part) ? part.join(" ") : String(part)))
        .join(" >> ");
    }
    return String(target ?? "");
  };

  let truncated = violations.length > MAX_ISSUES;
  const issues: RawAxeIssue[] = [];

  for (const violation of violations.slice(0, MAX_ISSUES)) {
    const nodes: any[] = Array.isArray(violation.nodes) ? violation.nodes : [];
    if (nodes.length > MAX_NODES) truncated = true;
    issues.push({
      id: String(violation.id ?? ""),
      impact: impactOf(violation),
      help: String(violation.help ?? "").slice(0, 200),
      description: String(violation.description ?? "").slice(0, 400),
      helpUrl: String(violation.helpUrl ?? ""),
      tags: (Array.isArray(violation.tags) ? violation.tags : []).map(String).slice(0, 24),
      nodeCount: nodes.length,
      nodes: nodes.slice(0, MAX_NODES).map((node) => ({
        target: targetOf(node.target).slice(0, MAX_TARGET),
        html: String(node.html ?? "").slice(0, MAX_HTML),
        failureSummary: String(node.failureSummary ?? "").slice(0, MAX_TEXT),
      })),
    });
  }

  const summary: RawAxeSummary = {
    axeVersion: String(axe.version ?? ""),
    pageTitle: String(doc.title ?? "").slice(0, 200),
    totalViolations: violations.length,
    issues,
    truncated,
  };
  return JSON.stringify(summary);
}
