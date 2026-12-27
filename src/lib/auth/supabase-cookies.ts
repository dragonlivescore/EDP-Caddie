import {
  DEFAULT_COOKIE_OPTIONS,
  createChunks,
  stringToBase64URL,
  type CookieOptions,
} from "@supabase/ssr";
import type { NextResponse } from "next/server";
import {
  isSupabaseAuthTokenCookieName,
  type CookieLike,
} from "@/lib/auth/jwt-expiry";

export interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

const CHUNK_SUFFIX_RE = /\.\d+$/;

/**
 * Parse a raw HTTP `Cookie` header into `{ name, value }[]` (works on both
 * standard `Request` and `NextRequest`).
 */
export function parseCookieHeader(cookieHeader: string | null): CookieLike[] {
  if (!cookieHeader) return [];
  const result: CookieLike[] = [];
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    if (!name) continue;
    const rawVal = part.slice(eqIdx + 1).trim();
    let value = rawVal;
    try {
      value = decodeURIComponent(rawVal);
    } catch {
      // Keep raw value if malformed URI sequence
    }
    result.push({ name, value });
  }
  return result;
}

export function resolveSupabaseStorageKey(
  allCookies: CookieLike[],
  supabaseUrl: string
): string {
  try {
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
    if (projectRef) return `sb-${projectRef}-auth-token`;
  } catch {
    // Fallback to existing cookie name if URL parsing fails
  }
  for (const cookie of allCookies) {
    if (isSupabaseAuthTokenCookieName(cookie.name)) {
      return cookie.name.replace(CHUNK_SUFFIX_RE, "");
    }
  }
  return "sb-auth-token";
}

/**
 * Revoke a Supabase GoTrue session directly via `/auth/v1/logout?scope=...`
 * using the issued `access_token`. Needed because stateless `createClient(..., { persistSession: false })`
 * has no internal session storage, making `client.auth.signOut()` a no-op.
 */
export async function revokeSupabaseSession(
  supabaseUrl: string,
  anonKey: string,
  accessToken: string,
  scope: "local" | "global" | "others" = "local"
): Promise<void> {
  if (!supabaseUrl || !anonKey || !accessToken) return;
  try {
    const baseUrl = supabaseUrl.replace(/\/+$/, "");
    await fetch(`${baseUrl}/auth/v1/logout?scope=${scope}`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    // Best-effort revocation; caller still clears cookies and denies access
  }
}

/**
 * Strip bulky metadata (`identities`, `user_metadata`, `app_metadata`, timestamps)
 * from the Supabase session stored in the cookie so it ALWAYS fits comfortably in
 * a single ~1.5 KB cookie (never chunked into `.0`/`.1` and never hitting iOS Safari's
 * 4 KB cookie/domain limits). Server-side `getUser()` always fetches authoritative
 * user data from Supabase Auth / `public.users`.
 */
export function compactSupabaseSessionForCookie(
  sessionPayload: unknown
): unknown {
  if (!sessionPayload || typeof sessionPayload !== "object") {
    return sessionPayload;
  }
  const s = sessionPayload as Record<string, unknown>;
  if (
    typeof s.access_token !== "string" ||
    typeof s.refresh_token !== "string"
  ) {
    return sessionPayload;
  }

  const rawUser =
    s.user && typeof s.user === "object"
      ? (s.user as Record<string, unknown>)
      : null;

  return {
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    token_type: typeof s.token_type === "string" ? s.token_type : "bearer",
    expires_in: typeof s.expires_in === "number" ? s.expires_in : undefined,
    expires_at: typeof s.expires_at === "number" ? s.expires_at : undefined,
    ...(rawUser
      ? {
          user: {
            id: typeof rawUser.id === "string" ? rawUser.id : undefined,
            email: typeof rawUser.email === "string" ? rawUser.email : undefined,
            aud: typeof rawUser.aud === "string" ? rawUser.aud : undefined,
            role: typeof rawUser.role === "string" ? rawUser.role : undefined,
          },
        }
      : {}),
  };
}

export function buildSessionPendingCookies(
  allCookies: CookieLike[],
  storageKey: string,
  sessionPayload: unknown
): PendingCookie[] {
  const compactPayload = compactSupabaseSessionForCookie(sessionPayload);
  const encoded = `base64-${stringToBase64URL(JSON.stringify(compactPayload))}`;
  const chunks = createChunks(storageKey, encoded);
  const nextNames = new Set(chunks.map((c) => c.name));
  const pending: PendingCookie[] = [];

  for (const cookie of allCookies) {
    if (
      isSupabaseAuthTokenCookieName(cookie.name) &&
      cookie.name.replace(CHUNK_SUFFIX_RE, "") === storageKey &&
      !nextNames.has(cookie.name)
    ) {
      pending.push({
        name: cookie.name,
        value: "",
        options: { ...DEFAULT_COOKIE_OPTIONS, maxAge: 0 },
      });
    }
  }

  for (const chunk of chunks) {
    pending.push({
      name: chunk.name,
      value: chunk.value,
      options: { ...DEFAULT_COOKIE_OPTIONS },
    });
  }
  return pending;
}

export function applyCookiesToResponse(
  response: NextResponse,
  cookiesToApply: PendingCookie[],
  isProd: boolean
): NextResponse {
  for (const { name, value, options } of cookiesToApply) {
    response.cookies.set(name, value, {
      ...options,
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
    });
  }
  return response;
}

export function clearSupabaseAuthCookies(
  allCookies: CookieLike[],
  response: NextResponse,
  isProd: boolean
): NextResponse {
  for (const cookie of allCookies) {
    if (isSupabaseAuthTokenCookieName(cookie.name)) {
      response.cookies.set(cookie.name, "", {
        path: "/",
        maxAge: 0,
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
      });
    }
  }
  return response;
}

export function isRefreshRaceError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const code = (err.code || "").toLowerCase();
  const msg = (err.message || "").toLowerCase();
  return code === "refresh_token_already_used" || msg.includes("already used");
}

export function isPermanentSessionGoneError(
  err: { status?: number; code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const code = (err.code || "").toLowerCase();
  const msg = (err.message || "").toLowerCase();
  return (
    code === "session_not_found" ||
    code === "session_expired" ||
    code === "bad_jwt" ||
    msg.includes("session not found") ||
    msg.includes("session expired")
  );
}

export function isPermanentAuthError(
  err: { status?: number; code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  if (err.status === 400 || err.status === 401 || err.status === 403) {
    return true;
  }
  const code = (err.code || "").toLowerCase();
  if (
    code === "refresh_token_not_found" ||
    code === "session_not_found" ||
    code === "session_expired" ||
    code === "bad_jwt" ||
    code === "invalid_credentials"
  ) {
    return true;
  }
  const msg = (err.message || "").toLowerCase();
  return (
    msg.includes("refresh token not found") ||
    msg.includes("invalid refresh token") ||
    msg.includes("session not found") ||
    msg.includes("jwt expired")
  );
}
