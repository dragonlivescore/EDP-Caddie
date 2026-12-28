import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_REFRESH_WINDOW_MS,
  decodeJwtClaimsMs,
  decodeSandboxTokenExpiryMs,
  extractSupabaseSessionTokensFromCookies,
  getSupabaseTokenExpiryInfo,
} from "@/lib/auth/jwt-expiry";
import {
  applyCookiesToResponse,
  buildSessionPendingCookies,
  clearSupabaseAuthCookies,
  isPermanentAuthError,
  isPermanentSessionGoneError,
  isRefreshRaceError,
  resolveSupabaseStorageKey,
  revokeSupabaseSession,
} from "@/lib/auth/supabase-cookies";
import {
  isProductionRuntime,
  validateProductionAuthConfig,
} from "@/lib/auth/runtime-guard";
import {
  MAX_POSTGRES_SESSION_AGE_MS,
  MAX_SANDBOX_SESSION_AGE_MS,
  POSTGRES_SESSION_COOKIE,
  SANDBOX_SESSION_COOKIE,
  signPostgresSessionToken,
  signSessionToken,
  verifyPostgresSessionToken,
  verifySessionToken,
} from "@/lib/auth/session";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
};

const FORCE_REFRESH_MIN_AGE_MS = 60 * 1000;

/**
 * GET /api/auth/refresh
 * Lightweight local expiry inspection (0 Supabase network calls) so client tabs
 * can schedule proactive single-flight refresh before JWT expiry.
 */
