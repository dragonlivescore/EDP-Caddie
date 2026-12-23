import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

export async function POST() {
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
