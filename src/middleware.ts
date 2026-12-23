import { NextResponse, type NextRequest } from "next/server";
import { SANDBOX_SESSION_COOKIE } from "@/lib/auth/constants";
import { isProductionRuntime } from "@/lib/auth/runtime-guard";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtected =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/my-profile") ||
    pathname.startsWith("/change-password");

  if (!isProtected) {
    return NextResponse.next();
  }

  if (!isSupabaseConfigured()) {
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
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  // Supabase mode: let Server Components / API verify exact session & refresh
  const hasSupabaseCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));
  if (!hasSupabaseCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/my-profile/:path*", "/change-password/:path*"],
};
