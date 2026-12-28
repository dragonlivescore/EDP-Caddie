import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function POST() {
  if (
    isPostgresConfigured() ||
    isSupabaseConfigured() ||
    process.env.NODE_ENV === "production"
  ) {
    return NextResponse.json(
      { error: "Khôi phục dữ liệu mẫu bị vô hiệu hóa trên môi trường thực tế." },
      { status: 403 }
    );
  }

  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    await getDataRepository().resetSandboxDatabase(session);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Chỉ System Admin mới được khôi phục dữ liệu mẫu." },
      { status: 403 }
    );
  }
}
