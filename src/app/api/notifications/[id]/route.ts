import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getNotificationRepository } from "@/lib/notifications/provider";

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const updated = await getNotificationRepository().markNotificationReadForUser(
      session,
      id
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể cập nhật thông báo";
    if (msg === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Không tìm thấy thông báo hoặc bạn không có quyền truy cập." },
        { status: 404 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
