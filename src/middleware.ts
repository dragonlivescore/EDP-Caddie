import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import {
  API_MIDDLEWARE_REFRESH_WINDOW_MS,
  getSupabaseTokenExpiryInfo,
  isSupabaseAuthTokenCookieName,
} from "@/lib/auth/jwt-expiry";
import { SANDBOX_SESSION_COOKIE } from "@/lib/auth/constants";
import { isProductionRuntime } from "@/lib/auth/runtime-guard";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    !lower ||
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "[::1]" ||
    lower.endsWith(".local") ||
    /^10\./.test(lower) ||
    /^192\.168\./.test(lower) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)
  );
}

function isAllowedRedirectHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!configuredAppUrl) return true;
  try {
    const allowedHost = new URL(configuredAppUrl).hostname.toLowerCase();
    return lower === allowedHost || lower.endsWith(".workers.dev");
  } catch {
    return true;
  }
}

/**
 * Ép chuyển mọi lượt truy cập HTTP thuần (http://) sang HTTPS trên production.
 * Cookie phiên có cờ `Secure` bị Safari iOS từ chối hoàn toàn trên kết nối http://
 * (khi người dùng gõ tay domain hoặc mở link http:// từ Zalo/SMS và Cloudflare chưa bật Always Use HTTPS).
 */
function getHttpsRedirectUrl(request: NextRequest): URL | null {
  if (process.env.NODE_ENV !== "production") return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  // Nếu Worker/server đã nhận trực tiếp qua HTTPS thì không bao giờ redirect lại (tránh spoof cf-visitor)
  if (request.nextUrl.protocol === "https:") return null;

  const hostname = request.nextUrl.hostname;
  if (isLocalHostname(hostname) || !isAllowedRedirectHostname(hostname)) {
    return null;
  }

  let proto: string | null = null;
  const cfVisitor = request.headers.get("cf-visitor")?.trim();
  if (cfVisitor) {
    try {
      const parsed = JSON.parse(cfVisitor) as { scheme?: unknown };
      if (typeof parsed.scheme === "string") {
        proto = parsed.scheme.toLowerCase();
      }
    } catch {
      // Ignore malformed cf-visitor header
    }
  }
  if (!proto) {
    proto =
      request.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim()
        .toLowerCase() || request.nextUrl.protocol.replace(":", "").toLowerCase();
  }

  if (proto !== "http") return null;

  const httpsUrl = request.nextUrl.clone();
  httpsUrl.protocol = "https:";
  httpsUrl.port = "";
  return httpsUrl;
}

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );
  if (process.env.NODE_ENV === "production") {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
  return response;
}

function getAllowedOrigins(request: NextRequest): Set<string> {
  const allowed = new Set<string>();
  allowed.add(request.nextUrl.origin);

  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(":", "");
  if (host && proto) {
    allowed.add(`${proto}://${host}`);
  }

  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredAppUrl) {
    try {
      allowed.add(new URL(configuredAppUrl).origin);
    } catch {
      // Ignore malformed env value
    }
  }
  return allowed;
}

function isCrossOriginCsrfBlocked(request: NextRequest): boolean {
  if (!request.nextUrl.pathname.startsWith("/api/")) return false;
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return false;

  const originHeader = request.headers.get("origin")?.trim();
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();

  if (originHeader) {
    const allowed = getAllowedOrigins(request);
    if (!allowed.has(originHeader)) {
      return true;
    }
  }

  if (
    secFetchSite &&
    secFetchSite !== "same-origin" &&
    secFetchSite !== "none"
  ) {
    return true;
  }

  return false;
}