export async function GET(request: NextRequest) {
  if (isPostgresConfigured()) {
    if (isProductionRuntime() && !validateProductionAuthConfig().ok) {
      return NextResponse.json(
        { ok: false, error: "Cấu hình bảo mật production chưa đầy đủ." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }
    const token = request.cookies.get(POSTGRES_SESSION_COOKIE)?.value;
    if (!token) {
      return NextResponse.json(
        { ok: false, error: "Chưa đăng nhập" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    const parsed = verifyPostgresSessionToken(token);
    if (!parsed) {
      return NextResponse.json(
        { ok: false, error: "Phiên đăng nhập đã hết hạn." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    const expiresAtMs = parsed.iat + MAX_POSTGRES_SESSION_AGE_MS;
    const now = Date.now();
    const expiresInSec = Math.max(0, Math.floor((expiresAtMs - now) / 1000));
    return NextResponse.json(
      {
        ok: true,
        mode: "postgres",
        expiresAtMs,
        expiresInSec,
        needsRefresh: expiresAtMs - now <= DEFAULT_REFRESH_WINDOW_MS,
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (isSupabaseConfigured()) {
    const info = getSupabaseTokenExpiryInfo(
      request.cookies.getAll(),
      DEFAULT_REFRESH_WINDOW_MS
    );
    if (!info.hasAuthCookie) {
      return NextResponse.json(
        { ok: false, error: "Chưa đăng nhập" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      {
        ok: true,
        mode: "supabase",
        expiresAtMs: info.expiresAtMs,
        expiresInSec: info.expiresInSec,
        needsRefresh: info.shouldRefresh,
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (isProductionRuntime()) {
    return NextResponse.json(
      { ok: false, error: "Hệ thống chưa cấu hình Supabase." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const token = request.cookies.get(SANDBOX_SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Chưa đăng nhập" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
  const expiresAtMs = decodeSandboxTokenExpiryMs(
    token,
    MAX_SANDBOX_SESSION_AGE_MS
  );
  const now = Date.now();
  const expiresInSec =
    expiresAtMs !== null ? Math.max(0, Math.floor((expiresAtMs - now) / 1000)) : null;

  return NextResponse.json(
    {
      ok: true,
      mode: "sandbox",
      expiresAtMs,
      expiresInSec,
      needsRefresh:
        expiresAtMs === null || expiresAtMs - now <= DEFAULT_REFRESH_WINDOW_MS,
    },
    { headers: NO_STORE_HEADERS }
  );
}

/**
 * POST /api/auth/refresh
 * Proactively refreshes the current session cookie if it is near expiry (or when forced).
 * Uses a stateless GoTrue client to rotate the refresh token EXACTLY ONCE (avoiding
 * `@supabase/auth-js`'s double rotation inside `createServerClient.refreshSession()`),
 * then persists the fresh session cookies via `setSession()` directly onto `NextResponse`.
 */
export async function POST(request: NextRequest) {
  let force = false;
  try {
    const raw = await request.text();
    if (raw) {
      const parsed = JSON.parse(raw) as { force?: unknown };
      force = parsed.force === true;
    }
  } catch {
    // Empty or non-JSON body defaults to force=false
  }

  const isProd = process.env.NODE_ENV === "production";

  if (isPostgresConfigured()) {
    if (isProductionRuntime() && !validateProductionAuthConfig().ok) {
      return NextResponse.json(
        { ok: false, error: "Cấu hình bảo mật production chưa đầy đủ." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }
    const token = request.cookies.get(POSTGRES_SESSION_COOKIE)?.value;
    if (!token) {
      return NextResponse.json(
        { ok: false, error: "Chưa đăng nhập", code: "SESSION_MISSING" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    const parsed = verifyPostgresSessionToken(token);
    if (!parsed) {
      const res = NextResponse.json(
        {
          ok: false,
          error: "Phiên đăng nhập đã hết hạn.",
          code: "SESSION_EXPIRED",
        },
        { status: 401, headers: NO_STORE_HEADERS }
      );
      res.cookies.set(POSTGRES_SESSION_COOKIE, "", {
        path: "/",
        maxAge: 0,
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
      });
      return res;
    }

    try {
      const pgClient = getPostgresQueryClient();
      const { data: profile, error: profileErr } = await pgClient
        .from("users")
        .select("id, is_active, session_version")
        .eq("id", parsed.uid)
        .maybeSingle();

      if (profileErr) {
        return NextResponse.json(
          {
            ok: false,
            error: "Tạm thời không thể xác minh trạng thái tài khoản.",
            code: "REFRESH_TRANSIENT_ERROR",
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }

      if (!profile || profile.is_active === false) {
        const res = NextResponse.json(
          {
            ok: false,
            error: "Tài khoản đã bị khóa hoặc không còn tồn tại.",
            code: "ACCOUNT_LOCKED",
          },
          { status: 403, headers: NO_STORE_HEADERS }
        );
        res.cookies.set(POSTGRES_SESSION_COOKIE, "", {
          path: "/",
          maxAge: 0,
          httpOnly: true,
          sameSite: "lax",
          secure: isProd,
        });
        return res;
      }

      const dbSv = Number(profile.session_version ?? 1);
      if (!Number.isInteger(dbSv) || dbSv !== parsed.sv) {
        const res = NextResponse.json(
          {
            ok: false,
            error: "Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.",
            code: "SESSION_REVOKED",
          },
          { status: 401, headers: NO_STORE_HEADERS }
        );
        res.cookies.set(POSTGRES_SESSION_COOKIE, "", {
          path: "/",
          maxAge: 0,
          httpOnly: true,
          sameSite: "lax",
          secure: isProd,
        });
        return res;
      }

      const newToken = signPostgresSessionToken(parsed.uid, dbSv);
      const expiresAtMs = Date.now() + MAX_POSTGRES_SESSION_AGE_MS;
      const res = NextResponse.json(
        {
          ok: true,
          mode: "postgres",
          refreshed: true,
          expiresAtMs,
          expiresInSec: Math.floor(MAX_POSTGRES_SESSION_AGE_MS / 1000),
        },
        { headers: NO_STORE_HEADERS }
      );
      res.cookies.set(POSTGRES_SESSION_COOKIE, newToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        path: "/",
        maxAge: Math.floor(MAX_POSTGRES_SESSION_AGE_MS / 1000),
      });
      return res;
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error: "Tạm thời không thể làm mới phiên đăng nhập.",
          code: "REFRESH_TRANSIENT_ERROR",
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }
  }

  if (isSupabaseConfigured()) {
    const allCookies = request.cookies.getAll();
    const initialInfo = getSupabaseTokenExpiryInfo(
      allCookies,
      DEFAULT_REFRESH_WINDOW_MS
    );

    if (!initialInfo.hasAuthCookie) {
      return NextResponse.json(
        { ok: false, error: "Chưa đăng nhập", code: "SESSION_MISSING" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const tokens = extractSupabaseSessionTokensFromCookies(allCookies);
    const tokenClaims = tokens.accessToken
      ? decodeJwtClaimsMs(tokens.accessToken)
      : { expMs: null, iatMs: null };
    const isFreshlyIssued =
      tokenClaims.iatMs !== null &&
      Date.now() - tokenClaims.iatMs < FORCE_REFRESH_MIN_AGE_MS;

    // Avoid unnecessary token rotation when access token still has plenty of time left,
    // or when `force: true` is sent for a token issued less than 60s ago.
    if (
      initialInfo.expiresAtMs !== null &&
      ((!force && !initialInfo.shouldRefresh) || (force && isFreshlyIssued))
    ) {
      return NextResponse.json(
        {
          ok: true,
          mode: "supabase",
          refreshed: false,
          expiresAtMs: initialInfo.expiresAtMs,
          expiresInSec: initialInfo.expiresInSec,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (!tokens.refreshToken) {
      return NextResponse.json(
        {
          ok: false,
          error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
          code: "SESSION_EXPIRED",
        },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const { url, anonKey } = getSupabaseEnv();

    // Step 1: Rotate the refresh token ONCE using a stateless client (no __loadSession auto-refresh).
    const statelessClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    try {
      const { data: refreshData, error: refreshError } =
        await statelessClient.auth.refreshSession({
          refresh_token: tokens.refreshToken,
        });

      if (refreshError || !refreshData.session) {
        if (isRefreshRaceError(refreshError)) {
          // Another tab/request likely just rotated this token — NEVER wipe the fresh cookie.
          return NextResponse.json(
            {
              ok: false,
              error: "Phiên đang được làm mới ở cửa sổ khác.",
              code: "REFRESH_RACE",
            },
            { status: 409, headers: NO_STORE_HEADERS }
          );
        }

        if (isPermanentAuthError(refreshError)) {
          const res = NextResponse.json(
            {
              ok: false,
              error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
              code: "SESSION_EXPIRED",
            },
            { status: 401, headers: NO_STORE_HEADERS }
          );
          // Only clear cookies when the session itself is definitively gone;
          // for `refresh_token_not_found`, avoid overwriting a newer cookie set by a racing tab.
          if (isPermanentSessionGoneError(refreshError)) {
            return clearSupabaseAuthCookies(allCookies, res, isProd);
          }
          return res;
        }

        // Transient network / 5xx error: keep existing cookies so client can retry safely.
        return NextResponse.json(
          {
            ok: false,
            error: "Tạm thời không thể làm mới phiên đăng nhập.",
            code: "REFRESH_TRANSIENT_ERROR",
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }

      const freshSession = refreshData.session;

      // Step 2: Persist the freshly rotated session cookies DIRECTLY using @supabase/ssr's
      // chunk/base64 helpers (0 extra /auth/v1/user call — eliminates any risk of losing RT_2).
      const storageKey = resolveSupabaseStorageKey(allCookies, url);
      const pendingCookies = buildSessionPendingCookies(
        allCookies,
        storageKey,
        freshSession
      );

      // Check account status using the fresh access token (respects RLS); on transient DB errors
      // still return the rotated cookies so the client does not lose RT_2 (business routes remain fail-closed).
      const userScopedClient = createClient(url, anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${freshSession.access_token}`,
          },
        },
      });

      const { data: profile, error: profileErr } = await userScopedClient
        .from("users")
        .select("is_active")
        .eq("id", freshSession.user.id)
        .maybeSingle();

      if (profileErr) {
        const res = NextResponse.json(
          {
            ok: false,
            error: "Tạm thời không thể xác minh trạng thái tài khoản.",
            code: "REFRESH_TRANSIENT_ERROR",
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
        return applyCookiesToResponse(res, pendingCookies, isProd);
      }

      if (!profile || profile.is_active === false) {
        await revokeSupabaseSession(url, anonKey, freshSession.access_token, "global");
        const res = NextResponse.json(
          {
            ok: false,
            error: "Tài khoản đã bị khóa hoặc không còn tồn tại.",
            code: "ACCOUNT_LOCKED",
          },
          { status: 403, headers: NO_STORE_HEADERS }
        );
        return clearSupabaseAuthCookies(allCookies, res, isProd);
      }

      const expiresAtMs = freshSession.expires_at
        ? freshSession.expires_at * 1000
        : Date.now() + 60 * 60 * 1000;
      const expiresInSec = Math.max(
        0,
        Math.floor((expiresAtMs - Date.now()) / 1000)
      );

      const res = NextResponse.json(
        {
          ok: true,
          mode: "supabase",
          refreshed: true,
          expiresAtMs,
          expiresInSec,
        },
        { headers: NO_STORE_HEADERS }
      );
      return applyCookiesToResponse(res, pendingCookies, isProd);
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error: "Tạm thời không thể làm mới phiên đăng nhập.",
          code: "REFRESH_TRANSIENT_ERROR",
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }
  }

  if (isProductionRuntime()) {
    return NextResponse.json(
      { ok: false, error: "Hệ thống chưa cấu hình Supabase." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const token = request.cookies.get(SANDBOX_SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Chưa đăng nhập", code: "SESSION_MISSING" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
  const uid = verifySessionToken(token);
  if (!uid) {
    const res = NextResponse.json(
      { ok: false, error: "Phiên đăng nhập đã hết hạn.", code: "SESSION_EXPIRED" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
    res.cookies.delete(SANDBOX_SESSION_COOKIE);
    return res;
  }

  const { getSandboxUserById } = await import("@/lib/data/repository");
  const account = getSandboxUserById(uid);
  if (!account || !account.isActive) {
    const res = NextResponse.json(
      { ok: false, error: "Tài khoản đã bị khóa.", code: "ACCOUNT_LOCKED" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
    res.cookies.delete(SANDBOX_SESSION_COOKIE);
    return res;
  }

  const newToken = signSessionToken(account.id);
  const expiresAtMs = Date.now() + MAX_SANDBOX_SESSION_AGE_MS;
  const res = NextResponse.json(
    {
      ok: true,
      mode: "sandbox",
      refreshed: true,
      expiresAtMs,
      expiresInSec: Math.floor(MAX_SANDBOX_SESSION_AGE_MS / 1000),
    },
    { headers: NO_STORE_HEADERS }
  );
  res.cookies.set(SANDBOX_SESSION_COOKIE, newToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: Math.floor(MAX_SANDBOX_SESSION_AGE_MS / 1000),
  });
  return res;
}
