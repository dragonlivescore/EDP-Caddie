import type { NotificationRepository } from "./interface";
import { SandboxNotificationRepository } from "./sandbox-repository";
import { SupabaseNotificationRepository } from "./supabase-repository";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxNotificationRepository = new SandboxNotificationRepository();
const supabaseNotificationRepository = new SupabaseNotificationRepository();
const postgresNotificationRepository = new SupabaseNotificationRepository(
  () => Promise.resolve(getPostgresQueryClient()),
  "postgres"
);

export function getNotificationRepository(
  override?: NotificationRepository
): NotificationRepository {
  if (override) return override;
  if (isPostgresConfigured()) return postgresNotificationRepository;
  return isSupabaseConfigured()
    ? supabaseNotificationRepository
    : sandboxNotificationRepository;
}
