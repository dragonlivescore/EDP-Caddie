import type { NotificationRepository } from "./interface";
import { SandboxNotificationRepository } from "./sandbox-repository";
import { SupabaseNotificationRepository } from "./supabase-repository";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxNotificationRepository = new SandboxNotificationRepository();
const supabaseNotificationRepository = new SupabaseNotificationRepository();

export function getNotificationRepository(
  override?: NotificationRepository
): NotificationRepository {
  if (override) return override;
  return isSupabaseConfigured()
    ? supabaseNotificationRepository
    : sandboxNotificationRepository;
}
