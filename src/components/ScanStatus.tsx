import type { ScanState } from "../lib/scan-state";

/**
 * Live status for a scan in progress and for errors.
 * The scanning message is announced politely; errors use role="alert".
 */
export function ScanStatus({ state }: { state: ScanState }) {
  if (state.status === "scanning") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mt-6 flex items-start gap-3 rounded-xl border border-line bg-white px-5 py-4"
      >
        <svg
          className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-accent"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <div>
          <p className="font-semibold text-ink">Scanning {state.url}</p>
          <p className="mt-0.5 text-[15px] text-muted">
            Opening the page in a real browser and running the checks. This usually takes about
            10 seconds. Keep this tab open.
          </p>
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="mt-6 rounded-xl border border-red-900/25 bg-red-50 px-5 py-4 text-red-950"
      >
        <p className="font-semibold">We couldn&rsquo;t scan that page</p>
        <p className="mt-1 text-[15px] leading-relaxed">{state.error.message}</p>
        {state.error.retryAfterSeconds ? (
          <p className="mt-2 text-[15px]">
            Try again in about {formatSeconds(state.error.retryAfterSeconds)}.
          </p>
        ) : null}
      </div>
    );
  }

  return null;
}

function formatSeconds(total: number): string {
  const seconds = Math.max(1, Math.ceil(total));
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}
