import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getNotificationRepository } from "@/lib/notifications/provider";

const BulkNotificationActionSchema = z.object({
  action: z.literal("mark_all_read"),
});

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const unreadOnly = searchParams.get("unreadOnly") === "true";
  const rawLimit = Number.parseInt(searchParams.get("limit") || "25", 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), 100)
    : 25;

  const repo = getNotificationRepository();
  await repo.syncDynamicNotificationsForUser(session);
  const result = await repo.listNotificationsForUser(session, {
    unreadOnly,
    limit,
  });

  return NextResponse.json({
    data: result.items,
    unreadCount: result.unreadCount,
  });
}

export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = BulkNotificationActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Yêu cầu thao tác thông báo không hợp lệ." },
        { status: 400 }
      );
    }

    const res = await getNotificationRepository().markAllNotificationsReadForUser(
      session
    );
    return NextResponse.json({ data: res });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Cập nhật thông báo thất bại";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
