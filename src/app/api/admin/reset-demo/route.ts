import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

export async function POST() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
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
