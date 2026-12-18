/**
 * URL guard — the scanner's SSRF protection.
 *
 * Three layers:
 *
 *  1. validateTargetUrl()     synchronous: scheme, credentials, port, IP literals,
 *                             internal hostnames. No network needed.
 *  2. verifyTargetIsPublic()  resolves the hostname with DNS-over-HTTPS and rejects
 *                             any private or reserved address. Fails closed.
 *  3. createRequestGuard()    used inside the browser for every request the page makes,
 *                             so redirects and subresources (which the Worker never sees
 *                             directly) are checked with the same rules.
 *
 * Known limit: the guard checks what DNS says when it asks, not the address the remote
 * browser actually connected to. A DNS-rebinding server could answer differently a
 * moment later. The browser runs on Cloudflare's network, not inside our own, so the
 * worst case is the same network access any public browser already has.
 */

export type UrlCheckFailure = {
  ok: false;
  code: "invalid_url" | "blocked_url";
  message: string;
};

export type UrlCheck = { ok: true; url: URL } | UrlCheckFailure;

const MAX_URL_LENGTH = 2048;
const ALLOWED_PORTS = new Set(["", "80", "443"]);
const DNS_TIMEOUT_MS = 3000;
const DOH_ENDPOINT = "https://cloudflare-dns.com/dns-query";

const PRIVATE_MESSAGE =
  "Private, local and internal addresses can't be scanned. Use a public web address.";
const NOT_FOUND_MESSAGE = "We couldn't find that domain. Check the spelling and try again.";
const UNVERIFIED_MESSAGE =
  "We couldn't verify that address is public right now, so the scan was stopped. Please try again in a moment.";

/** Schemes that must never be opened in the scanner browser. */
const FORBIDDEN_SCHEMES = new Set([
  "file:",
  "filesystem:",
  "ftp:",
  "ws:",
  "wss:",
  "chrome:",
  "chrome-extension:",
  "devtools:",
  "view-source:",
  "javascript:",
]);

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
]);

const BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".localdomain",
  ".internal",
  ".intranet",
  ".home.arpa",
  ".lan",
  ".corp",
  ".private",
];

function fail(code: UrlCheckFailure["code"], message: string): UrlCheckFailure {
  return { ok: false, code, message };
}

/** Lowercase, strip a trailing dot and IPv6 brackets. */
export function normalizeHost(hostname: string): string {
  let host = hostname.toLowerCase();
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  return host;
}

function parseIPv4(input: string): [number, number, number, number] | null {
  const parts = input.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    nums.push(n);
  }
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

