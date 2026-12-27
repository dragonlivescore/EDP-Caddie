import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  API_MIDDLEWARE_REFRESH_WINDOW_MS,
  decodeJwtExpMs,
  decodeSandboxTokenExpiryMs,
  extractSupabaseAccessTokenFromCookies,
  extractSupabaseSessionTokensFromCookies,
  getSupabaseTokenExpiryInfo,
  isSupabaseAuthTokenCookieName,
} from "@/lib/auth/jwt-expiry";
import {
  MAX_SANDBOX_SESSION_AGE_MS,
  SANDBOX_SESSION_COOKIE,
  signSessionToken,
} from "@/lib/auth/session";
import { middleware } from "@/middleware";
import {
  GET as refreshGet,
  POST as refreshPost,
} from "@/app/api/auth/refresh/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { resetAllLoginRateLimits } from "@/lib/auth/login-rate-limit";
import { listDemoAccountsForLogin } from "@/lib/data/repository";

function makeJwt(expSeconds: number, iatSeconds?: number): string {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" })
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: "u-1",
      exp: expSeconds,
      ...(iatSeconds !== undefined ? { iat: iatSeconds } : {}),
    })
  ).toString("base64url");
  return `${header}.${payload}.sig`;
}

function makeSupabaseCookieValue(
  accessToken: string,
  refreshToken = "rt-1",
  useBase64 = true
): string {
  const json = JSON.stringify({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (!useBase64) return json;
  return `base64-${Buffer.from(json, "utf8").toString("base64url")}`;
}

describe("session keep-alive, JWT expiry helper & /api/auth/refresh", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...origEnv };
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.restoreAllMocks();
  });

  it("matches only Supabase auth-token cookies and ignores unrelated sb-* cookies", () => {
    expect(isSupabaseAuthTokenCookieName("sb-proj-auth-token")).toBe(true);
    expect(isSupabaseAuthTokenCookieName("sb-proj-auth-token.0")).toBe(true);
    expect(isSupabaseAuthTokenCookieName("sb-proj-auth-token.12")).toBe(true);
    expect(
      isSupabaseAuthTokenCookieName("sb-proj-auth-token-code-verifier")
    ).toBe(false);
    expect(isSupabaseAuthTokenCookieName("sb-other-cookie")).toBe(false);
    expect(isSupabaseAuthTokenCookieName("edp_sandbox_session")).toBe(false);
  });

  it("keeps API middleware refresh window strictly <= @supabase/auth-js EXPIRY_MARGIN_MS (90s)", () => {
    expect(API_MIDDLEWARE_REFRESH_WINDOW_MS).toBeLessThanOrEqual(90_000);
  });

  it("decodes JWT exp correctly without verifying signature", () => {
    const expSec = Math.floor(Date.now() / 1000) + 3600;
    const jwt = makeJwt(expSec);
    expect(decodeJwtExpMs(jwt)).toBe(expSec * 1000);
    expect(decodeJwtExpMs("invalid-token")).toBeNull();
    expect(decodeJwtExpMs("a.b.c")).toBeNull();
  });

  it("parses single, base64-, URI-encoded, and chunked Supabase auth cookies (access + refresh)", () => {
    const expSec = Math.floor(Date.now() / 1000) + 18000;
    const jwt = makeJwt(expSec);
    const fullB64 = makeSupabaseCookieValue(jwt, "rt-secret", true);
    const mid = Math.floor(fullB64.length / 2);

    expect(
      extractSupabaseAccessTokenFromCookies([
        { name: "sb-proj-auth-token", value: fullB64 },
      ]).accessToken
    ).toBe(jwt);

    expect(
      extractSupabaseSessionTokensFromCookies([
        { name: "sb-proj-auth-token.1", value: fullB64.slice(mid) },
        { name: "sb-proj-auth-token.0", value: fullB64.slice(0, mid) },
      ])
    ).toEqual({
      hasAuthCookie: true,
      accessToken: jwt,
      refreshToken: "rt-secret",
    });

    expect(
      extractSupabaseAccessTokenFromCookies([
        {
          name: "sb-proj-auth-token",
          value: encodeURIComponent(makeSupabaseCookieValue(jwt, "rt-1", false)),
        },
      ]).accessToken
    ).toBe(jwt);

    expect(
      extractSupabaseAccessTokenFromCookies([{ name: "other", value: "123" }])
    ).toEqual({ hasAuthCookie: false, accessToken: null });
  });

  it("determines shouldRefresh accurately based on refreshWindowMs", () => {
    const now = Date.now();
    const freshJwt = makeJwt(Math.floor((now + 20 * 60 * 1000) / 1000));
    const nearJwt = makeJwt(Math.floor((now + 45 * 1000) / 1000));

    const freshInfo = getSupabaseTokenExpiryInfo(
      [{ name: "sb-proj-auth-token", value: makeSupabaseCookieValue(freshJwt) }],
      API_MIDDLEWARE_REFRESH_WINDOW_MS,
      now
    );
    expect(freshInfo.shouldRefresh).toBe(false);
    expect(freshInfo.hasAuthCookie).toBe(true);

    const nearInfo = getSupabaseTokenExpiryInfo(
      [{ name: "sb-proj-auth-token", value: makeSupabaseCookieValue(nearJwt) }],
      API_MIDDLEWARE_REFRESH_WINDOW_MS,
      now
    );
    expect(nearInfo.shouldRefresh).toBe(true);
    expect(nearInfo.expiresInSec).toBeLessThanOrEqual(45);
  });

  it("decodes sandbox token expiry using MAX_SANDBOX_SESSION_AGE_MS (>= 5 hours)", () => {
    expect(MAX_SANDBOX_SESSION_AGE_MS).toBeGreaterThanOrEqual(
      5 * 60 * 60 * 1000
    );
    const adminAccount = listDemoAccountsForLogin().find((a) =>
      a.roles.includes("system_admin")
    );
    expect(adminAccount).toBeDefined();
    const token = signSessionToken(adminAccount!.id);
    const expMs = decodeSandboxTokenExpiryMs(token, MAX_SANDBOX_SESSION_AGE_MS);
    expect(expMs).not.toBeNull();
    expect(expMs! - Date.now()).toBeGreaterThan(6 * 24 * 60 * 60 * 1000);
  });

  it("GET/POST /api/auth/refresh returns 401 when unauthenticated and renews sandbox cookie", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    delete env.NEXT_PUBLIC_SUPABASE_URL;
    delete env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const unauthGet = await refreshGet(
      new NextRequest("http://localhost:3000/api/auth/refresh")
    );
    expect(unauthGet.status).toBe(401);
    expect(unauthGet.headers.get("cache-control")).toContain("no-store");

    const adminAccount = listDemoAccountsForLogin().find((a) =>
      a.roles.includes("system_admin")
    );
    expect(adminAccount).toBeDefined();
    const token = signSessionToken(adminAccount!.id);

    const authedGet = await refreshGet(
      new NextRequest("http://localhost:3000/api/auth/refresh", {
        headers: { cookie: `${SANDBOX_SESSION_COOKIE}=${token}` },
      })
    );
    expect(authedGet.status).toBe(200);
    const getJson = (await authedGet.json()) as {
      ok: boolean;
      mode: string;
      expiresAtMs: number;
    };
    expect(getJson.ok).toBe(true);
    expect(getJson.mode).toBe("sandbox");
    expect(getJson.expiresAtMs).toBeGreaterThan(Date.now());

    const authedPost = await refreshPost(
      new NextRequest("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: { cookie: `${SANDBOX_SESSION_COOKIE}=${token}` },
      })
    );
    expect(authedPost.status).toBe(200);
    expect(authedPost.headers.get("cache-control")).toContain("no-store");
    expect(authedPost.cookies.get(SANDBOX_SESSION_COOKIE)?.value).toBeTruthy();
  });

  it("POST /api/auth/refresh rotates Supabase refresh token EXACTLY ONCE (no double rotation)", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";

    const nowSec = Math.floor(Date.now() / 1000);
    const expiredJwt = makeJwt(nowSec - 30, nowSec - 3630);
    const freshJwt = makeJwt(nowSec + 18000, nowSec);
    let tokenRefreshCalls = 0;
    let userEndpointCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      if (urlStr.includes("/auth/v1/token")) {
        tokenRefreshCalls += 1;
        return new Response(
          JSON.stringify({
            access_token: freshJwt,
            refresh_token: "rt-2",
            token_type: "bearer",
            expires_in: 18000,
            expires_at: nowSec + 18000,
            user: { id: "u-1", email: "admin@dgl.vn" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/auth/v1/user")) {
        userEndpointCalls += 1;
      }
      if (urlStr.includes("/rest/v1/users")) {
        return new Response(JSON.stringify({ is_active: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ id: "u-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const cookieVal = makeSupabaseCookieValue(expiredJwt, "rt-1");
    const res = await refreshPost(
      new NextRequest("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: { cookie: `sb-example-auth-token=${cookieVal}` },
      })
    );

    expect(res.status).toBe(200);
    expect(tokenRefreshCalls).toBe(1);
    expect(userEndpointCalls).toBe(0);
    const body = (await res.json()) as {
      ok: boolean;
      refreshed: boolean;
      expiresAtMs: number;
    };
    expect(body.ok).toBe(true);
    expect(body.refreshed).toBe(true);
    expect(body.expiresAtMs).toBe((nowSec + 18000) * 1000);
    expect(res.cookies.get("sb-example-auth-token")?.value).toContain("base64-");
  });

  it("POST /api/auth/refresh returns 409 on refresh_token_already_used without clearing cookies, and clears only on session_not_found", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";

    const nowSec = Math.floor(Date.now() / 1000);
    const expiredJwt = makeJwt(nowSec - 30, nowSec - 3630);
    const cookieVal = makeSupabaseCookieValue(expiredJwt, "rt-1");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: "refresh_token_already_used",
          message: "Invalid Refresh Token: Already Used",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    );
    const raceRes = await refreshPost(
      new NextRequest("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: {
          cookie: `sb-example-auth-token=${cookieVal}; sb-example-auth-token-code-verifier=keep`,
        },
      })
    );
    expect(raceRes.status).toBe(409);
    expect(raceRes.cookies.get("sb-example-auth-token")).toBeUndefined();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: "refresh_token_not_found",
          message: "Invalid Refresh Token: Refresh Token Not Found",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    );
    const notFoundRes = await refreshPost(
      new NextRequest("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: { cookie: `sb-example-auth-token=${cookieVal}` },
      })
    );
    expect(notFoundRes.status).toBe(401);
    expect(notFoundRes.cookies.get("sb-example-auth-token")).toBeUndefined();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: "session_not_found",
          message: "Session not found",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    );
    const goneRes = await refreshPost(
      new NextRequest("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: {
          cookie: `sb-example-auth-token=${cookieVal}; sb-example-auth-token-code-verifier=keep`,
        },
      })
    );
    expect(goneRes.status).toBe(401);
    expect(goneRes.cookies.get("sb-example-auth-token")?.maxAge).toBe(0);
    expect(
      goneRes.cookies.get("sb-example-auth-token-code-verifier")
    ).toBeUndefined();
  });

  it("POST /api/auth/logout clears only Supabase auth-token cookies even if remote signOut throws", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    const res = await logoutPost(
      new NextRequest("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: {
          cookie:
            "sb-example-auth-token.0=abc; sb-example-auth-token.1=def; sb-example-other=keep",
        },
      })
    );
    expect(res.status).toBe(200);
    expect(res.cookies.get("sb-example-auth-token.0")?.maxAge).toBe(0);
    expect(res.cookies.get("sb-example-auth-token.1")?.maxAge).toBe(0);
    expect(res.cookies.get("sb-example-other")).toBeUndefined();
  });

  it("middleware skips Supabase calls for fresh JWT, /api/auth/refresh, and non-auth sb-* cookies", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const freshJwt = makeJwt(Math.floor(Date.now() / 1000) + 4 * 60 * 60);
    const cookieVal = makeSupabaseCookieValue(freshJwt);

    const apiRes = await middleware(
      new NextRequest("http://localhost:3000/api/fees", {
        headers: { cookie: `sb-example-auth-token=${cookieVal}` },
      })
    );
    expect(apiRes.status).toBe(200);

    const expiredJwt = makeJwt(Math.floor(Date.now() / 1000) - 60);
    const refreshRes = await middleware(
      new NextRequest("http://localhost:3000/api/auth/refresh", {
        method: "POST",
        headers: {
          cookie: `sb-example-auth-token=${makeSupabaseCookieValue(expiredJwt)}`,
        },
      })
    );
    expect(refreshRes.status).toBe(200);

    const verifierOnlyRes = await middleware(
      new NextRequest("http://localhost:3000/admin/fees", {
        headers: { cookie: "sb-example-auth-token-code-verifier=xyz" },
      })
    );
    expect(verifierOnlyRes.status).toBe(307);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("POST /api/auth/login attaches Supabase session Set-Cookie directly on NextResponse and cleans stale chunks", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    resetAllLoginRateLimits();

    const nowSec = Math.floor(Date.now() / 1000);
    const freshJwt = makeJwt(nowSec + 18000, nowSec);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      if (urlStr.includes("/auth/v1/token")) {
        return new Response(
          JSON.stringify({
            access_token: freshJwt,
            refresh_token: "rt-login-1",
            token_type: "bearer",
            expires_in: 18000,
            expires_at: nowSec + 18000,
            user: { id: "u-cd32", email: "cd32@dgl.vn" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/rest/v1/users")) {
        return new Response(
          JSON.stringify({ is_active: true, must_change_password: false }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/rest/v1/user_roles")) {
        return new Response(
          JSON.stringify([{ roles: { code: "caddy_employee" } }]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const req = new Request("https://caddie.dragonlivescore.com/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie:
          "sb-example-auth-token.0=stale0; sb-example-auth-token.1=stale1; sb-example-other=keep",
      },
      body: JSON.stringify({ identifier: "cd32@dgl.vn", password: "ValidPassword1!" }),
    });

    const res = await loginPost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const json = (await res.json()) as { ok: boolean; redirectTo: string };
    expect(json.ok).toBe(true);
    expect(json.redirectTo).toBe("/my-profile");

    const authCookie = res.cookies.get("sb-example-auth-token");
    expect(authCookie?.value).toContain("base64-");
    expect(authCookie?.value.length).toBeLessThan(2500);
    expect(authCookie?.httpOnly).toBe(true);
    expect(res.cookies.get("sb-example-auth-token.0")?.maxAge).toBe(0);
    expect(res.cookies.get("sb-example-auth-token.1")?.maxAge).toBe(0);
    expect(res.cookies.get("sb-example-other")).toBeUndefined();
  });

  it("POST /api/auth/login compacts bulky user/identities metadata into 1 single cookie (< 2500 chars)", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    resetAllLoginRateLimits();

    const nowSec = Math.floor(Date.now() / 1000);
    const freshJwt = makeJwt(nowSec + 18000, nowSec);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      if (urlStr.includes("/auth/v1/token")) {
        return new Response(
          JSON.stringify({
            access_token: freshJwt,
            refresh_token: "rt-bulky-1",
            token_type: "bearer",
            expires_in: 18000,
            expires_at: nowSec + 18000,
            user: {
              id: "u-bulky",
              email: "cd32@dgl.vn",
              aud: "authenticated",
              role: "authenticated",
              user_metadata: { full_name: "Bùi Quang Tiến", extra: "x".repeat(2500) },
              identities: [{ id: "id-1", identity_data: { blob: "y".repeat(2500) } }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/rest/v1/users")) {
        return new Response(
          JSON.stringify({ is_active: true, must_change_password: false }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/rest/v1/user_roles")) {
        return new Response(
          JSON.stringify([{ roles: { code: "caddy_employee" } }]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const req = new Request("https://caddie.dragonlivescore.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "cd32@dgl.vn", password: "ValidPassword1!" }),
    });

    const res = await loginPost(req);
    expect(res.status).toBe(200);
    expect(res.cookies.get("sb-example-auth-token")?.value.length).toBeLessThan(2500);
    expect(res.cookies.get("sb-example-auth-token.0")).toBeUndefined();
    expect(res.cookies.get("sb-example-auth-token.1")).toBeUndefined();
  });

  it("POST /api/auth/login refuses locked accounts with 403 and never sets a session cookie", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    resetAllLoginRateLimits();

    const nowSec = Math.floor(Date.now() / 1000);
    const freshJwt = makeJwt(nowSec + 18000, nowSec);

    let logoutUrlCalled: string | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      if (urlStr.includes("/auth/v1/token")) {
        return new Response(
          JSON.stringify({
            access_token: freshJwt,
            refresh_token: "rt-locked",
            token_type: "bearer",
            expires_in: 18000,
            expires_at: nowSec + 18000,
            user: { id: "u-locked", email: "locked@dgl.vn" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/auth/v1/logout")) {
        logoutUrlCalled = urlStr;
        return new Response(null, { status: 204 });
      }
      if (urlStr.includes("/rest/v1/users")) {
        return new Response(
          JSON.stringify({ is_active: false, must_change_password: false }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(null, { status: 204 });
    });

    const req = new Request("https://caddie.dragonlivescore.com/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "sb-example-auth-token=old-session",
      },
      body: JSON.stringify({ identifier: "locked@dgl.vn", password: "ValidPassword1!" }),
    });

    const res = await loginPost(req);
    expect(res.status).toBe(403);
    expect(logoutUrlCalled).toContain("/auth/v1/logout?scope=global");
    expect(res.cookies.get("sb-example-auth-token")?.maxAge).toBe(0);
  });

  it("middleware redirects plaintext http:// public requests to https:// with 308 in production, ignoring spoofed Host and localhost", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";

    const httpReq = new NextRequest(
      "http://caddie.dragonlivescore.com/login?next=%2Fmy-profile",
      {
        headers: {
          "x-forwarded-proto": "http",
          "x-forwarded-host": "evil.example.com",
        },
      }
    );
    const httpRes = await middleware(httpReq);
    expect(httpRes.status).toBe(308);
    expect(httpRes.headers.get("location")).toBe(
      "https://caddie.dragonlivescore.com/login?next=%2Fmy-profile"
    );

    const cfHttpReq = new NextRequest("http://caddie.dragonlivescore.com/", {
      headers: { "cf-visitor": '{"scheme":"http"}' },
    });
    const cfHttpRes = await middleware(cfHttpReq);
    expect(cfHttpRes.status).toBe(308);
    expect(cfHttpRes.headers.get("location")).toBe(
      "https://caddie.dragonlivescore.com/"
    );

    const localReq = new NextRequest("http://localhost:3000/login", {
      headers: { "x-forwarded-proto": "http" },
    });
    const localRes = await middleware(localReq);
    expect(localRes.status).toBe(200);

    const httpsReq = new NextRequest("https://caddie.dragonlivescore.com/login", {
      headers: { "cf-visitor": '{"scheme":"http"}' },
    });
    const httpsRes = await middleware(httpsReq);
    expect(httpsRes.status).toBe(200);

    // Flexible SSL: origin sees http:// but Cloudflare edge visitor is https -> must NOT loop
    const flexibleSslReq = new NextRequest(
      "http://caddie.dragonlivescore.com/login",
      {
        headers: { "cf-visitor": '{"scheme":"https"}' },
      }
    );
    const flexibleSslRes = await middleware(flexibleSslReq);
    expect(flexibleSslRes.status).toBe(200);

    // LAN IP & POST requests must NOT receive 308 permanent redirects
    const lanReq = new NextRequest("http://192.168.1.10:3000/login", {
      headers: { "x-forwarded-proto": "http" },
    });
    expect((await middleware(lanReq)).status).toBe(200);

    const postHttpReq = new NextRequest(
      "http://caddie.dragonlivescore.com/api/auth/login",
      {
        method: "POST",
        headers: { "x-forwarded-proto": "http" },
      }
    );
    expect((await middleware(postHttpReq)).status).toBe(200);
  });
});
