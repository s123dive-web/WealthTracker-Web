// S1. Validates the Cloudflare Access login token and the allowed-email list. Fails closed.
// Header and key URL per Cloudflare One docs ("Validate JWTs"), read 27 Dec 2026.

export const ACCESS_HEADER = "Cf-Access-Jwt-Assertion";

export interface AccessConfig {
  /** For example "yourteam.cloudflareaccess.com" (with or without https://). */
  teamDomain?: string;
  /** The Access application's AUD tag. */
  aud?: string;
  /** Comma-separated list of allowed addresses. */
  allowedEmails?: string;
  fetch?: typeof fetch;
  nowMs?: number;
}

export type AccessResult =
  | { ok: true }
  | { ok: false; status: 401 | 403; reason: "no_token" | "bad_token" | "not_allowed" | "not_configured" };

interface Jwk {
  kid?: string;
  kty?: string;
  n?: string;
  e?: string;
}
interface KeySet {
  keys: Map<string, CryptoKey>;
  fetchedAtMs: number;
}
const KEY_TTL_MS = 3_600_000;
const keySets = new Map<string, KeySet>();

export function clearAccessKeyCache(): void {
  keySets.clear();
}

function decodeBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const decodeJson = (part: string): Record<string, unknown> =>
  JSON.parse(new TextDecoder().decode(decodeBase64Url(part))) as Record<string, unknown>;

async function loadKeys(issuer: string, fetchFn: typeof fetch, nowMs: number): Promise<KeySet> {
  const response = await fetchFn(`${issuer}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error("certs unavailable");
  const body = (await response.json()) as { keys?: Jwk[] };
  const keys = new Map<string, CryptoKey>();
  for (const jwk of body.keys ?? []) {
    if (!jwk.kid || jwk.kty !== "RSA" || !jwk.n || !jwk.e) continue;
    keys.set(
      jwk.kid,
      await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]),
    );
  }
  const set = { keys, fetchedAtMs: nowMs };
  keySets.set(issuer, set);
  return set;
}

export function parseAllowedEmails(list: string | undefined): string[] {
  return (list ?? "").split(/[,\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export async function checkAccess(request: Request, config: AccessConfig): Promise<AccessResult> {
  const deny = (status: 401 | 403, reason: Exclude<AccessResult, { ok: true }>["reason"]): AccessResult => ({ ok: false, status, reason });
  const allowed = parseAllowedEmails(config.allowedEmails);
  const host = (config.teamDomain ?? "").trim().replace(/^https:\/\//, "").replace(/\/+$/, "").toLowerCase();
  if (allowed.length === 0 || !config.aud || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(host)) return deny(403, "not_configured");
  const issuer = `https://${host}`;

  const token = request.headers.get(ACCESS_HEADER);
  if (!token) return deny(401, "no_token");

  const fetchFn = config.fetch ?? fetch;
  const nowMs = config.nowMs ?? Date.now();
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return deny(401, "bad_token");
    const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
    const header = decodeJson(headerPart);
    if (header.alg !== "RS256" || typeof header.kid !== "string") return deny(401, "bad_token");

    let set = keySets.get(issuer);
    if (!set || nowMs - set.fetchedAtMs > KEY_TTL_MS || !set.keys.has(header.kid)) set = await loadKeys(issuer, fetchFn, nowMs);
    const key = set.keys.get(header.kid);
    if (!key) return deny(401, "bad_token");

    const signed = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decodeBase64Url(signaturePart), signed);
    if (!valid) return deny(401, "bad_token");

    const claims = decodeJson(payloadPart);
    const nowSec = nowMs / 1000;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== issuer || !audiences.includes(config.aud)) return deny(401, "bad_token");
    if (typeof claims.exp !== "number" || claims.exp <= nowSec) return deny(401, "bad_token");
    if (typeof claims.nbf === "number" && claims.nbf > nowSec + 60) return deny(401, "bad_token");

    const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
    if (!email || !allowed.includes(email)) return deny(403, "not_allowed");
    return { ok: true };
  } catch {
    // Unreadable token, or Access keys unreachable: fail closed (N10).
    return deny(401, "bad_token");
  }
}
