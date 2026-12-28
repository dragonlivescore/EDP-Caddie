import type { IdpTrainingRepository } from "./interface";
import { SandboxIdpRepository } from "./sandbox-repository";
import { SupabaseIdpRepository } from "./supabase-repository";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxIdpRepository = new SandboxIdpRepository();
const supabaseIdpRepository = new SupabaseIdpRepository();
const postgresIdpRepository = new SupabaseIdpRepository(
  () => Promise.resolve(getPostgresQueryClient()),
  "postgres"
);

export function getIdpRepository(
  override?: IdpTrainingRepository
): IdpTrainingRepository {
  if (override) return override;
  if (isPostgresConfigured()) return postgresIdpRepository;
  return isSupabaseConfigured() ? supabaseIdpRepository : sandboxIdpRepository;
}
