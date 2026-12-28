import type {
  AppNotification,
  NotificationSeverity,
  NotificationType,
  SessionUser,
} from "@/types/domain";

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  linkUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  dedupeKey?: string | null;
}

export interface NotificationListResult {
  items: AppNotification[];
  unreadCount: number;
}

export interface NotificationRepository {
  readonly mode: "postgres" | "supabase" | "sandbox";

  listNotificationsForUser(
    user: SessionUser,
    options?: { unreadOnly?: boolean; limit?: number }
  ): Promise<NotificationListResult>;

  syncDynamicNotificationsForUser(
    user: SessionUser
  ): Promise<{ createdCount: number; unreadCount: number }>;

  createNotification(input: CreateNotificationInput): Promise<AppNotification>;

  markNotificationReadForUser(
    user: SessionUser,
    notificationId: string
  ): Promise<AppNotification>;

  markAllNotificationsReadForUser(
    user: SessionUser
  ): Promise<{ updatedCount: number }>;
}
