import type { AnnouncementRepository } from "./interface";
import { SandboxAnnouncementRepository } from "./repository";
import { SupabaseAnnouncementRepository } from "./supabase-repository";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxRepo = new SandboxAnnouncementRepository();
const supabaseRepo = new SupabaseAnnouncementRepository();
const postgresRepo = new SupabaseAnnouncementRepository(
  () => Promise.resolve(getPostgresQueryClient()),
  "postgres"
);

export function getAnnouncementRepository(
  override?: AnnouncementRepository
): AnnouncementRepository {
  if (override) return override;
  if (isPostgresConfigured()) return postgresRepo;
  return isSupabaseConfigured() ? supabaseRepo : sandboxRepo;
}
