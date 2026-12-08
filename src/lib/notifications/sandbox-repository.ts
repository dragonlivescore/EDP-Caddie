import type {
  CreateNotificationInput,
  NotificationListResult,
  NotificationRepository,
} from "./interface";
import {
  createNotification,
  listNotificationsForUser,
  markAllNotificationsReadForUser,
  markNotificationReadForUser,
  syncDynamicNotificationsForUser,
} from "./repository";
import type { AppNotification, SessionUser } from "@/types/domain";

export class SandboxNotificationRepository implements NotificationRepository {
  readonly mode = "sandbox" as const;

  async listNotificationsForUser(
    user: SessionUser,
    options?: { unreadOnly?: boolean; limit?: number }
  ): Promise<NotificationListResult> {
    return listNotificationsForUser(user, options);
  }

  async syncDynamicNotificationsForUser(
    user: SessionUser
  ): Promise<{ createdCount: number; unreadCount: number }> {
    return syncDynamicNotificationsForUser(user);
  }

  async createNotification(
    input: CreateNotificationInput
  ): Promise<AppNotification> {
    return createNotification(input);
  }

  async markNotificationReadForUser(
    user: SessionUser,
    notificationId: string
  ): Promise<AppNotification> {
    return markNotificationReadForUser(user, notificationId);
  }

  async markAllNotificationsReadForUser(
    user: SessionUser
  ): Promise<{ updatedCount: number }> {
    return markAllNotificationsReadForUser(user);
  }
}
