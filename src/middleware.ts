import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { SANDBOX_SESSION_COOKIE } from "@/lib/auth/constants";
import { isProductionRuntime } from "@/lib/auth/runtime-guard";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const nextPath = `${pathname}${search}`;

  if (pathname.startsWith("/api/auth/")) {
    return NextResponse.next();
  }

  const isProtected =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/my-profile") ||
    pathname.startsWith("/change-password");

  if (!isSupabaseConfigured()) {
    if (!isProtected) {
      return NextResponse.next();
    }
    if (isProductionRuntime()) {
      return NextResponse.json(
        {
          error:
            "Hệ thống chưa cấu hình Supabase cho môi trường production (đã chặn chế độ Sandbox).",
        },
        { status: 503 }
      );
    }
    const cookie = request.cookies.get(SANDBOX_SESSION_COOKIE)?.value;
    if (!cookie) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", nextPath);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  const hasSupabaseCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));

  if (!hasSupabaseCookie) {
    if (isProtected) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", nextPath);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  const { url, anonKey } = getSupabaseEnv();
  let response = NextResponse.next({ request });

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
          response.cookies.set(name, value, options);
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
      return redirectRes;
    }
  } catch {
    // Let downstream Server Components / API routes fail closed safely
  }

  return response;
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
