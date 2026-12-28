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
import { hasPermission } from "@/lib/rbac/permissions";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppNotification, SessionUser } from "@/types/domain";

export class SupabaseNotificationRepository implements NotificationRepository {
  readonly mode: "postgres" | "supabase";

  constructor(
    private readonly customClientFactory?: SupabaseClientFactory,
    mode: "postgres" | "supabase" = "supabase"
  ) {
    this.mode = mode;
  }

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

    let listQuery = client
      .from("notifications")
      .select("*")
      .eq("user_id", user.id);
    if (options?.unreadOnly) {
      listQuery = listQuery.eq("is_read", false);
    }

    const [listRes, unreadRes] = await Promise.all([
      listQuery.order("created_at", { ascending: false }).limit(limit),
      client
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("is_read", false),
    ]);

    if (listRes.error) {
      throw formatSupabaseError("Lỗi đọc thông báo", listRes.error);
    }
    if (unreadRes.error) {
      throw formatSupabaseError(
        "Lỗi đếm thông báo chưa đọc",
        unreadRes.error
      );
    }

    const items = ((listRes.data ?? []) as SqlRow[]).map(rowToNotification);
    const unreadCount =
      typeof unreadRes.count === "number"
        ? unreadRes.count
        : (unreadRes.data ?? []).length;

    return {
      items,
      unreadCount,
    };
  }

  async syncDynamicNotificationsForUser(
    user: SessionUser
  ): Promise<{ createdCount: number; unreadCount: number }> {
    const client = await this.getClient();
    const canWriteOps = hasPermission(user, "ops_records:write");
    const snapshot = await loadSnapshotFromSupabase(client, {
      employees: true,
      ops: canWriteOps,
      opsFilter: canWriteOps
        ? { onlyCustomActivePenalties: true, skipAttendance: true }
        : undefined,
      assessmentsLight: true,
      idpGoalsOnly: true,
      notifications: true,
      notificationsUserId: user.id,
    });

    const prevIds = new Set(snapshot.notifications.map((n) => n.id));
    const result = runWithDbSnapshot(snapshot, () =>
      syncDynamicNotificationsInDb(snapshot, user)
    );

    const newNotifications = snapshot.notifications.filter(
      (n) => !prevIds.has(n.id)
    );

    if (newNotifications.length > 0) {
      const withDedupe = newNotifications
        .filter((n) => Boolean(n.dedupeKey))
        .map(notificationToRow);
      const withoutDedupe = newNotifications
        .filter((n) => !n.dedupeKey)
        .map(notificationToRow);

      if (withDedupe.length > 0) {
        const { error: upsertErr } = await client
          .from("notifications")
          .upsert(withDedupe, {
            onConflict: "user_id,dedupe_key",
            ignoreDuplicates: true,
          });
        if (upsertErr) {
          const msg = upsertErr.message || "";
          const code = upsertErr.code || "";
          if (code === "42P10" || msg.includes("42P10") || msg.includes("no unique or exclusion constraint")) {
            // Fallback an toàn cho môi trường chưa áp dụng migration 0029
            for (const row of withDedupe) {
              const { error: singleErr } = await client
                .from("notifications")
                .insert([row]);
              if (singleErr) {
                const sMsg = singleErr.message || "";
                if (!sMsg.includes("duplicate") && !sMsg.includes("23505")) {
                  throw formatSupabaseError("Lỗi đồng bộ thông báo", singleErr);
                }
              }
            }
          } else if (!msg.includes("duplicate") && !msg.includes("23505")) {
            throw formatSupabaseError("Lỗi đồng bộ thông báo", upsertErr);
          }
        }
      }
      if (withoutDedupe.length > 0) {
        await insertRows(client, "notifications", withoutDedupe);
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
    const { data: unreadRows, count: exactCount, error: listErr } = await client
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (listErr) {
      throw formatSupabaseError("Lỗi đọc danh sách thông báo chưa đọc", listErr);
    }

    const count =
      typeof exactCount === "number" ? exactCount : (unreadRows ?? []).length;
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
