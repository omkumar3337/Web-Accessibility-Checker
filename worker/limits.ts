/**
 * The scan-result cache, stored in Workers KV.
 *
 * KV is used only for cached reports now. The launch lock, per-visitor quota and
 * daily browser-time budget live in the SQLite-backed Durable Object
 * (scan-state.ts), because KV is eventually consistent and those checks must be
 * exact. KV is a good fit for the cache: a missed or stale entry only means one
 * extra scan, never a limit violation.
 *
 * Free plan: 100,000 KV reads and 1,000 KV writes per day.
 *
 * KV writes per request (see README for the table):
 *  - successful uncached scan: 1 write (the cached report)
 *  - cache hit:                0 writes
 *  - rejected request:         0 writes
 */

import type { ScanReport } from "../shared/types";

export const SCAN_CACHE_TTL_SECONDS = 3600; // 1 hour

interface Envelope<T> {
  v: T;
  exp: number;
}

function logKvError(action: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[limits] KV ${action} failed (continuing without it): ${message}`);
}

/** Hex SHA-256 of a string, so cache keys stay short and URL-safe. */
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  let out = "";
  for (const byte of new Uint8Array(digest)) out += byte.toString(16).padStart(2, "0");
  return out;
}

/** Cache key for a scan result. Same page -> same key (fragment already stripped). */
export async function scanCacheKey(url: URL): Promise<string> {
  return `scan:${await sha256Hex(url.href)}`;
}

export async function getCachedScan(kv: KVNamespace, key: string): Promise<ScanReport | null> {
  try {
    const envelope = await kv.get<Envelope<ScanReport>>(key, "json");
    if (!envelope || typeof envelope.exp !== "number" || envelope.exp <= Date.now()) return null;
    return envelope.v ?? null;
  } catch (error) {
    logKvError("read", error);
    return null;
  }
}

export async function putCachedScan(kv: KVNamespace, key: string, report: ScanReport): Promise<void> {
  try {
    const envelope: Envelope<ScanReport> = {
      v: report,
      exp: Date.now() + SCAN_CACHE_TTL_SECONDS * 1000,
    };
    await kv.put(key, JSON.stringify(envelope), { expirationTtl: SCAN_CACHE_TTL_SECONDS });
  } catch (error) {
    // A failed cache write only means the next scan of this page is not cached.
    logKvError("write", error);
  }
}

/**
 * Who is asking? In production Cloudflare always sets cf-connecting-ip and
 * overwrites anything the client sends. Locally (wrangler dev) it is absent.
 */
export function clientIdFromRequest(request: Request): string {
  const ip = request.headers.get("cf-connecting-ip");
  return ip ? `ip:${ip}` : "local";
}
