/** Seconds until the next 00:00 UTC, when Cloudflare's free daily limits reset. */
export function secondsUntilUtcMidnight(now: number): number {
  const date = new Date(now);
  const nextMidnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
  return Math.max(1, Math.ceil((nextMidnight - now) / 1000));
}
