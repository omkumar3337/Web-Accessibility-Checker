import { DISCLAIMER } from "../../shared/types";

/**
 * Standing reminder that automated checks are partial.
 * Shown on the home page and repeated in the report (step 4).
 */
export function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <aside
      aria-label="About automated checks"
      className={`rounded-xl border-l-4 border-accent bg-white px-5 py-4 ${className}`}
    >
      <p className="font-semibold text-ink">Automated checks are a starting point, not a verdict.</p>
      <p className="mt-1 text-[15px] leading-relaxed text-muted">{DISCLAIMER}</p>
    </aside>
  );
}
