/**
 * Cloudflare Worker entry point.
 *
 * One Worker serves both:
 *   - the static site (Vite build in ./dist, via the ASSETS binding)
 *   - the API under /api/*
 *
 * wrangler.jsonc sets run_worker_first to ["/api/*"], so only API requests
 * invoke this script. Everything else is served from static assets directly.
 */

import type { Env } from "./env";
import { jsonResponse } from "./errors";
import { handleScan } from "./scan-route";

export type { Env };
// Durable Object class declared in wrangler.jsonc under "exports".
export { ScanState } from "./scan-state";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return jsonResponse({ code: "not_found", message: "Use GET for /api/health." }, 405, {
          allow: "GET",
        });
      }
      return jsonResponse({ ok: true, service: "accesscheck", time: new Date().toISOString() });
    }

    if (url.pathname === "/api/scan") {
      if (request.method !== "POST") {
        return jsonResponse({ code: "not_found", message: "Use POST for /api/scan." }, 405, {
          allow: "POST",
        });
      }
      return handleScan(request, env);
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ code: "not_found", message: "Unknown API endpoint." }, 404);
    }

    // Not an API route. With run_worker_first = ["/api/*"] this is only reached
    // if the routing config changes; serve the asset / SPA shell anyway.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