function parseIPv6(input: string): number[] | null {
  let text = input;

  // An embedded IPv4 tail such as ::ffff:127.0.0.1 becomes two hextets.
  if (text.includes(".")) {
    const lastColon = text.lastIndexOf(":");
    if (lastColon === -1) return null;
    const v4 = parseIPv4(text.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    text = `${text.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const parseSide = (side: string): number[] | null => {
    if (side === "") return [];
    const out: number[] = [];
    for (const hextet of side.split(":")) {
      if (!/^[0-9a-f]{1,4}$/i.test(hextet)) return null;
      out.push(parseInt(hextet, 16));
    }
    return out;
  };

  const halves = text.split("::");
  if (halves.length > 2) return null;

  if (halves.length === 1) {
    const all = parseSide(halves[0]!);
    return all && all.length === 8 ? all : null;
  }

  const left = parseSide(halves[0]!);
  const right = parseSide(halves[1]!);
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPrivateIPv4(a: number, b: number, c: number): boolean {
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 carrier-grade NAT
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // documentation TEST-NET-1
  if (a === 192 && b === 88 && c === 99) return true; // deprecated 6to4 relay
  if (a === 192 && b === 168) return true; // private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // documentation TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // documentation TEST-NET-3
  if (a >= 224) return true; // multicast and reserved
  return false;
}

function isPrivateIPv6(h: number[]): boolean {
  const h0 = h[0] ?? 0;
  const h1 = h[1] ?? 0;
  const h2 = h[2] ?? 0;
  const h3 = h[3] ?? 0;
  const h4 = h[4] ?? 0;
  const h5 = h[5] ?? 0;
  const h6 = h[6] ?? 0;
  const h7 = h[7] ?? 0;

  const firstSixZero = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0;

  // :: (unspecified), ::1 (loopback), ::a.b.c.d (deprecated IPv4-compatible)
  if (firstSixZero) {
    if (h6 === 0 && h7 === 0) return true; // ::
    if (h6 === 0 && h7 === 1) return true; // ::1
    return true; // anything else in ::/96 is not a public destination
  }

  // IPv4-mapped ::ffff:a.b.c.d
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0xffff) {
    return isPrivateIPv4(h6 >> 8, h6 & 0xff, h7 >> 8);
  }

  // IPv4-translated ::ffff:0:a.b.c.d
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0xffff && h5 === 0) {
    return isPrivateIPv4(h6 >> 8, h6 & 0xff, h7 >> 8);
  }

  // NAT64 64:ff9b::/96
  if (h0 === 0x64 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
    return isPrivateIPv4(h6 >> 8, h6 & 0xff, h7 >> 8);
  }

  // 6to4 2002::/16 — embeds an IPv4 address that is hard to inspect reliably
  if (h0 === 0x2002) return true;
  // Discard-only 100::/64
  if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) return true;
  // Documentation 2001:db8::/32
  if (h0 === 0x2001 && h1 === 0x0db8) return true;
  // Teredo 2001::/32
  if (h0 === 0x2001 && h1 === 0) return true;
  // ORCHID 2001:20::/28
  if (h0 === 0x2001 && (h1 & 0xfff0) === 0x20) return true;
  // Unique local fc00::/7
  if ((h0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10 and site-local fec0::/10
  if ((h0 & 0xffc0) === 0xfe80 || (h0 & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((h0 & 0xff00) === 0xff00) return true;

  return false;
}

/**
 * Classify a normalised host as an IP literal.
 * Returns "private" or "public" for literals, or null when the host is a domain name.
 */
export function ipLiteralVerdict(host: string): "public" | "private" | null {
  const v4 = parseIPv4(host);
  if (v4) {
    return isPrivateIPv4(v4[0], v4[1], v4[2]) ? "private" : "public";
  }
  if (host.includes(":")) {
    const v6 = parseIPv6(host);
    if (!v6) return "private"; // malformed IPv6 literal: refuse it
    return isPrivateIPv6(v6) ? "private" : "public";
  }
  return null;
}

function hostnameBlockReason(host: string): string | null {
  if (BLOCKED_HOSTNAMES.has(host)) return PRIVATE_MESSAGE;
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return PRIVATE_MESSAGE;
  // A single-label name such as "intranet" or "router" only resolves on a local network.
  if (!host.includes(".")) return "Only public websites with a domain name can be scanned.";
  if (host.length > 253) return "That does not look like a valid URL.";
  return null;
}

/**
 * Layer 1: synchronous checks on what the user typed.
 * Accepts "example.com" and treats it as "https://example.com".
 */
export function validateTargetUrl(raw: string): UrlCheck {
  const input = raw.trim();
  if (!input) return fail("invalid_url", "Enter a page URL to scan.");
  if (input.length > MAX_URL_LENGTH) {
    return fail("invalid_url", "That URL is too long. Use a link to the specific page.");
  }

  // A scheme is "letters+digits+dots+dashes" followed by a colon that is not a port number.
  const hasScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(input);
  const candidate = hasScheme ? input : `https://${input}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return fail("invalid_url", "That doesn't look like a valid URL. Example: https://example.com");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return fail("invalid_url", "Only public http:// and https:// addresses can be scanned.");
  }
  if (url.username || url.password) {
    return fail("invalid_url", "URLs that contain a username or password can't be scanned.");
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    return fail("blocked_url", "Only standard web ports (80 and 443) can be scanned.");
  }

  // The fragment is never sent to the server; drop it so cache keys stay stable.
  url.hash = "";

  const host = normalizeHost(url.hostname);
  if (!host) return fail("invalid_url", "That doesn't look like a valid URL. Example: https://example.com");

  const literal = ipLiteralVerdict(host);
  if (literal === "private") return fail("blocked_url", PRIVATE_MESSAGE);
  if (literal === null) {
    const reason = hostnameBlockReason(host);
    if (reason) {
      const isBlocked = reason === PRIVATE_MESSAGE;
      return fail(isBlocked ? "blocked_url" : "invalid_url", reason);
    }
  }

  return { ok: true, url };
}

interface DohAnswer {
  type?: number;
  data?: string;
}

interface DohResponse {
  Status?: number;
  Answer?: DohAnswer[];
}

async function dohQueryOnce(
  hostname: string,
  type: "A" | "AAAA",
): Promise<{ status: number; addresses: string[] } | { error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DNS_TIMEOUT_MS);
  try {
    const url = `${DOH_ENDPOINT}?name=${encodeURIComponent(hostname)}&type=${type}`;
    const response = await fetch(url, {
      headers: { accept: "application/dns-json" },
      signal: controller.signal,
    });
    if (!response.ok) return { error: `HTTP ${response.status}` };
    const data = (await response.json()) as DohResponse;
    const wanted = type === "A" ? 1 : 28;
    const answers = Array.isArray(data.Answer) ? data.Answer : [];
    const addresses = answers
      .filter((a) => a.type === wanted && typeof a.data === "string")
      .map((a) => a.data as string);
    const status = typeof data.Status === "number" ? data.Status : -1;
    return { status, addresses };
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    return { error: name === "AbortError" ? "timeout" : name };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Query Cloudflare's DNS-over-HTTPS endpoint, with one retry for transient failures
 * (a 429/5xx or a slow response). Still fails closed: both attempts failing means null.
 */
async function dohQuery(
  hostname: string,
  type: "A" | "AAAA",
): Promise<{ status: number; addresses: string[] } | null> {
  let lastError = "";
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const result = await dohQueryOnce(hostname, type);
    if (!("error" in result)) return result;
    lastError = result.error;
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  // Hostname only (no URLs or user data), so failures can be diagnosed in logs.
  console.warn(`[guard] DoH ${type} lookup failed for ${hostname}: ${lastError}`);
  return null;
}

export type HostVerdict = "public" | "private" | "not_found" | "unknown";

/**
 * Resolve a hostname with DNS-over-HTTPS and decide whether every address is public.
 * Fails closed: if either DNS query fails, the verdict is "unknown".
 */
export async function checkHostnamePublic(hostname: string): Promise<HostVerdict> {
  const host = normalizeHost(hostname);

  const literal = ipLiteralVerdict(host);
  if (literal !== null) return literal;

  const [a, aaaa] = await Promise.all([dohQuery(host, "A"), dohQuery(host, "AAAA")]);
  if (!a || !aaaa) return "unknown";

  const addresses = [...a.addresses, ...aaaa.addresses];
  // Both queries answered, but the name has no A/AAAA records (NXDOMAIN or NODATA).
  if (addresses.length === 0) return "not_found";

  for (const address of addresses) {
    const verdict = ipLiteralVerdict(normalizeHost(address));
    if (verdict !== "public") return "private";
  }
  return "public";
}

export function hostVerdictToFailure(verdict: HostVerdict): UrlCheckFailure | null {
  switch (verdict) {
    case "public":
      return null;
    case "private":
      return fail("blocked_url", PRIVATE_MESSAGE);
    case "not_found":
      return fail("invalid_url", NOT_FOUND_MESSAGE);
    default:
      return fail("blocked_url", UNVERIFIED_MESSAGE);
  }
}

/** Layer 2: is this target hostname public? Returns null when it is fine to open. */
export async function verifyTargetIsPublic(url: URL): Promise<UrlCheckFailure | null> {
  const host = normalizeHost(url.hostname);
  if (ipLiteralVerdict(host) !== null) return null; // already checked synchronously
  const verdict = await checkHostnamePublic(host);
  return hostVerdictToFailure(verdict);
}

export interface RequestGuard {
  /** True when the browser may request this URL (http/https only; everything else: data/blob/about allowed). */
  isAllowed(rawUrl: string): Promise<boolean>;
  /**
   * True when this URL's host already passed isAllowed() during this scan, so the
   * hostname was verified public (or is a public IP literal) at request time.
   */
  wasHostCleared(rawUrl: string): boolean;
}

/**
 * Layer 3: per-request guard for the browser session.
 * Hostnames are checked once and memoised; after `maxLookups` distinct hostnames we
 * fail closed so a page full of third-party hosts cannot stall or exhaust the scan.
 */
export function createRequestGuard(maxLookups = 40): RequestGuard {
  const cache = new Map<string, Promise<boolean>>();
  const clearedHosts = new Set<string>();
  let lookups = 0;

  async function hostAllowed(host: string): Promise<boolean> {
    const literal = ipLiteralVerdict(host);
    if (literal !== null) return literal === "public";
    if (hostnameBlockReason(host) !== null) return false;

    const existing = cache.get(host);
    if (existing) return existing;

    if (lookups >= maxLookups) return false;
    lookups += 1;

    const pending = checkHostnamePublic(host)
      .then((verdict) => verdict === "public")
      .catch(() => false);
    cache.set(host, pending);
    return pending;
  }

  return {
    async isAllowed(rawUrl: string): Promise<boolean> {
      let url: URL;
      try {
        url = new URL(rawUrl);
      } catch {
        return false;
      }

      if (url.protocol === "http:" || url.protocol === "https:") {
        if (url.username || url.password) return false;
        if (!ALLOWED_PORTS.has(url.port)) return false;
        const host = normalizeHost(url.hostname);
        const allowed = await hostAllowed(host);
        if (allowed) clearedHosts.add(host);
        return allowed;
      }

      // data:, blob:, about: and similar never reach the network, so they are safe to allow.
      return !FORBIDDEN_SCHEMES.has(url.protocol);
    },

    wasHostCleared(rawUrl: string): boolean {
      let url: URL;
      try {
        url = new URL(rawUrl);
      } catch {
        return false;
      }
      if (url.protocol !== "http:" && url.protocol !== "https:") return false;
      if (url.username || url.password) return false;
      if (!ALLOWED_PORTS.has(url.port)) return false;
      return clearedHosts.has(normalizeHost(url.hostname));
    },
  };
}
