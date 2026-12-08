import type { SqlRow } from "@/lib/data/supabase-mappers";
import type {
  AppNotification,
  NotificationSeverity,
  NotificationType,
} from "@/types/domain";

const str = (v: unknown, fb = "") =>
  typeof v === "string" ? v : v == null ? fb : String(v);
const nullStr = (v: unknown) =>
  typeof v === "string" ? v : v == null ? null : String(v);
const bool = (v: unknown, fb = false) => (typeof v === "boolean" ? v : fb);

export function rowToNotification(row: SqlRow): AppNotification {
  return {
    id: str(row.id),
    userId: str(row.user_id),
    type: str(row.type, "system_alert") as NotificationType,
    severity: str(row.severity, "info") as NotificationSeverity,
    title: str(row.title),
    message: str(row.message),
    linkUrl: nullStr(row.link_url),
    entityType: nullStr(row.entity_type),
    entityId: nullStr(row.entity_id),
    dedupeKey: nullStr(row.dedupe_key),
    isRead: bool(row.is_read, false),
    readAt: nullStr(row.read_at),
    createdAt: str(row.created_at),
  };
}

export function notificationToRow(n: AppNotification): SqlRow {
  return {
    id: n.id,
    user_id: n.userId,
    type: n.type,
    severity: n.severity,
    title: n.title,
    message: n.message,
    link_url: n.linkUrl,
    entity_type: n.entityType,
    entity_id: n.entityId,
    dedupe_key: n.dedupeKey,
    is_read: n.isRead,
    read_at: n.readAt,
    created_at: n.createdAt,
  };
}
