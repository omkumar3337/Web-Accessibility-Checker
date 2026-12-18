import type { ScanState } from "./scan-state";

/** Bindings available to the Worker (configured in wrangler.jsonc). */
export interface Env {
  /** Static assets from ./dist (the Vite build). */
  ASSETS: Fetcher;
  /** Cloudflare Browser Run binding. */
  BROWSER: Fetcher;
  /** Workers KV namespace for the 1-hour scan-result cache. */
  SCAN_KV: KVNamespace;
  /** SQLite-backed Durable Object for the launch lock, quota and daily budget. */
  SCAN_STATE: DurableObjectNamespace<ScanState>;
  /**
   * Optional daily browser-time budget in milliseconds. Defaults to 9 minutes.
   * Only used by local tests; do not set it in production.
   */
  SCAN_DAILY_BUDGET_MS?: string;
}
