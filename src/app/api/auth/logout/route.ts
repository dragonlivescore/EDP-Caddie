import { NextResponse } from "next/server";
import { getSessionUser, SANDBOX_SESSION_COOKIE } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  const session = await getSessionUser();

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (supabase) await supabase.auth.signOut();
  } else if (session) {
    await getDataRepository().appendAuditLog({
      actor: session,
      action: "LOGOUT",
      entityType: "auth",
      entityId: session.id,
      reason: "Người dùng đăng xuất",
    });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SANDBOX_SESSION_COOKIE);
  return response;
}
