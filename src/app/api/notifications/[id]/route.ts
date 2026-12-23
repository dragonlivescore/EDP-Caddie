import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getNotificationRepository } from "@/lib/notifications/provider";

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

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
