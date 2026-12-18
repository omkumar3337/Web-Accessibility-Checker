/**
 * ScanState — the scanner's limits, in one SQLite-backed Durable Object.
 *
 * Why a Durable Object instead of Workers KV:
 *  - KV is eventually consistent. Two requests arriving together could both read
 *    "no scan running", both consume the same quota unit, or both miss the
 *    per-visitor count. A Durable Object serialises these checks, so the launch
 *    lock and the quota are exact rather than best-effort.
 *  - Durable Objects with the SQLite storage backend are available on the
 *    Workers Free plan (100,000 requests/day, 100,000 rows written/day,
 *    5 million rows read/day, 5 GB stored, reset at 00:00 UTC).
 *
 * One global instance (`getByName("global")`) owns:
 *  - the 20-second launch cooldown (free plan: one new browser per 20 seconds),
 *  - the per-visitor quota (3 browser scans per 10 minutes),
 *  - an estimated daily browser-time budget. Cloudflare's hard cap is 10
 *    browser-minutes/day; we stop at 9 minutes so the last scan cannot push the
 *    account over the limit. The hard cap is still enforced by Browser Run.
 *
 * Storage layout (two tables, so a normal scan writes only 3 rows):
 *   state   one row: current UTC day, browser ms used, scans, launch token
 *   clients one row per visitor: count + window end
 *
 * KV is now used only for the 1-hour scan-result cache. See limits.ts.
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import { secondsUntilUtcMidnight } from "./time";

export const LAUNCH_COOLDOWN_MS = 20_000; // free plan: 1 new browser per 20 seconds
export const RATE_LIMIT_WINDOW_MS = 600_000; // 10 minutes
export const RATE_LIMIT_MAX_SCANS = 3;

/** Cloudflare's free allowance is 10 browser-minutes/day; stop one minute early. */
export const DEFAULT_DAILY_BROWSER_BUDGET_MS = 9 * 60_000;

/** Ignore absurd durations (for example a clock jump) when recording usage. */
const MAX_RECORDED_BROWSER_MS = 10 * 60_000;

export type BeginDenyReason = "rate_limited" | "busy" | "daily_limit";

export type BeginScanResult =
  | { ok: true; token: string; rowsRead: number; rowsWritten: number }
  | {
      ok: false;
      reason: BeginDenyReason;
      retryAfterSeconds: number;
      rowsRead: number;
      rowsWritten: number;
    };

export interface FinishScanResult {
  /** Rows written by this call (0 when the token is stale). */
  rowsWritten: number;
}

export interface ScanStateStats {
  day: string;
  browserMs: number;
  scans: number;
  lastLaunchAt: number | null;
  dailyBudgetMs: number;
  cooldownMs: number;
  rateLimitMax: number;
  rateLimitWindowMs: number;
  now: number;
}

interface StateRow extends Record<string, string | number | null> {
  id: number;
  day: string;
  browser_ms: number;
  scans: number;
  last_launch_at: number | null;
  launch_token: string | null;
}

interface ClientRow extends Record<string, string | number | null> {
  count: number;
  reset_at: number;
}

interface QueryResult<T> {
  rows: T[];
  rowsRead: number;
  rowsWritten: number;
}

