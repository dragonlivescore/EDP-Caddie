import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseAuthTokenCookieName } from "@/lib/auth/jwt-expiry";
import {
  getSessionUser,
  POSTGRES_SESSION_COOKIE,
  SANDBOX_SESSION_COOKIE,
} from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const isProd = process.env.NODE_ENV === "production";

  if (isPostgresConfigured()) {
    try {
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
    } catch {
      // Always clear session cookie even if audit log fails transiently
    }
  } else if (isSupabaseConfigured()) {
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

  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store, private" } }
  );
  response.cookies.delete(SANDBOX_SESSION_COOKIE);
  if (isPostgresConfigured()) {
    response.cookies.set(POSTGRES_SESSION_COOKIE, "", {
      path: "/",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
    });
  } else if (isSupabaseConfigured()) {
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
