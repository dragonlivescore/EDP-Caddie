import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseAuthTokenCookieName } from "@/lib/auth/jwt-expiry";
import { getSessionUser, SANDBOX_SESSION_COOKIE } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const isProd = process.env.NODE_ENV === "production";

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      if (supabase) await supabase.auth.signOut();
    } catch {
      // Always proceed to clear browser auth cookies even if remote signOut fails transiently
    }
  } else {
    const session = await getSessionUser();
    if (session) {
      await getDataRepository().appendAuditLog({
        actor: session,
        action: "LOGOUT",
        entityType: "auth",
        entityId: session.id,
        reason: "Người dùng đăng xuất",
      });
    }
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SANDBOX_SESSION_COOKIE);
  if (isSupabaseConfigured()) {
    for (const cookie of request.cookies.getAll()) {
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
  }
  return response;
}
