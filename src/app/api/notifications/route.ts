import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getNotificationRepository } from "@/lib/notifications/provider";

const BulkNotificationActionSchema = z.object({
  action: z.literal("mark_all_read"),
});

// Cooldown đồng bộ thông báo động theo user để tránh bắn truy vấn lặp lại trên mỗi lần F5/mở chuông
const SYNC_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_SYNC_CACHE_USERS = 2000;
const globalForNotifSync = globalThis as unknown as {
  __edpNotifLastSyncByUser?: Map<string, number>;
};

function getSyncCooldownMap(): Map<string, number> {
  if (!globalForNotifSync.__edpNotifLastSyncByUser) {
    globalForNotifSync.__edpNotifLastSyncByUser = new Map<string, number>();
  }
  return globalForNotifSync.__edpNotifLastSyncByUser;
}

function isSyncCooldownActive(userId: string, forceSync: boolean): boolean {
  if (forceSync) return false;
  const now = Date.now();
  const last = getSyncCooldownMap().get(userId);
  return typeof last === "number" && now - last < SYNC_COOLDOWN_MS;
}

function recordSyncSuccess(userId: string): void {
  const now = Date.now();
  const map = getSyncCooldownMap();
  if (map.size >= MAX_SYNC_CACHE_USERS) {
    for (const [k, ts] of map.entries()) {
      if (now - ts >= SYNC_COOLDOWN_MS) map.delete(k);
    }
    if (map.size >= MAX_SYNC_CACHE_USERS) {
      const oldestKey = map.keys().next().value;
      if (oldestKey) map.delete(oldestKey);
    }
  }
  map.set(userId, now);
}

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const { searchParams } = new URL(request.url);
    const unreadOnly = searchParams.get("unreadOnly") === "true";
    const syncParam = searchParams.get("sync");
    const skipSync = syncParam === "false";
    const forceSync = syncParam === "true";
    const rawLimit = Number.parseInt(searchParams.get("limit") || "25", 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 100)
      : 25;

    const repo = getNotificationRepository();
    if (!skipSync && !isSyncCooldownActive(session.id, forceSync)) {
      await repo.syncDynamicNotificationsForUser(session);
      recordSyncSuccess(session.id);
    }
    const result = await repo.listNotificationsForUser(session, {
      unreadOnly,
      limit,
    });

    return NextResponse.json({
      data: result.items,
      unreadCount: result.unreadCount,
    });
  } catch (err) {
    console.error("[api/notifications] GET failed:", err);
    return NextResponse.json(
      { error: "Không thể tải danh sách thông báo." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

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