export async function middleware(request: NextRequest) {
  const httpsRedirectUrl = getHttpsRedirectUrl(request);
  if (httpsRedirectUrl) {
    return applySecurityHeaders(NextResponse.redirect(httpsRedirectUrl, 308));
  }

  const { pathname, search } = request.nextUrl;
  const nextPath = `${pathname}${search}`;

  if (isCrossOriginCsrfBlocked(request)) {
    return applySecurityHeaders(
      NextResponse.json(
        {
          error:
            "Yêu cầu bị từ chối do không cùng nguồn gốc (CSRF Origin Protection).",
        },
        { status: 403 }
      )
    );
  }

  // Bảo vệ feature flag EDP ở cả tầng API (chặn truy cập trực tiếp khi cờ đang tắt)
  if (
    !isEdpModulesEnabled() &&
    (pathname.startsWith("/api/assessments") ||
      pathname.startsWith("/api/idp") ||
      pathname.startsWith("/api/talent") ||
      pathname.startsWith("/api/career-path") ||
      pathname.startsWith("/api/onboarding") ||
      pathname.startsWith("/api/reports"))
  ) {
    return applySecurityHeaders(
      NextResponse.json(
        { error: "Phân hệ Đánh giá / IDP / Talent hiện đang tắt." },
        { status: 404 }
      )
    );
  }

  // Bỏ qua auth endpoints để tránh can thiệp login/logout/refresh/change-password
  if (pathname.startsWith("/api/auth/")) {
    return applySecurityHeaders(NextResponse.next());
  }

  const isApiRoute = pathname.startsWith("/api/");

  // Mọi API route đều tự gọi requireActiveApiSession() — chỉ refresh token ở middleware
  // khi Access Token sắp/đã hết hạn (kiểm tra exp cục bộ, 0 subrequest khi token còn hạn).
  if (isApiRoute) {
    if (!isSupabaseConfigured()) {
      return applySecurityHeaders(NextResponse.next());
    }
    const expiryInfo = getSupabaseTokenExpiryInfo(
      request.cookies.getAll(),
      API_MIDDLEWARE_REFRESH_WINDOW_MS
    );
    if (!expiryInfo.hasAuthCookie || !expiryInfo.shouldRefresh) {
      return applySecurityHeaders(NextResponse.next());
    }
  }

  const isProtected =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/my-profile") ||
    pathname.startsWith("/change-password");

  if (!isSupabaseConfigured()) {
    if (!isProtected) {
      return applySecurityHeaders(NextResponse.next());
    }
    if (isProductionRuntime()) {
      return applySecurityHeaders(
        NextResponse.json(
          {
            error:
              "Hệ thống chưa cấu hình Supabase cho môi trường production (đã chặn chế độ Sandbox).",
          },
          { status: 503 }
        )
      );
    }
    const cookie = request.cookies.get(SANDBOX_SESSION_COOKIE)?.value;
    if (!cookie) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", nextPath);
      return applySecurityHeaders(NextResponse.redirect(loginUrl));
    }
    return applySecurityHeaders(NextResponse.next());
  }

  const hasSupabaseCookie = request.cookies
    .getAll()
    .some((c) => isSupabaseAuthTokenCookieName(c.name));

  if (!hasSupabaseCookie) {
    if (isProtected) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", nextPath);
      return applySecurityHeaders(NextResponse.redirect(loginUrl));
    }
    return applySecurityHeaders(NextResponse.next());
  }

  const { url, anonKey } = getSupabaseEnv();
  let response = NextResponse.next({ request });
  const isProd = process.env.NODE_ENV === "production";

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options: CookieOptions;
        }>
      ) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, {
            ...options,
            httpOnly: true,
            sameSite: "lax",
            secure: isProd,
          });
        }
      },
    },
  });

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user && isProtected) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", nextPath);
      const redirectRes = NextResponse.redirect(loginUrl);
      for (const c of response.cookies.getAll()) {
        redirectRes.cookies.set(c);
      }
      return applySecurityHeaders(redirectRes);
    }
  } catch {
    // Let downstream Server Components / API routes fail closed safely
  }

  return applySecurityHeaders(response);
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/admin/:path*",
    "/my-profile/:path*",
    "/change-password/:path*",
    "/api/:path*",
  ],
};
