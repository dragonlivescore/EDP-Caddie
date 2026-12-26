export const DEFAULT_REFRESH_WINDOW_MS = 10 * 60 * 1000;
/**
 * Keep strictly <= @supabase/auth-js EXPIRY_MARGIN_MS (90_000ms) so middleware
 * never calls auth.getUser() unnecessarily before supabase-js will actually refresh.
 */
export const API_MIDDLEWARE_REFRESH_WINDOW_MS = 60 * 1000;

export const AUTH_SESSION_STORAGE_KEY = "edp_auth_session_state";
export const AUTH_SESSION_CHANNEL_NAME = "edp-auth-session";

export interface CookieLike {
  name: string;
  value: string;
}

export interface SupabaseTokenExpiryInfo {
  hasAuthCookie: boolean;
  expiresAtMs: number | null;
  expiresInSec: number | null;
  shouldRefresh: boolean;
}

const CHUNK_NAME_RE = /^(.+)\.(\d+)$/;
const BASE64_PREFIX = "base64-";

/**
 * Match only Supabase SSR session auth-token cookies (`sb-*-auth-token` and chunks `.0`, `.1`, ...).
 * Avoids matching unrelated `sb-*` cookies (e.g. PKCE verifiers or sibling projects).
 */
export function isSupabaseAuthTokenCookieName(name: string): boolean {
  if (!name.startsWith("sb-")) return false;
  if (name.endsWith("-auth-token")) return true;
  const chunkMatch = name.match(CHUNK_NAME_RE);
  return Boolean(chunkMatch && chunkMatch[1].endsWith("-auth-token"));
}

