import type {
  CreateNotificationInput,
  NotificationListResult,
  NotificationRepository,
} from "./interface";
import {
  createNotificationInDb,
  syncDynamicNotificationsInDb,
} from "./repository";
import { notificationToRow, rowToNotification } from "./supabase-mappers";
import { runWithDbSnapshot } from "@/lib/data/repository";
import type { SqlRow } from "@/lib/data/supabase-mappers";
import type { SupabaseClientFactory } from "@/lib/data/supabase-repository";
import {
  formatSupabaseError,
  insertRows,
  loadSnapshotFromSupabase,
} from "@/lib/data/supabase-snapshot";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppNotification, SessionUser } from "@/types/domain";

export class SupabaseNotificationRepository implements NotificationRepository {
  readonly mode = "supabase" as const;

  constructor(private readonly customClientFactory?: SupabaseClientFactory) {}

  private async getClient(): Promise<SupabaseLikeClient> {
    const client = this.customClientFactory
      ? await this.customClientFactory()
      : ((await createSupabaseServerClient()) as unknown as SupabaseLikeClient | null);
    if (!client) {
      throw new Error(
        "Chưa xác thực phiên Supabase hoặc thiếu cấu hình kết nối."
      );
    }
    return client;
  }

  async listNotificationsForUser(
    user: SessionUser,
    options?: { unreadOnly?: boolean; limit?: number }
  ): Promise<NotificationListResult> {
    const client = await this.getClient();
    const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100);
    const { data, error } = await client
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      throw formatSupabaseError("Lỗi đọc thông báo", error);
    }

    const items = ((data ?? []) as SqlRow[]).map(rowToNotification);
    const unreadCount = items.filter((n) => !n.isRead).length;
    const filtered = options?.unreadOnly ? items.filter((n) => !n.isRead) : items;

    return {
      items: filtered.slice(0, limit),
      unreadCount,
    };
  }

  async syncDynamicNotificationsForUser(
    user: SessionUser
  ): Promise<{ createdCount: number; unreadCount: number }> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      ops: true,
      assessments: true,
      idp: true,
      notifications: true,
    });

    const prevIds = new Set(snapshot.notifications.map((n) => n.id));
    const result = runWithDbSnapshot(snapshot, () =>
      syncDynamicNotificationsInDb(snapshot, user)
    );

    const newNotifications = snapshot.notifications.filter(
      (n) => !prevIds.has(n.id)
    );

    if (newNotifications.length > 0) {
      try {
        await insertRows(
          client,
          "notifications",
          newNotifications.map(notificationToRow)
        );
      } catch (err) {
        // Ignore duplicate dedupeKey race if concurrent request inserted first
        const msg = err instanceof Error ? err.message : "";
        if (!msg.includes("duplicate") && !msg.includes("23505")) {
          throw err;
        }
      }
    }

    return result;
  }

  async createNotification(
    input: CreateNotificationInput
  ): Promise<AppNotification> {
    const client = await this.getClient();
    if (input.dedupeKey?.trim()) {
      const { data: existing, error: findErr } = await client
        .from("notifications")
        .select("*")
        .eq("user_id", input.userId)
        .eq("dedupe_key", input.dedupeKey.trim())
        .maybeSingle();
      if (findErr) {
        throw formatSupabaseError("Lỗi kiểm tra thông báo trùng lặp", findErr);
      }
      if (existing) {
        return rowToNotification(existing as SqlRow);
      }
    }

    const tempSnapshot = { notifications: [] as AppNotification[] } as never;
    const { notification } = createNotificationInDb(tempSnapshot, input);
    await insertRows(client, "notifications", [notificationToRow(notification)]);
    return notification;
  }

  async markNotificationReadForUser(
    user: SessionUser,
    notificationId: string
  ): Promise<AppNotification> {
    const client = await this.getClient();
    const { data: existing, error: findErr } = await client
      .from("notifications")
      .select("*")
      .eq("id", notificationId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (findErr) {
      throw formatSupabaseError("Lỗi tìm thông báo", findErr);
    }
    if (!existing) {
      throw new Error("NOT_FOUND");
    }

    const mapped = rowToNotification(existing as SqlRow);
    if (mapped.isRead) {
      return mapped;
    }

    const now = new Date().toISOString();
    const { error: updateErr } = await client
      .from("notifications")
      .update({ is_read: true, read_at: now })
      .eq("id", notificationId)
      .eq("user_id", user.id);

    if (updateErr) {
      throw formatSupabaseError("Lỗi đánh dấu đã đọc thông báo", updateErr);
    }

    return {
      ...mapped,
      isRead: true,
      readAt: now,
    };
  }

  async markAllNotificationsReadForUser(
    user: SessionUser
  ): Promise<{ updatedCount: number }> {
    const client = await this.getClient();
    const { data: unreadRows, error: listErr } = await client
      .from("notifications")
      .select("id")
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (listErr) {
      throw formatSupabaseError("Lỗi đọc danh sách thông báo chưa đọc", listErr);
    }

    const count = (unreadRows ?? []).length;
    if (count === 0) {
      return { updatedCount: 0 };
    }

    const now = new Date().toISOString();
    const { error: updateErr } = await client
      .from("notifications")
      .update({ is_read: true, read_at: now })
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (updateErr) {
      throw formatSupabaseError("Lỗi đánh dấu tất cả thông báo đã đọc", updateErr);
    }

    return { updatedCount: count };
  }
}