/** UTC date key, e.g. "2026-12-18". The free browser allowance resets at 00:00 UTC. */
function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export class ScanState extends DurableObject<Env> {
  private readonly dailyBudgetMs: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    const configured = Number(env.SCAN_DAILY_BUDGET_MS);
    this.dailyBudgetMs =
      Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_DAILY_BROWSER_BUDGET_MS;

    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS state (
         id INTEGER PRIMARY KEY CHECK (id = 1),
         day TEXT NOT NULL,
         browser_ms INTEGER NOT NULL DEFAULT 0,
         scans INTEGER NOT NULL DEFAULT 0,
         last_launch_at INTEGER,
         launch_token TEXT
       )`,
    );
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS clients (
         client_id TEXT PRIMARY KEY,
         count INTEGER NOT NULL,
         reset_at INTEGER NOT NULL
       )`,
    );
    ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO state (id, day, browser_ms, scans) VALUES (1, '', 0, 0)`,
    );
  }

  /** Run one statement and return its rows plus the exact row counters. */
  private query<T extends Record<string, string | number | null>>(
    sql: string,
    ...bindings: (string | number | null)[]
  ): QueryResult<T> {
    const cursor = this.ctx.storage.sql.exec<T>(sql, ...bindings);
    const rows = cursor.toArray();
    const rowsRead = cursor.rowsRead;
    const rowsWritten = cursor.rowsWritten;
    cursor.close();
    return { rows, rowsRead, rowsWritten };
  }

  private readState(): StateRow {
    const result = this.query<StateRow>(
      "SELECT id, day, browser_ms, scans, last_launch_at, launch_token FROM state WHERE id = 1",
    );
    const row = result.rows[0];
    if (!row) throw new Error("ScanState: state row is missing");
    return row;
  }

  /**
   * Atomically decide whether a browser may start. On success it reserves the
   * launch slot and counts one scan against the visitor's quota.
   *
   * The caller must follow up with finishScan() if a browser was launched, or
   * abortScan() if it was not. Both release the slot via the token.
   */
  async beginScan(clientId: string, now: number): Promise<BeginScanResult> {
    return this.ctx.storage.transactionSync(() => {
      const today = utcDay(now);
      const state = this.readState();
      let rowsWritten = 0;

      // A new UTC day resets the daily budget and any stale launch lock.
      const sameDay = state.day === today;
      const browserMs = sameDay ? state.browser_ms : 0;
      const scans = sameDay ? state.scans : 0;
      const lastLaunchAt = sameDay ? state.last_launch_at : null;

      // 1. Conservative daily budget. The hard cap is Cloudflare's 10 minutes.
      if (browserMs >= this.dailyBudgetMs) {
        return {
          ok: false,
          reason: "daily_limit",
          retryAfterSeconds: secondsUntilUtcMidnight(now),
          rowsRead: 1,
          rowsWritten: 0,
        };
      }

      // 2. Free plan: only one new browser every 20 seconds.
      if (lastLaunchAt !== null && now - lastLaunchAt < LAUNCH_COOLDOWN_MS) {
        return {
          ok: false,
          reason: "busy",
          retryAfterSeconds: Math.max(1, Math.ceil((LAUNCH_COOLDOWN_MS - (now - lastLaunchAt)) / 1000)),
          rowsRead: 1,
          rowsWritten: 0,
        };
      }

      // 3. Per-visitor quota. Cached repeats never reach this code.
      const client = this.query<ClientRow>(
        "SELECT count, reset_at FROM clients WHERE client_id = ?",
        clientId,
      );
      const existing = client.rows[0];
      const active = existing !== undefined && existing.reset_at > now ? existing : null;
      if (active !== null && active.count >= RATE_LIMIT_MAX_SCANS) {
        return {
          ok: false,
          reason: "rate_limited",
          retryAfterSeconds: Math.max(1, Math.ceil((active.reset_at - now) / 1000)),
          rowsRead: 1 + client.rowsRead,
          rowsWritten: 0,
        };
      }

      // 4. Allowed. Count the scan and reserve the launch slot in the same
      //    transaction, so a concurrent request sees either the quota or the lock.
      const nextCount = active !== null ? active.count + 1 : 1;
      const nextResetAt = active !== null ? active.reset_at : now + RATE_LIMIT_WINDOW_MS;
      const clientWrite = this.query(
        `INSERT INTO clients (client_id, count, reset_at) VALUES (?, ?, ?)
         ON CONFLICT(client_id) DO UPDATE SET count = excluded.count, reset_at = excluded.reset_at`,
        clientId,
        nextCount,
        nextResetAt,
      );
      rowsWritten += clientWrite.rowsWritten;

      const token = crypto.randomUUID();
      const stateWrite = this.query(
        `UPDATE state
            SET day = ?, browser_ms = ?, scans = ?, last_launch_at = ?, launch_token = ?
          WHERE id = 1`,
        today,
        browserMs,
        scans,
        now,
        token,
      );
      rowsWritten += stateWrite.rowsWritten;

      return { ok: true, token, rowsRead: 1 + client.rowsRead, rowsWritten };
    });
  }

  /**
   * Record a completed browser session. Keeps the launch timestamp so the
   * 20-second cooldown still applies, and adds the measured browser time to
   * today's estimate.
   */
  async finishScan(token: string, browserMs: number, now: number): Promise<FinishScanResult> {
    return this.ctx.storage.transactionSync(() => {
      const state = this.readState();
      if (state.launch_token !== token) return { rowsWritten: 0 };

      const today = utcDay(now);
      const sameDay = state.day === today;
      const measured = Math.max(0, Math.min(Math.round(browserMs), MAX_RECORDED_BROWSER_MS));
      const write = this.query(
        `UPDATE state
            SET day = ?, browser_ms = ?, scans = ?, launch_token = NULL
          WHERE id = 1`,
        today,
        (sameDay ? state.browser_ms : 0) + measured,
        (sameDay ? state.scans : 0) + 1,
      );
      return { rowsWritten: write.rowsWritten };
    });
  }

  /**
   * The browser never started (bad DNS, launch failure, …). Release the launch
   * slot and give the quota unit back. The token check prevents an old request
   * from releasing a newer scan's lock.
   */
  async abortScan(token: string, clientId: string, now: number): Promise<FinishScanResult> {
    return this.ctx.storage.transactionSync(() => {
      const state = this.readState();
      if (state.launch_token !== token) return { rowsWritten: 0 };

      let rowsWritten = 0;
      const stateWrite = this.query(
        "UPDATE state SET last_launch_at = NULL, launch_token = NULL WHERE id = 1",
      );
      rowsWritten += stateWrite.rowsWritten;

      const client = this.query<ClientRow>(
        "SELECT count, reset_at FROM clients WHERE client_id = ?",
        clientId,
      );
      const existing = client.rows[0];
      if (existing !== undefined && existing.reset_at > now && existing.count > 0) {
        const clientWrite = this.query(
          "UPDATE clients SET count = ? WHERE client_id = ?",
          existing.count - 1,
          clientId,
        );
        rowsWritten += clientWrite.rowsWritten;
      }
      return { rowsWritten };
    });
  }

  /** Read-only snapshot used by local tests and the health check. */
  async getStats(now: number): Promise<ScanStateStats> {
    const state = this.readState();
    const today = utcDay(now);
    return {
      day: state.day,
      browserMs: state.day === today ? state.browser_ms : 0,
      scans: state.day === today ? state.scans : 0,
      lastLaunchAt: state.last_launch_at,
      dailyBudgetMs: this.dailyBudgetMs,
      cooldownMs: LAUNCH_COOLDOWN_MS,
      rateLimitMax: RATE_LIMIT_MAX_SCANS,
      rateLimitWindowMs: RATE_LIMIT_WINDOW_MS,
      now,
    };
  }
}