function decodeBase64UrlToUtf8(input: string): string | null {
  try {
    let base64 = input.replace(/-/g, "+").replace(/_/g, "/");
    const pad = base64.length % 4;
    if (pad === 2) base64 += "==";
    else if (pad === 3) base64 += "=";
    else if (pad === 1) return null;

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Decode payload claims (`exp`/`iat` in milliseconds) of a JWT WITHOUT verifying its signature.
 * NEVER use this for authorization — only to schedule proactive token refresh.
 */
export function decodeJwtClaimsMs(
  token: string
): { expMs: number | null; iatMs: number | null } {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return { expMs: null, iatMs: null };
  const jsonStr = decodeBase64UrlToUtf8(parts[1]);
  if (!jsonStr) return { expMs: null, iatMs: null };
  try {
    const payload = JSON.parse(jsonStr) as { exp?: unknown; iat?: unknown };
    const expMs =
      typeof payload.exp === "number" && Number.isFinite(payload.exp)
        ? payload.exp * 1000
        : null;
    const iatMs =
      typeof payload.iat === "number" && Number.isFinite(payload.iat)
        ? payload.iat * 1000
        : null;
    return { expMs, iatMs };
  } catch {
    return { expMs: null, iatMs: null };
  }
}

export function decodeJwtExpMs(token: string): number | null {
  return decodeJwtClaimsMs(token).expMs;
}

/**
 * Parse Supabase SSR auth cookie(s) (supporting chunked `.0`, `.1`, ... and `base64-` prefix)
 * and extract both `access_token` and `refresh_token` if present.
 */
export function extractSupabaseSessionTokensFromCookies(
  cookies: CookieLike[]
): {
  hasAuthCookie: boolean;
  accessToken: string | null;
  refreshToken: string | null;
} {
  const groups = new Map<
    string,
    { single?: string; chunks: Array<{ index: number; value: string }> }
  >();

  for (const cookie of cookies) {
    if (!cookie.name.startsWith("sb-")) continue;
    if (cookie.name.endsWith("-auth-token")) {
      const entry = groups.get(cookie.name) ?? { chunks: [] };
      entry.single = cookie.value;
      groups.set(cookie.name, entry);
      continue;
    }
    const chunkMatch = cookie.name.match(CHUNK_NAME_RE);
    if (chunkMatch && chunkMatch[1].endsWith("-auth-token")) {
      const baseName = chunkMatch[1];
      const idx = Number.parseInt(chunkMatch[2], 10);
      if (!Number.isFinite(idx)) continue;
      const entry = groups.get(baseName) ?? { chunks: [] };
      entry.chunks.push({ index: idx, value: cookie.value });
      groups.set(baseName, entry);
    }
  }

  if (groups.size === 0) {
    return { hasAuthCookie: false, accessToken: null, refreshToken: null };
  }

  for (const entry of groups.values()) {
    const rawValue =
      entry.chunks.length > 0
        ? entry.chunks
            .sort((a, b) => a.index - b.index)
            .map((c) => c.value)
            .join("")
        : entry.single ?? "";

    if (!rawValue) continue;

    let decoded = rawValue;
    if (decoded.startsWith(BASE64_PREFIX)) {
      const unpacked = decodeBase64UrlToUtf8(decoded.slice(BASE64_PREFIX.length));
      if (!unpacked) continue;
      decoded = unpacked;
    } else if (decoded.includes("%")) {
      try {
        decoded = decodeURIComponent(decoded);
      } catch {
        // Keep raw value if URI decoding fails
      }
      if (decoded.startsWith(BASE64_PREFIX)) {
        const unpacked = decodeBase64UrlToUtf8(decoded.slice(BASE64_PREFIX.length));
        if (!unpacked) continue;
        decoded = unpacked;
      }
    }

    try {
      const parsed = JSON.parse(decoded) as unknown;
      if (
        parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed) &&
        typeof (parsed as { access_token?: unknown }).access_token === "string"
      ) {
        const obj = parsed as { access_token: string; refresh_token?: unknown };
        return {
          hasAuthCookie: true,
          accessToken: obj.access_token,
          refreshToken:
            typeof obj.refresh_token === "string" ? obj.refresh_token : null,
        };
      }
      if (Array.isArray(parsed) && typeof parsed[0] === "string") {
        return {
          hasAuthCookie: true,
          accessToken: parsed[0],
          refreshToken: typeof parsed[1] === "string" ? parsed[1] : null,
        };
      }
    } catch {
      continue;
    }
  }

  return { hasAuthCookie: true, accessToken: null, refreshToken: null };
}

export function extractSupabaseAccessTokenFromCookies(
  cookies: CookieLike[]
): { hasAuthCookie: boolean; accessToken: string | null } {
  const { hasAuthCookie, accessToken } =
    extractSupabaseSessionTokensFromCookies(cookies);
  return { hasAuthCookie, accessToken };
}

/**
 * Inspect Supabase cookies locally (0 network calls) to check whether the access token
 * is expired or within `refreshWindowMs` of expiring.
 */
export function getSupabaseTokenExpiryInfo(
  cookies: CookieLike[],
  refreshWindowMs: number = DEFAULT_REFRESH_WINDOW_MS,
  nowMs: number = Date.now()
): SupabaseTokenExpiryInfo {
  const { hasAuthCookie, accessToken } =
    extractSupabaseSessionTokensFromCookies(cookies);
  if (!hasAuthCookie) {
    return {
      hasAuthCookie: false,
      expiresAtMs: null,
      expiresInSec: null,
      shouldRefresh: false,
    };
  }
  if (!accessToken) {
    return {
      hasAuthCookie: true,
      expiresAtMs: null,
      expiresInSec: null,
      shouldRefresh: true,
    };
  }
  const expiresAtMs = decodeJwtExpMs(accessToken);
  if (expiresAtMs === null) {
    return {
      hasAuthCookie: true,
      expiresAtMs: null,
      expiresInSec: null,
      shouldRefresh: true,
    };
  }
  const remainingMs = expiresAtMs - nowMs;
  return {
    hasAuthCookie: true,
    expiresAtMs,
    expiresInSec: Math.max(0, Math.floor(remainingMs / 1000)),
    shouldRefresh: remainingMs <= refreshWindowMs,
  };
}

/**
 * Read `iat` from a sandbox HMAC token (without verifying signature).
 * Only used for client keep-alive scheduling — auth always verifies HMAC on server.
 */
export function decodeSandboxTokenExpiryMs(
  token: string,
  maxAgeMs: number
): number | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0]) return null;
  const jsonStr = decodeBase64UrlToUtf8(parts[0]);
  if (!jsonStr) return null;
  try {
    const parsed = JSON.parse(jsonStr) as { iat?: unknown };
    if (typeof parsed.iat !== "number" || !Number.isFinite(parsed.iat)) {
      return null;
    }
    return parsed.iat + maxAgeMs;
  } catch {
    return null;
  }
}
