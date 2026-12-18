/** Small formatting helpers shared by the report UI. */

const integerFormat = new Intl.NumberFormat();

export function formatNumber(value: number): string {
  return integerFormat.format(Math.max(0, Math.round(value)));
}

/** Human-readable local date and time, e.g. "18 Dec 2026, 14:23". */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

/** Short scan duration: "840 ms", "1.5 s" or "12 s". */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "under a second";
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  const seconds = ms / 1000;
  if (seconds < 10) return `${seconds.toFixed(1)} s`;
  return `${Math.round(seconds)} s`;
}

/** Only allow http(s) links built from report data; anything else is rendered as plain text. */
export function safeHttpUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Hostname for display in a PDF title, e.g. "example.com". */
export function hostnameOf(raw: string): string {
  const safe = safeHttpUrl(raw);
  if (!safe) return "page";
  try {
    return new URL(safe).hostname.replace(/^www\./, "");
  } catch {
    return "page";
  }
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}
