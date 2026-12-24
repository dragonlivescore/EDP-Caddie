import type { AnnouncementRepository } from "./interface";
import { SandboxAnnouncementRepository } from "./repository";
import { SupabaseAnnouncementRepository } from "./supabase-repository";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxRepo = new SandboxAnnouncementRepository();
const supabaseRepo = new SupabaseAnnouncementRepository();

export function getAnnouncementRepository(
  override?: AnnouncementRepository
): AnnouncementRepository {
  if (override) return override;
  return isSupabaseConfigured() ? supabaseRepo : sandboxRepo;
}
