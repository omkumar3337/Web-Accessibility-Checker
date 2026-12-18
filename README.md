# AccessCheck — website accessibility checker

Paste a public URL and get accessibility problems grouped by severity, with plain-English
explanations, the failing elements, example fixes and a printable PDF report.

Built for small web design agencies. Free to run on Cloudflare's Workers Free plan.

[![Deploy to Cloudflare Workers](https://github.com/omkumar3337/Web-Accessibility-Checker/actions/workflows/deploy.yml/badge.svg)](https://github.com/omkumar3337/Web-Accessibility-Checker/actions/workflows/deploy.yml)

> **Automated checks are a starting point, not a verdict.** This scan can only find some
> accessibility problems. Passing it does not prove that a page is accessible or complies
> with WCAG or the Equality Act.

## Stack

| Part | Choice |
| --- | --- |
| Frontend | React 19 + Vite 8 + TypeScript 7 + Tailwind CSS 4 |
| Hosting / API | One Cloudflare Worker: static assets + `/api/*` |
| Browser | Cloudflare Browser Run via `@cloudflare/puppeteer` (browser binding `BROWSER`) |
| Checks | `axe-core` injected into the page (runs inside the remote browser, not in the Worker) |
| PDF | Browser print-to-PDF from a print stylesheet (no PDF library) |

## Status

- [x] **Step 1 — Setup.** Project scaffold, Worker serving the SPA and `/api/health`, home page shell, error handling.
- [x] **Step 2 — Scan API.** `POST /api/scan` opens the page in Browser Run, runs axe-core inside the page, returns a trimmed report; URL guard, 1-hour KV cache, SQLite Durable Object limits (20 s launch cooldown, per-visitor quota, 9-minute daily browser budget) and plain-English explanations.
- [x] **Step 2b — Hardening checks.** Limits moved from KV to a Durable Object, KV writes counted, URL-guard coverage tested against live pages, and a live deployment measured (temporary unclaimed Cloudflare preview account — see "Deployment status").
- [x] **Step 3 — Results UI.** Report view grouped Critical → Serious → Moderate → Minor, with severity counts, failing elements, plain-English what/who/fix, example code and rule links; zero-issue, cached and error states; keyboard and mobile tested.
- [x] **Step 4 — Printable report.** "Save as PDF" calls the browser print dialog; a print stylesheet hides the page chrome and shows a clean report with the disclaimer and rule URLs.
- [x] **Step 5 — Deploy + docs.** Verified locally, on two temporary preview `workers.dev` deployments (both expired unclaimed), and on the live deployment in the project's own Cloudflare account; see "Deployment status".
- [x] **GitHub hosting.** Source pushed to [omkumar3337/Web-Accessibility-Checker](https://github.com/omkumar3337/Web-Accessibility-Checker) (`main`); the GitHub Actions workflow runs `npm ci` and `npm run build` on every push.
- [x] **Cloudflare live deploy.** Live at <https://website-accessibility-checker.website-accessibility-checker.workers.dev> since 2026-12-18 11:59:09 UTC (version `7a383d39-8d00-433b-95fe-dbe2cb99ef88`); production `SCAN_KV` id is pinned in `wrangler.jsonc`.
- [ ] **CI auto-deploy secrets.** Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` under repo **Settings → Secrets and variables → Actions**, then re-run the workflow. Until then the workflow stays green and skips the deploy with a notice.

## Run locally

Requires Node.js 20+ (developed on Node 24) and npm.

```sh
npm install
```

**Option A — one process (closest to production):**

```sh
npm run build     # type-check + build the frontend into ./dist
npm run worker    # wrangler dev: serves ./dist and /api/* at http://localhost:8787
```

**Option B — hot reload for UI work (two terminals):**

```sh
npm run worker    # terminal 1: API + built assets on http://localhost:8787
npm run dev       # terminal 2: Vite on http://localhost:5180, proxies /api to 8787
```

Then open <http://localhost:5180> (Option B) or <http://localhost:8787> (Option A).

The dev server uses port **5180** on purpose so it does not collide with other Vite
projects on the same machine.

> **Local note:** `wrangler dev` runs the browser on your own machine. The first scan
> downloads a headless Chrome (slow, one time) and the first launch can time out while
> Chrome warms up — if the very first scan says the browser could not start, just try
> again. In production, Browser Run runs the browser on Cloudflare's network.
> `wrangler dev` can also log OTLP-export timeouts and restart its local runtime; that
> is a local emulator issue (it never appeared in production logs) — just retry.

## API

| Endpoint | What it does |
| --- | --- |
| `GET /api/health` | `{ ok: true, service: "accesscheck", time }` |
| `POST /api/scan` | Body `{ "url": "https://example.com" }`. Returns a `ScanReport` (see `shared/types.ts`). |

`POST /api/scan` responses:

| Status | `code` | When |
| --- | --- | --- |
| 200 | — | Report returned. Header `x-scan-cache: HIT` means it came from the 1-hour cache (`cached: true` in the body, no browser opened, no quota used, no KV write). `MISS` means a new scan. |
| 400 | `invalid_url` | Not a URL, not http/https, credentials in the URL, or the domain does not exist. (Quota is refunded, no KV write.) |
| 400 | `blocked_url` | Private, local or internal address, non-standard port, or a public URL that redirected to one. |
| 429 | `busy` | A scan is already running, or a browser was launched less than 20 seconds ago. `retryAfterSeconds` says how long to wait. No quota used. |
| 429 | `rate_limited` | More than 3 new scans from one visitor in 10 minutes. Cached repeat scans still work. |
| 502 | `scan_failed` | The page could not be loaded, timed out (20 s), was not HTML, returned HTTP 4xx/5xx, or blocked the checks. |
| 503 | `daily_limit` | The 9-minute soft daily browser budget (inside Cloudflare's free 10-minute allowance) is used up. `Retry-After` is seconds until 00:00 UTC. |
| 500 | `internal` | Unexpected error. |

Every error body is `{ "code": "...", "message": "..." }`, and `message` is written to be
shown to the visitor as-is. `Retry-After` is set on 429 and `daily_limit` 503 responses.

## The report (Results UI and PDF)

After a scan finishes the page shows one report (`src/components/ResultsReport.tsx`):

- **Summary:** total problems and failing elements, the page title and scan URL, scan time,
  axe-core version, and a "Cached result" note when the answer came from the KV cache.
  Four **severity tiles** (Critical, Serious, Moderate, Minor) show the number of rules and
  failing elements at each level; tiles with problems link to that severity group.
- **Severity groups** run Critical → Serious → Moderate → Minor, each with a one-line
  meaning and its issue cards.
- **Each issue card** shows the severity badge, WCAG criteria tags, the axe rule id, a plain
  title, **What is wrong**, **Who it affects**, **How to fix it**, an **Example fix** with a
  Copy button, and the **failing elements** up to the 3 examples kept per rule (selector,
  HTML snippet, why it failed; a "Showing 3 of N" line when more were found). A **rule
  documentation** link points to Deque's axe rule page. Explanations come from
  `shared/explanations.ts` for common rules, with axe-core's own text as fallback (the card
  says which was used).
- **Truncation notice:** when axe found more than 40 rules or more than 3 examples per rule,
  the API sets `truncated: true` and the report says only the first examples are shown and to
  scan again after fixing them.
- **Zero-issue state:** says automated rules found no problems in the rules tested, then
  repeats that this does not mean the page is accessible. No report ever shows a
  "compliant" or "passes" badge.
- **Other states:** client-side URL errors appear under the field (`aria-invalid`, linked by
  `aria-describedby`, focus returned to the input). API errors appear in a `role="alert"`
  box using the server's plain message, plus "Try again in about N minutes" when
  `retryAfterSeconds` is present (busy, rate limited, daily limit).

Everything that comes from the scanned page (title, URL, selectors, HTML snippets, failure
summaries) is rendered as text by React, never as HTML. On mobile the cards stack to one
column (tested at 390 × 844 with no horizontal overflow).

### The app's own accessibility

- One `h1`, then `h2` for the report, `h3` for severity sections, `h4` for issue titles and
  `h5` for failing elements; the severity toolbar has its own `h3`.
- Skip link, labelled URL field with hint, visible 3px focus ring, ≥ 4.5:1 text contrast,
  status messages via `role="status"` / `role="alert"`, and `prefers-reduced-motion`
  support.
- When a scan finishes, keyboard and screen-reader focus moves to the report heading
  (`tabindex="-1"`), so the result is announced without scrolling past the whole page.
- Copy buttons say "Copied" and announce it politely; if the Clipboard API is unavailable
  they tell the user to select and copy the text.
- External links open in a new tab with `rel="noopener noreferrer"` and a screen-reader
  note.

### Printable PDF report

- **Save as PDF** in the report header calls `window.print()`. In the browser dialog choose
  **Save as PDF** (on macOS: PDF → Save as PDF). No PDF library, API or paid service is
  involved.
- The print rules live in `src/index.css` (`@media print`): A4 pages with 14 × 13 mm margins,
  white background, and the home page chrome, form, status, features and footer are hidden
  with `print:hidden`. Only the report is printed.
- Headings avoid a break right after them, summary tiles, failing-element cards, code
  blocks and the disclaimer avoid splitting, and long code/HTML wraps instead of clipping.
- The rule-documentation URL is shown in print only (hidden on screen behind the link), and
  `beforeprint`/`afterprint` temporarily set `document.title` so the suggested PDF filename
  is `AccessCheck report - <host> - <date>`.
- The printed report ends with the full disclaimer and a plain note on how the scan worked.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5180 (proxies `/api` to `127.0.0.1:8787`) |
| `npm run worker` | `wrangler dev` — runs the Worker and serves `./dist` on port 8787 |
| `npm run axe` | Embeds `node_modules/axe-core/axe.min.js` as a string module for the Worker (runs automatically before `dev`, `worker`, `typecheck` and `build`) |
| `npm run typecheck` | Type-checks the frontend and the Worker separately |
| `npm run build` | Type-check, then build the frontend into `./dist` |
| `npm run deploy` | Build, then `wrangler deploy` to `*.workers.dev` |

## Project layout

```
worker/                    Cloudflare Worker (API) — TypeScript, bundled by Wrangler
  index.ts                 router: /api/* and health check
  scan-route.ts            POST /api/scan: validation, cache, limits, error mapping
  scan.ts                  opens the page in Puppeteer, guards requests, runs axe, builds the report
  in-page-axe.ts           function sent INTO the page to run axe and trim results (returns JSON string)
  axe-source.generated.ts  auto-generated embed of axe.min.js (git-ignored)
  url-guard.ts             SSRF protection: URL checks, DNS-over-HTTPS check, per-request guard
  limits.ts                KV: 1-hour scan-result cache, cache key, visitor id
  scan-state.ts            SQLite Durable Object: launch lock, per-visitor quota, daily browser budget
  time.ts                  seconds until the next 00:00 UTC (daily limits reset)
  errors.ts                AppError + JSON response helpers
  env.ts                   Worker binding types (Env)
scripts/
  build-axe-source.mjs     generates worker/axe-source.generated.ts from axe-core
shared/                    code shared by the UI and the Worker
  types.ts                 ScanReport, Issue, Severity, error codes, disclaimer text
  explanations.ts          plain-English explanations for common axe rules
src/                       React app (built by Vite)
  App.tsx                  home page, form state and scan flow
  components/
    UrlForm.tsx            URL field, submit button, client-side error message
    ScanStatus.tsx         scanning status and API error alert
    Disclaimer.tsx         "not a verdict" callout (reused in the report)
    ResultsReport.tsx      finished report: summary tiles, severity groups, Save as PDF
    IssueCard.tsx          one failed rule: what/who/fix, example code, failing elements, rule link
    CopyButton.tsx         copy-to-clipboard button with announced feedback
  lib/
    api.ts                 fetch wrapper for POST /api/scan
    scan-state.ts          idle / scanning / done / error state type
    severity.ts            severity labels, meanings and colour classes
    format.ts              number, date, duration and URL helpers
public/                    static files copied as-is (favicon, robots.txt)
.github/workflows/
  deploy.yml               GitHub Actions: on push to main (or manual run), build and deploy to Cloudflare
wrangler.jsonc             Worker config: static assets, browser binding, KV, Durable Object bindings
vite.config.ts             Vite config: React, Tailwind, /api proxy
```

## Free-plan limits this design works within

Verified against Cloudflare's docs on 2026-12-17/18:

| Limit | Free plan |
| --- | --- |
| Browser time (Browser Run) | 10 minutes per day, hard cap (resets 00:00 UTC) |
| Concurrent browsers | 3 |
| New browser instances | 1 every 20 seconds |
| Worker CPU time | 10 ms per request |
| Worker requests | 100,000 per day |
| Static assets | free, unlimited requests |
| Workers KV | 100,000 reads, 1,000 writes per day; 1 GB stored |
| Durable Objects (SQLite backend) | 100,000 requests/day, 100,000 rows written/day, 5 million rows read/day, 13,000 GB-s/day, 5 GB stored |

KV and Durable Objects have separate, independent free allowances.

### Where each limit is enforced

| Job | Where | Why there |
| --- | --- | --- |
| Launch lock (one scan at a time + 20 s cooldown) | `ScanState` Durable Object | Must be exact; two concurrent requests cannot both win |
| Per-visitor quota (3 new scans / 10 min per IP) | `ScanState` Durable Object | Must be exact; concurrent requests cannot both grab "the last" slot |
| Daily browser budget (9 min soft cap) | `ScanState` Durable Object | Global counter, stops one minute before the hard cap |
| Browser-minutes (10 min/day) | Cloudflare Browser Run | Hard cap, enforced by the platform |
| Scan-result cache (1 hour) | Workers KV (`SCAN_KV`) | A miss or stale entry only costs one extra scan, so eventual consistency is fine |

Why not KV for the limits? Workers KV is eventually consistent with no compare-and-set, so
two requests arriving together could both see "no scan running" or both read the same quota
count. A Durable Object serialises every check in one transaction. Cloudflare's Cache API is
not used because its docs say operations on `*.workers.dev` "will have no impact".

**Durable Object storage layout** (`worker/scan-state.ts`): one global instance
(`getByName("global")`) with two SQLite tables — `state` (one row: UTC day, browser ms used,
scan count, last launch time, current launch token) and `clients` (one row per visitor IP:
count and window reset time). A successful scan writes 3 rows for a returning visitor
(4 the first time, because the new client row also writes its index entry); a refused
request writes 0 rows.

### KV writes and DO rows per request (measured locally)

| Request | KV reads | KV writes | DO rows read | DO rows written |
| --- | --- | --- | --- | --- |
| Successful new scan (returning visitor) | 1 | 1 (cached report) | 3 | 3 |
| Successful new scan (visitor's first-ever scan) | 1 | 1 | 2 | 4 |
| Repeat scan within 1 hour (cache HIT) | 1 | 0 | 0 | 0 |
| Rejected before any network: bad JSON, wrong content type, invalid or blocked URL | 0 | 0 | 0 | 0 |
| Rejected after DNS check fails or the domain does not resolve | 1 | 0 | 2–4 | 4–5 (begin + abort: quota refunded, launch slot released) |
| Rejected: busy or daily limit | 1 | 0 | 1 | 0 |
| Rejected: rate limited | 1 | 0 | 2 | 0 |
| Scan failed after the browser launched (timeout, non-HTML, 4xx, blocked redirect) | 1 | 0 | 3 | 3–4 (browser time still counted) |

Notes on the counters:

- The DO returns the exact row counts from SQLite; `console.log` events print
  `doRowsRead` for the begin phase only (2 when the visitor already has a quota row, 1
  otherwise) plus rows written for the whole request.
- "Rows written" follows SQLite's count including index entries, so the first insert of a
  visitor into `clients` counts 2 (table row + primary-key index); later quota updates
  count 1. That is why a first-ever scan writes 4 rows and later ones write 3.
- An early failure *after* `beginScan` calls `abortScan`, which decrements the visitor's
  count and clears the launch slot, but its writes still count against the DO's daily
  rows-written allowance. Refused requests (`busy`, `rate_limited`, `daily_limit`) write
  nothing at all.
- Refused requests also cost 1 KV read (the cache lookup). That is 1 of 100,000/day.

The KV write budget (1,000/day) is therefore never the bottleneck: only successful uncached
scans write, so 1,000 writes = 1,000 cached reports. The real ceiling is the 10 daily
browser-minutes. The live demo pages took 2.6–4.3 s of browser time each (the six
successful live scans averaged 3.4 s), which would allow roughly 130–200 new
scans/day under the 9-minute soft budget; slower or heavier pages reduce that. The DO
budget (100,000 rows written/day) is far above it: even 200 scans × 4 rows is 800 rows,
and refused requests write nothing.

### How the app stays inside them

- **Browser closed after every scan.** `scanWithBrowser()` closes the browser in a `finally`
  block, so even a failed scan does not leave a session open.
- **Timeouts on every step.** 20 s navigation, 3 s settle wait, 10 s to inject axe, 15 s to
  run axe.
- **Cache.** Results are stored in Workers KV for 1 hour. Re-scanning a page returns from the
  cache before the Durable Object is even called: no browser, no quota, no DO rows, no KV write.
- **Per-visitor limit.** 3 new scans per 10 minutes per IP. Only scans that actually get a
  launch slot count; if the domain fails DNS or the browser never starts, `abortScan()`
  releases the slot and refunds the unit in the same transaction. Cached repeats are allowed
  even while rate limited.
- **Launch lock + cooldown.** A scan holds the launch slot from `beginScan()` (so concurrent
  requests get "busy" instead of a second browser), and `last_launch_at` enforces the free
  plan's 20-second gap between launches. During the gap the API answers 429 `busy` with a
  `Retry-After` instead of letting Cloudflare reject the launch.
- **Daily soft budget.** Each finished scan adds its measured browser time (launch to close)
  to today's total. At 9 minutes (configurable locally with `SCAN_DAILY_BUDGET_MS`) new
  scans are refused with 503 `daily_limit` and a `Retry-After` until 00:00 UTC, leaving a
  one-minute margin under the hard cap. If Cloudflare's cap is hit first, its 429 is still
  translated into the same `daily_limit` message.
- **Capacity.** Browser time is the scarce resource. On the live demo pages each successful
  scan used 2.6–4.3 s of measured browser time (average 3.4 s), so the 9-minute soft budget
  allows roughly 130–200 new scans/day at that rate; heavier pages use more. Local
  `wrangler dev` timings
  (10–15 s or more per scan) are much slower and not representative.

## Security notes

The scanner opens arbitrary public URLs, so the URL guard (`worker/url-guard.ts`) works in
three layers:

1. **Before any network call:** only `http://` and `https://`; no embedded usernames or
   passwords; only ports 80 and 443; reject private/reserved IPv4 and IPv6 literals
   (including decimal/hex forms the URL parser normalises, `::1`, `fc00::/7`, `fe80::/10`,
   `::ffff:` mapped addresses); reject `localhost`, `*.localhost`, `*.local`,
   `*.internal`, `*.home.arpa` and single-label hostnames.
2. **DNS-over-HTTPS lookup (fails closed):** every address the hostname resolves to must be
   public, otherwise the scan stops before a browser starts.
3. **Inside the browser:** every request the page makes passes the same checks — the initial
   navigation, redirects, iframes, scripts, stylesheets, images, fonts and XHR/fetch. Non-web
   schemes (`file:`, `data:` navigations, …) are blocked, media is skipped, dialogs are
   dismissed and popups are closed before they can navigate. The final URL after redirects
   must also be public: when the request guard already cleared that host (the normal case)
   its verdict is reused, otherwise a fresh DNS check is made.

   Coverage beyond request interception:

   - **Service workers:** `page.setBypassServiceWorker(true)` so a page's service worker
     cannot serve requests from its own cache or fetch outside the guard.
   - **Cross-origin iframes / out-of-process iframes:** Puppeteer applies its Fetch
     interception to every CDP session/target it attaches, so frames get the same guard.
     The guard test page below proves the iframe request is intercepted and blocked.
   - **WebSockets:** Puppeteer's Fetch interception does not see `ws://` / `wss://`
     handshakes, so the scanner blocks both schemes outright through CDP
     (`Network.setBlockedURLs`) — an accessibility scan never needs a socket.
   - **Popups:** `window.open` is replaced with a no-op before any page script runs, and the
     `popup` event is still closed as a second line of defence.

   Which requests were checked and blocked is logged per scan (bounded sample): the
   `request_blocked` events (host, resource type, whether it was a navigation) and the
   `scan_guard` summary (total / allowed / blocked / skipped by type).

### Guard coverage check (performed locally and on the live deployment)

**Test page 1** (`https://api.pastes.dev/ULJfbPvGq7`, "Guard coverage test v2") contains a
script from `http://127.0.0.1/blocked-script.js`, a second script from
`http://localtest.me/blocked-script2.js`, an iframe from
`http://169.254.169.254/latest/meta-data/`, an image from `http://localtest.me/blocked.png`
(a public domain name that resolves to 127.0.0.1) and an image from `http://10.0.0.1/blocked.png`.

**Test page 2** (`https://api.pastes.dev/eXsKUG5xWg`, "Guard redirect test v2") has
subresources that are public URLs at first but redirect to private hosts: script →
`http://127.0.0.1/x.js`, iframe → `http://169.254.169.254/latest/meta-data`, image →
`http://localtest.me/x.png`. It also calls `window.open("http://169.254.169.254/...")`
and `new WebSocket("ws://169.254.169.254/")`.

Results — the same on local `wrangler dev` and the live deployment (exact log lines under
"Measured results"):

| Test | Guard summary | Blocked requests (from `request_blocked` logs) |
| --- | --- | --- |
| Page 1 (direct private targets) | `requests 9, allowed 5, blocked 4` — script 1, image 2, document 1 | script `127.0.0.1`; images `localtest.me` and `10.0.0.1`; document (iframe) `169.254.169.254` |
| Page 2 (public → private redirects) | `requests 11, allowed 8, blocked 3` — script 1, image 1, document 1 | script `127.0.0.1`; image `localtest.me`; document (iframe) `169.254.169.254` |
| Main-frame redirect to `169.254.169.254` | 400 `blocked_url`, "That page tried to reach a private, local or internal address, so the scan was stopped." | `document`, `navigation: true`, host `169.254.169.254` |
| Public name resolving to a private IP (`https://localtest.me`) | 400 `blocked_url` before any browser launch (DoH layer) | no browser started |
| Non-existent domain (`*.invalid`) | 400 `invalid_url` before any browser launch | no browser started |

Both test pages still scanned successfully (200, 0 axe issues — they are bare test pages).
Three details worth knowing:

- **Page 2 only produced one blocked `document`**, not two: the iframe redirect was blocked,
  and `window.open` did not create a second navigation because it is a no-op.
- **Page 1's second script was never requested.** Chrome refuses active mixed content (an
  `http://` script inside an `https://` page) before the request reaches the guard, so the
  guard only sees one script. The `localtest.me` hostname itself is still shown blocked via
  the corresponding image request. This is a browser behaviour, not a gap in the guard.
- **The WebSocket attempt does not appear in the request counts.** Puppeteer's request
  interception does not see `ws://`/`wss://` handshakes, which is why `Network.setBlockedURLs`
  blocks the whole scheme through CDP; no socket connection was made.

Scanned pages are treated as untrusted: the API returns only trimmed text fields (selector,
HTML snippet, messages) and the UI renders them as text, never as HTML.

Known limits (honest caveats):

- **DNS rebinding remains a gap.** The guard checks what DNS-over-HTTPS says when it asks,
  and request interception checks the URL again — but the browser resolves the hostname
  itself, separately, when it connects. A domain that gives public addresses to our lookup
  and a private address to the browser could get one request through. The browser runs on
  Cloudflare's network (not inside a private network), which limits the impact.
- **WebSocket blocking is by scheme**, not by URL guard: all `ws://` and `wss://` are
  blocked, public or private.
- **Popups** are disabled through a script injected before page scripts, with the `popup`
  event as backstop; a page could still try to navigate its own main frame (which is
  guarded like any other navigation).
- The Durable Object limits are exact for a single global instance, which is what is
  deployed (`getByName("global")`). KV cache entries are eventually consistent (propagation
  usually fast, up to 60 seconds), so a repeat scan might miss the cache and run a fresh scan.

## Measured results

Recorded on 2026-12-18 (UTC). Local numbers come from `wrangler dev` on this Windows
machine (headless Chrome started locally by Miniflare) and are wall-clock timings, not
production CPU measurements. Live numbers come from `wrangler tail --format json` and
HTTP/browser checks on the temporary preview deployments and the production deployment.

### Local verification (fresh state)

| Check | Result |
| --- | --- |
| Concurrent requests: two fresh visitors, two uncached URLs, 400 ms apart | Winner: 200 MISS in 18,505 ms — `durationMs 12773`, `browserMs 14639`, 2 requests, 0 blocked, begin-phase `doRowsRead 1`, `doRowsWritten 4`, 1 KV key added. Loser: 429 `busy` in 472 ms, `retryAfterSeconds 20`; log `scan_denied reason=busy doRowsRead=1 doRowsWritten=0`. |
| Daily soft budget (test run with `SCAN_DAILY_BUDGET_MS=3000`) | After the winner's 14.6 s browser session, a new URL got 503 `daily_limit` in 418 ms with `Retry-After: 54479` (seconds to 00:00 UTC, within 1 s of the expected value); log `scan_denied reason=daily_limit doRowsRead=1 doRowsWritten=0`; no KV key added. |
| Cached repeat while daily-limited | 200 HIT in 589 ms; exactly 1 KV key existed at the end. |
| Blocked private URL while daily-limited | 400 `blocked_url` in 268 ms. |
| Guard-page test (local, before the last DoH fix) | Page 1: `requests 9, allowed 5, blocked 4` (`script 1, image 2, document 1`). Page 2: `requests 11, allowed 8, blocked 3` (`script 1, image 1, document 1`). Same block lists as the live run below. |
| SSRF main-frame redirect (local) | 400 `blocked_url` in 7,790 ms; `scan_failed_after_launch`, `browserMs 6994`, `errorCode blocked_url`, 0 KV writes. |
| Earlier local page scans (W3C bad demo / example.com) | W3C bad demo: 8 issues (2 critical, 4 serious, 2 moderate, 0 minor); example.com: 3 moderate. Local scans took 13–75 s of wall time and the first DoH lookup/browser launch was unreliable — not production numbers. |

The final local suite passed 26/26 checks (concurrency, daily budget, cache and validation).
An earlier 40-check validation/URL-guard suite also passed locally; after the last guard
change it was re-run against the live deployment: 38/40 in the first pass, then the two
remaining cases (public DNS name resolving to a private IP, non-existent domain) passed
once the per-IP quota window reset — 40/40 behaviours seen live. Local `wrangler dev`
occasionally logged OTLP export timeouts and restarted its local runtime; retries succeeded
and the live logs never showed this.

### Live deployment results (earlier preview deployment, 08:52–09:05 UTC)

These checks ran against the earlier temporary preview deployment
(`website-accessibility-checker.mousy-piper.workers.dev`), which expired unclaimed at
09:51:54 UTC. The final build was verified again on the second temporary preview deployment
- see "Final build live verification" below; the production deployment is verified under
"Production deployment verification".

| Request | Result | Worker wall / CPU (tail) | App log |
| --- | --- | --- | --- |
| First scan: W3C bad demo home | 200 MISS, 3.4 s client time; `durationMs 1535`; 8 issues (2 critical, 4 serious, 2 moderate); 67 requests, 0 blocked | 3,160 ms / 253 ms | `scan_complete browserMs 2656 requests 67 blocked 0 doRowsRead 1 doRowsWritten 4` |
| Repeat W3C bad demo | 200 HIT, 218 ms client time (later cached hits: 230–294 ms) | 10 ms / 1 ms | — |
| W3C accessible "after" page | 200 MISS, 4.9 s; `durationMs 4017`; 3 issues (1 serious, 2 moderate); 35 requests, 0 blocked | 4,300 ms / 97 ms | `scan_complete browserMs 4214 requests 35 blocked 0 doRowsRead 2 doRowsWritten 3` |
| Guard page 2 | 200 MISS, 3.1 s; `durationMs 2117`; 0 issues; requests 11, allowed 8, blocked 3 | 2,858 ms / 96 ms | `scan_guard requests=11 allowed=8 blocked=3 blockedByType={"script":1,"image":1,"document":1}`; `scan_complete browserMs 2702 doRowsRead 2 doRowsWritten 3` |
| Guard page 2, cached repeat | 200 HIT, 364 ms client time | 10 ms / 1 ms | — |
| SSRF: public URL whose main frame redirects to `169.254.169.254` | 400 `blocked_url`; "That page tried to reach a private, local or internal address, so the scan was stopped." | 750 ms / 41 ms | `request_blocked host=169.254.169.254 resourceType=document navigation=true`; `scan_failed_after_launch browserMs 575 errorCode=blocked_url doRowsRead 2 doRowsWritten 3`; 0 KV writes |
| Guard page 1 | 200 MISS, 3.4 s; `durationMs 1986`; 0 issues; requests 9, allowed 5, blocked 4 | 2,678 ms / 47 ms | `scan_guard requests=9 allowed=5 blocked=4 blockedByType={"script":1,"image":2,"document":1}`; `scan_complete browserMs 2568 doRowsRead 2 doRowsWritten 3` |
| Guard page 1, cached repeat | 200 HIT, 296 ms client time | 14 ms / 1 ms | — |
| `https://localtest.me` (public name resolving to 127.0.0.1) | 400 `blocked_url`; "Private, local and internal addresses can't be scanned. Use a public web address." | 149 ms / 10 ms | `scan_aborted_before_launch errorCode=blocked_url doRowsRead 2 doRowsWritten 4`; quota refunded, 0 KV writes |
| Non-existent domain (`*.invalid`) | 400 `invalid_url`; "We couldn't find that domain. Check the spelling and try again." | 60 ms / 4 ms | `scan_aborted_before_launch errorCode=invalid_url doRowsRead 2 doRowsWritten 4`; quota refunded, 0 KV writes |
| Busy refusal (while another scan held the launch slot / 20 s cooldown) | 429 `busy` in 51 ms; `Retry-After: 17` | 51 ms / 3 ms | `scan_denied reason=busy doRowsRead 1 doRowsWritten 0` |
| Rate-limited (4th new scan in the same 10-minute window) | 429 `rate_limited`; message gives the wait and notes cached repeats are free (`retryAfterSeconds` up to 600). A cached W3C repeat still returned 200 HIT during the limit. | 22–98 ms / 1–4 ms | `scan_denied reason=rate_limited doRowsRead 2 doRowsWritten 0` |
| Validation suite (bad JSON/content type, private IP literals, non-standard ports, etc.) | 400 with the expected `code`; 38 checks passed in the first live run, the 2 DNS-dependent cases passed after the quota window reset (40/40) | 0–3 ms / 0–1 ms | — |

The four successful uncached live scans each produced a new KV entry; the two early
aborts (DNS) and the failed SSRF redirect wrote no KV entry, and cached repeats wrote
nothing. `doRowsRead` in the logs is the begin-phase count; the total DO rows read for a
returning visitor's scan is 3.

**Blocked-request log lines from the live guard scans** (verbatim `request_blocked` events):

```text
# Guard page 1 (direct private targets)
{"event":"request_blocked","host":"127.0.0.1","resourceType":"script","navigation":false}
{"event":"request_blocked","host":"10.0.0.1","resourceType":"image","navigation":false}
{"event":"request_blocked","host":"localtest.me","resourceType":"image","navigation":false}
{"event":"request_blocked","host":"169.254.169.254","resourceType":"document","navigation":false}

# Guard page 2 (public URLs that redirect to private hosts)
{"event":"request_blocked","host":"127.0.0.1","resourceType":"script","navigation":false}
{"event":"request_blocked","host":"localtest.me","resourceType":"image","navigation":false}
{"event":"request_blocked","host":"169.254.169.254","resourceType":"document","navigation":false}
# (window.open produced no navigation; ws:// is blocked by CDP and is not a Fetch-intercepted request)
```

### Final build live verification (second temporary preview, 09:54–09:56 UTC)

Version `4647e732-9800-411e-9667-9aac43cde8a5` was deployed at 09:53:18 UTC on the second
temporary preview account (fresh KV namespace and Durable Object). `wrangler tail --format
json` recorded the following while the checks ran. Cloudflare's edge challenge on the
temporary hostname interrupted one request (`http://localtest.me/` returned the "Just a
moment…" HTML once); retrying reached the Worker, whose answer is in the table.

| Request | Result | Worker wall / CPU (tail) | App log |
| --- | --- | --- | --- |
| `GET /api/health` | 200 `{"ok":true,"service":"accesscheck",...}` | (tail started after this call) | - |
| `GET /` and the final JS asset | 200; 742 B HTML references `/assets/index-CjgpoXKx.js` (243,631 B, 200) and `/assets/index-R60fq5Kx.css` | - | - |
| Bad JSON / not a URL / `http://127.0.0.1/` | 400 `invalid_url` / 400 `invalid_url` / 400 `blocked_url` | 1/1, 1/1, 5/4 ms | no DO events or KV writes |
| `http://localtest.me/` (public name resolving to 127.0.0.1) | 400 `blocked_url` before any launch | 539 ms / 8 ms | `scan_aborted_before_launch errorCode=blocked_url doRowsRead=2 doRowsWritten=4`; quota refunded |
| `https://does-not-exist-xyz.invalid/` | 400 `invalid_url` before any launch | 688 ms / 4 ms | `scan_aborted_before_launch errorCode=invalid_url doRowsRead=1 doRowsWritten=5`; quota refunded |
| W3C bad demo, first scan on this deployment | 200 MISS; `durationMs 1490`; 8 issues (2 critical, 4 serious, 2 moderate, 0 minor); 67 requests, 0 blocked; `scannedAt 09:55:26.225Z` | 4,867 ms / 92 ms | `scan_guard requests=67 allowed=67 blocked=0`; `scan_complete browserMs=4021 requests=67 blockedRequests=0 doRowsRead=2 doRowsWritten=3` |
| Same W3C URL again | 200 HIT; `cached=true`, same `scannedAt`; no browser, no quota | 9 ms / 1 ms | no DO events |
| Guard page 2 | 200 MISS; `durationMs 3555`; 0 issues; requests 11, allowed 8, blocked 3 | 5,156 ms / 111 ms | `request_blocked` lines below; `scan_guard ... blockedByType={"script":1,"image":1,"document":1}`; `scan_complete browserMs=4330 doRowsRead=2 doRowsWritten=3` |
| SSRF: public URL whose main frame redirects to `169.254.169.254` | 400 `blocked_url`; "That page tried to reach a private, local or internal address, so the scan was stopped." | 2,000 ms / 76 ms | `request_blocked host=169.254.169.254 resourceType=document navigation=true`; `scan_failed_after_launch browserMs=1524 errorCode=blocked_url doRowsRead=2 doRowsWritten=3`; no KV write |

`doRowsRead` in the logs is the begin-phase count (1 for a visitor with no client row yet, 2
once the row exists); the total DO rows read for a returning visitor's scan is 3. The two
successful uncached scans each wrote one KV entry; the cached repeat and the refused
requests wrote none. The blocked redirect still counted 1.5 s of browser time, as designed.

Blocked-request log lines from this run (verbatim):

```text
# Guard page 2 (public URLs that redirect to private hosts)
{"event":"request_blocked","host":"127.0.0.1","resourceType":"script","navigation":false}
{"event":"request_blocked","host":"localtest.me","resourceType":"image","navigation":false}
{"event":"request_blocked","host":"169.254.169.254","resourceType":"document","navigation":false}
# SSRF main-frame redirect
{"event":"request_blocked","host":"169.254.169.254","resourceType":"document","navigation":true}
```

### Production deployment verification (own Cloudflare account, 12:03–12:05 UTC)

Live URL: <https://website-accessibility-checker.website-accessibility-checker.workers.dev>
(version `7a383d39-8d00-433b-95fe-dbe2cb99ef88`, deployed 11:59:09 UTC). HTTP answered
immediately at 11:59; HTTPS returned a TLS handshake failure until about 12:03 while the new
`workers.dev` subdomain's certificate propagated, then answered 200. The `wrangler tail`
stream was connected only for the last two requests, so wall/CPU figures are shown only
where captured.

| Check | Result |
| --- | --- |
| `GET /api/health` | 200 `{"ok":true,"service":"accesscheck",...}`; 1.28 s client time (3.4 s on a later call) |
| `GET /` and assets | 200; 742 B HTML references `/assets/index-Bhpk7qie.js` (243,631 B, 200) and `/assets/index-tp7o7OZE.css` (200) |
| Bad JSON / not a URL / `http://127.0.0.1/` / `http://localtest.me/` / `https://does-not-exist-xyz.invalid/` | 400 `invalid_url` / 400 `invalid_url` / 400 `blocked_url` / 400 `blocked_url` (DoH check) / 400 `invalid_url`; 1.1–1.5 s client time each |
| W3C bad demo, first scan (fresh KV and DO) | 200 `x-scan-cache: MISS` in 5.76 s client time; `durationMs 2324`; 8 issues (2 critical, 4 serious, 2 moderate, 0 minor; 34 / 12 / 23 / 0 failing elements); `axeVersion 4.14.1`; `truncated true`; `scannedAt 12:03:59.064Z` |
| Same W3C URL again | 200 `x-scan-cache: HIT` in 1.26 s client time; `cached=true`; same `scannedAt`; no browser launched |
| Guard page 2 (public page redirecting to private hosts) | 200 MISS in 4.89 s client time; `durationMs 2899`; 0 issues; title `Guard redirect test v2` |
| SSRF redirect to `169.254.169.254`, first attempt during cooldown | 429 `busy` in 1.59 s; `retryAfterSeconds 13`; tail wall 56 ms / CPU 2 ms; log `scan_denied reason=busy doRowsRead=1 doRowsWritten=0` |
| Same SSRF request after waiting 14 s | 400 `blocked_url` ("That page tried to reach a private, local or internal address, so the scan was stopped.") in 3.12 s; tail wall 1,126 ms / CPU 33 ms; log `request_blocked host=169.254.169.254 resourceType=document navigation=true`; `scan_failed_after_launch browserMs=1030 ... doRowsRead=2 doRowsWritten=3`; no KV write |
| Live UI in Chrome (`agent-browser` 0.45.0) | Opened the production URL, filled the W3C bad demo URL, clicked **Scan page**; report heading `8 accessibility problems found`, 8 issue cards, `document.activeElement.id == "report-heading"`, cached-result note shown; no Cloudflare human-verification challenge |

The production deployment answered on HTTPS after the new subdomain's certificate
propagated; `wrangler tail` also showed Durable Object `beginScan`/`finishScan` calls at
11–18 ms wall and 0 ms CPU. These checks confirm the same scan, cache and guard behavior on
the real account as in the local and preview runs.

### Results UI and PDF verification (local, final build)

The frontend was driven in Chrome with `agent-browser` 0.45.0 against the local
`wrangler dev` server serving the final build. (The temporary preview hostname had met
Cloudflare's interactive "Verify you are human" page, so its live side was checked with
`curl.exe`; the production deployment later passed a live browser check - see "Production
deployment verification" above.)

| Check | Result |
| --- | --- |
| W3C bad demo report | Heading `8 accessibility problems found`; `Found across 69 failing elements on this page.`; tiles Critical 2 issues / 34 failing elements, Serious 4 / 12, Moderate 2 / 23, Minor 0 / None found; truncation notice; 8 issue cards; 8 rule links, all `https://` |
| Issue card contents | Severity badge, WCAG tags, rule id, What is wrong / Who it affects / How to fix it, Example fix with Copy, failing elements (`Showing 3 of 33` on image-alt), rule documentation link, "Plain-English explanation written for AccessCheck" |
| Focus and headings | After each scan the focused element is `#report-heading`; outline `h2` report → `h3` Problems by severity / Critical / Serious / Moderate → `h4` issue titles → `h5` failing elements |
| Cached repeat | Second scan of the same URL within the hour renders the report with the "Cached result" note from a 200 HIT (no browser opened) |
| Zero-issue state | Guard page 1 scan → `No automated problems found`, "did not report any problems", the "does not mean the page is accessible" text, no severity sections, no pass/compliant badge |
| API error state | `http://127.0.0.1/` → `role=alert` "We couldn't scan that page" with "Private, local and internal addresses can't be scanned. Use a public web address."; the previous report is removed |
| Empty submit | "Enter the address of the page you want to scan." under the field; `aria-invalid="true"`; `aria-describedby` lists hint + error ids; focus returns to the input; no request sent |
| Keyboard | Focus input, Ctrl+A, Backspace, type the URL, Enter → scan completes, alert cleared, focus moves to the report heading |
| Copy button | Real click → button reads "Copied", `role=status` says "example code copied to clipboard."; a scripted click without user activation showed the fallback "Couldn't copy automatically. Select the text and copy it." |
| Mobile 390 × 844 | `document.documentElement.scrollWidth` 390 = `innerWidth`; single-column tiles and cards; screenshots inspected for header, summary and a Critical issue card |
| Print/PDF | agent-browser `pdf` (headless Chrome print-to-PDF) produced a 13-page PDF. Extracted text contains the report heading, page title and URL, `axe-core 4.14.1`, all severity groups and 8 issues, 8 rule URLs (print-only), the disclaimer and "How this scan worked"; absent: hero heading, form, "What you get", "Save as PDF" |

### Browser time and daily budget

The six live browser sessions on the earlier preview deployment used **14.0 s of
`browserMs` in total**: 2.66 s (W3C bad), 1.29 s (failed guard-page check before the last
DoH fix), 4.21 s (W3C accessible), 2.70 s (guard page 2), 0.58 s (blocked SSRF redirect)
and 2.57 s (guard page 1). The final-build verification added three sessions on the second
temporary preview deployment: 4.02 s (W3C bad), 4.33 s (guard page 2) and 1.52 s (blocked
redirect) - 9.9 s, for **23.9 s across all nine live sessions** on temporary previews. The six successful uncached page scans averaged
**3.4 s** (2.6–4.3 s). At that rate the 9-minute soft budget (540 s) allows roughly 130–200
new scans per day before stopping short of Cloudflare's 10-minute hard cap; heavier pages
reduce this. On the production deployment (own account), uncached scans had report
`durationMs` 2,324 ms (W3C bad) and 2,899 ms (guard page 2); the blocked SSRF redirect used
`browserMs` 1,030 ms. Browser-time usage for the account should be checked in Cloudflare's
dashboard.

### CPU time observed (important caveat)

`wrangler tail` reports `cpuTime` per invocation. On the temporary deployment:

| Invocation type | Worker wall time | CPU time | Outcome |
| --- | --- | --- | --- |
| Uncached scan, first request (cold) | 3,160 ms | 253 ms | ok |
| Uncached scan, W3C accessible page | 4,300 ms | 97 ms | ok |
| Uncached scan, guard page 2 | 2,858 ms | 96 ms | ok |
| Uncached scan, guard page 1 | 2,678 ms | 47 ms | ok |
| SSRF redirect, failed after launch | 750 ms | 41 ms | ok |
| Cache hit | 6–14 ms | 0–1 ms | ok |
| Busy / rate-limited refusal | 22–98 ms | 1–4 ms | ok |
| Pure validation / bad request | 0–3 ms | 0–1 ms | ok |
| DNS check then abort before launch | 60–149 ms | 4–10 ms | ok |

On the final build (version `4647e732-9800-411e-9667-9aac43cde8a5`, fresh deployment):

| Invocation type | Worker wall time | CPU time | Outcome |
| --- | --- | --- | --- |
| Uncached scan, W3C bad demo | 4,867 ms | 92 ms | ok |
| Uncached scan, guard page 2 | 5,156 ms | 111 ms | ok |
| SSRF redirect, failed after launch | 2,000 ms | 76 ms | ok |
| Cache hit | 9 ms | 1 ms | ok |
| Pure validation / bad request | 1–5 ms | 1–4 ms | ok |
| DNS check then abort before launch | 539–688 ms | 4–8 ms | ok |
| Durable Object `beginScan` / `finishScan` / `abortScan` calls | 4–15 ms | 0–1 ms | ok |

On the production deployment (own Cloudflare account, version
`7a383d39-8d00-433b-95fe-dbe2cb99ef88`):

| Invocation type | Worker wall time | CPU time | Outcome |
| --- | --- | --- | --- |
| SSRF redirect, failed after launch | 1,126 ms | 33 ms | ok |
| Busy refusal | 56 ms | 2 ms | ok |
| Durable Object `beginScan` / `finishScan` calls | 11–18 ms | 0 ms | ok |

The production uncached W3C bad-demo scan completed successfully (`durationMs 2324`) but
its `wrangler tail` event was not captured because the tail stream connected after it.

Cloudflare's [Workers limits documentation](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)
(checked 2026-12-18) lists **10 ms of CPU time per HTTP request on Workers Free**. It also
says each isolate has "some built-in flexibility to allow for cases where your Worker
infrequently runs over the configured limit", and that a Worker which hits the limit
consistently is terminated (Error 1102, `exceededCpu`). Every captured call above returned
`outcome: ok`, and cache hits, refusals, validation and DO calls are comfortably under
10 ms - but uncached scans used **33–253 ms** (33 ms on the production SSRF redirect;
41–111 ms on preview scans; the production W3C scan's CPU was not captured), 3–25x the
documented Free limit. The project's account tolerated a 33 ms request and completed an
uncached W3C scan, but consistent tolerance across many uncached scans on Workers Free is
not yet proven. Uncached scans are rare (at most 3 per 10 minutes per visitor, with a
global 20 s launch cooldown), so they may remain "infrequent" enough to be allowed. If a
Free account does return 1102, the fix is to profile and reduce Worker CPU - the main
suspects are the Puppeteer calls and sending the 638 KB axe-core source through
`page.evaluate()` - or to use Workers Paid ($5/month), which would no longer meet the
"free only" requirement.

## Put the code on GitHub

GitHub stores the source and runs the deploy workflow; the app itself runs on Cloudflare
Workers because GitHub Pages cannot run the Browser Run scan API, KV cache or Durable
Object. The workflow in `.github/workflows/deploy.yml` builds the app and deploys it to
Cloudflare on every push to `main` (and on a manual run from the Actions tab).

The repository is live at
<https://github.com/omkumar3337/Web-Accessibility-Checker> (branch `main`). The steps below
document how it is set up and how to reproduce the setup in a new repository.

### 1. Repository

Create an **empty** repository on GitHub (no README, no `.gitignore`, no licence), then
from this folder:

```sh
git init -b main
git config user.name "Your Name"
git config user.email "you@example.com"   # or your GitHub noreply address
git add -A
git commit -m "AccessCheck: accessibility checker with Cloudflare Worker"
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

`node_modules/`, `dist/`, `.wrangler/`, `.dev.vars` and the generated axe source are
already ignored, so no local build output, Cloudflare state or secrets are committed.

### 2. Cloudflare account and first deploy

The app is live on the project's own Cloudflare account (see "Deployment status"). To
reproduce it in another account, create a free Cloudflare account (or log in to an existing
one), then deploy once from this machine:

```sh
node node_modules\wrangler\bin\wrangler.js login
npm run deploy
```

`npm run deploy` builds the front end and creates the Worker, the `SCAN_KV` namespace and
the `ScanState` Durable Object in your account. After that, the GitHub workflow can update
the same Worker. Review Cloudflare's terms yourself when you create the account.

### 3. Create the CI token and repository secrets

1. In the Cloudflare dashboard, open **My Profile → API Tokens → Create Token** and use
   the **Edit Cloudflare Workers** template. It includes `Workers Scripts:Edit` and
   `Workers KV Storage:Edit`. If a deploy reports a missing Browser Run permission, add
   `Browser Run:Edit` as well. Scope the token to your account.
2. Copy the token once (it is not shown again) and copy your **Account ID** from the
   dashboard sidebar or **Workers & Pages → Overview**.
3. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**
   and add:
   - `CLOUDFLARE_API_TOKEN` — the token from step 1.
   - `CLOUDFLARE_ACCOUNT_ID` — your account id.

Do not put either value in a file, commit, issue or README.

### 4. Deploy

Push to `main` (or run **Actions → Deploy to Cloudflare Workers → Run workflow**). The
workflow installs dependencies and runs `npm run build` (type-check plus the Vite build).
When both repository secrets exist it then runs `wrangler deploy`; when either is missing
it finishes green with a **Cloudflare deploy skipped** notice instead. After adding the
secrets, re-run the workflow from the Actions tab (or push to `main`). The first deploy
creates the `SCAN_KV` namespace automatically and links it to the Worker; later deploys
keep that link. The live URL is:

```text
https://website-accessibility-checker.<your-subdomain>.workers.dev
```

The repository's `wrangler.jsonc` now pins the production namespace id
(`13f662931c1443c49adbc3c52f422ee8`, public and safe to commit), so every deploy targets
the existing cache. For a fork in another Cloudflare account, either remove the `id` and
let the first deploy provision a namespace automatically, or create one once and paste its
id:

```sh
node node_modules\wrangler\bin\wrangler.js kv namespace create SCAN_KV
```

The id from `kv namespace create` (or automatic provisioning) goes in the `kv_namespaces`
entry in `wrangler.jsonc`; the API token is a secret and never goes in the repository.

### 5. What GitHub does and does not host

- **GitHub hosts:** source code, history, the Actions workflow and the deploy logs.
- **Cloudflare hosts:** the built site, `/api/*`, Browser Run, KV cache and the Durable
  Object. Scans keep working only while the Cloudflare Worker is deployed.
- **No GitHub Pages setup is needed.** A Pages-only deployment would show the form but
  every scan would fail because there is no API behind it.

## Deployment status

**Live URL (own Cloudflare account):**
<https://website-accessibility-checker.website-accessibility-checker.workers.dev>

Deployed on 2026-12-18 at 11:59:09 UTC with `npm run deploy` (version
`7a383d39-8d00-433b-95fe-dbe2cb99ef88`) to the project's Cloudflare account. The first
deploy provisioned the `SCAN_KV` namespace
(`13f662931c1443c49adbc3c52f422ee8`, now pinned in `wrangler.jsonc`) and the `ScanState`
Durable Object, and bound Browser Run and static assets. HTTP answered immediately; HTTPS
began answering at ~12:03 UTC once the new `workers.dev` subdomain's certificate
propagated.

**GitHub:** source is at <https://github.com/omkumar3337/Web-Accessibility-Checker>
(`main`). Workflow runs `50290175711` (head `22401e6`) and `50289989613` (head `e304adc`)
passed checkout, `npm ci`, `npm run build` and the credentials check; **Deploy Worker** was
skipped because the Cloudflare repository secrets are not set. The first run
(`50289281203`, head `9671fc5`) built successfully and failed only at the deploy step for
the same reason.

**To enable auto-deploy from GitHub:** add two repository secrets under **Settings →
Secrets and variables → Actions**:

- `CLOUDFLARE_API_TOKEN` — create it in the Cloudflare dashboard from the **Edit
  Cloudflare Workers** template (Workers Scripts + Workers KV Storage edit).
- `CLOUDFLARE_ACCOUNT_ID` — from the Cloudflare dashboard (**Workers & Pages → Overview**).

Then re-run the workflow from the Actions tab or push to `main`. Never commit the token.
Without them the workflow stays green, builds the app, and prints a "Cloudflare deploy
skipped" notice.

### Historical: temporary preview accounts

The first temporary preview account ("Mousy Piper", created at 08:52 UTC) was not claimed
and expired at 09:51:54 UTC together with its URL
`website-accessibility-checker.mousy-piper.workers.dev`. At 09:53:18 UTC the same command,
`node node_modules\wrangler\bin\wrangler.js deploy --temporary` (Wrangler 4.175.0,
non-interactive/CI), created a second temporary preview account ("Carpal Goldenrod", id
`ac4caf92e12567694b23931d85240771`), provisioned a fresh `SCAN_KV` namespace and `ScanState`
Durable Object, bound Browser Run and static assets, and deployed version
`4647e732-9800-411e-9667-9aac43cde8a5`. The checks under "Final build live verification"
ran against that deployment and passed before it expired.

- The second temporary account's claim window expired at `2026-12-18T10:53:52Z`; both
  preview URLs are dead and their unclaimed temporary accounts/Workers were removed.
- **Versions deployed during the build:** at 08:52 UTC (first),
  `d655c9c8-c4ab-4d4c-bce4-fb64dda55770` (DoH guard fix),
  `3d1369cc-df11-4d44-ae49-cde8ac15a5fe` at 09:05 UTC,
  `3429924d-bfca-4f13-a9ea-18080b9685f7` at 09:22 UTC (first build with the Results UI and
  printable report), and `4647e732-9800-411e-9667-9aac43cde8a5` at 09:53:18 UTC on the
  second preview account. The live deployment is now version
  `7a383d39-8d00-433b-95fe-dbe2cb99ef88` on the project's own account.
- **Temporary-hostname quirk:** from this network, some Node `fetch` and Chrome requests to
  the unclaimed temporary `workers.dev` hostnames were answered by Cloudflare's edge before
  reaching the Worker: Node saw HTTP 403 HTML ("Just a moment…", from the SIN colo) and
  headless Chrome saw the interactive "Performing security verification / Verify you are
  human" page, while `curl.exe` usually reached the Worker directly (one `curl` call in the
  final validation batch also got the 403 page and succeeded on retry). This came from
  Cloudflare in front of the Worker, not from the Worker code, and was only seen on the
  unclaimed temporary hostnames. The production `workers.dev` URL did not show the
  challenge: Chrome loaded it and ran a scan normally.
- **Local Wrangler login:** `wrangler login --device` stored an OAuth credential under
  `%APPDATA%\xdg.config\.wrangler\config\default.toml` on this machine. It is not in the
  repository and is not needed by GitHub Actions (which uses the API token secret).
