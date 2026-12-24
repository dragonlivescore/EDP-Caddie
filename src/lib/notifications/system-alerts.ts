import crypto from "node:crypto";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import type { AppNotification, NotificationSeverity } from "@/types/domain";

export interface SystemAlertParams {
  recipientUserId: string | null | undefined;
  actorUserId: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  linkUrl: string;
  entityType: string;
  entityId: string;
  dedupeKey: string;
}

/**
 * Append a system_alert notification for a caddie.
 * Skips when recipient is missing, is the same person as actor (no self-alert),
 * or when dedupeKey already exists in db.notifications.
 */
export function appendSystemAlertNotification(
  db: SandboxDatabase,
  params: SystemAlertParams
): AppNotification | null {
  const recipientUserId = params.recipientUserId?.trim() || "";
  if (!recipientUserId || recipientUserId === params.actorUserId) {
    return null;
  }

  if (!Array.isArray(db.notifications)) {
    db.notifications = [];
  }

  if (db.notifications.some((n) => n.dedupeKey === params.dedupeKey)) {
    return null;
  }

  const notification: AppNotification = {
    id: crypto.randomUUID(),
    userId: recipientUserId,
    type: "system_alert",
    severity: params.severity,
    title: params.title.trim().slice(0, 140),
    message: params.message.trim().slice(0, 500),
    linkUrl: params.linkUrl,
    entityType: params.entityType,
    entityId: params.entityId,
    dedupeKey: params.dedupeKey,
    isRead: false,
    readAt: null,
    createdAt: new Date().toISOString(),
  };

  db.notifications.unshift(notification);
  return notification;
}
