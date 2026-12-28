import type { TalentRepository } from "./interface";
import { SandboxTalentRepository } from "./sandbox-repository";
import { SupabaseTalentRepository } from "./supabase-repository";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxTalentRepository = new SandboxTalentRepository();
const supabaseTalentRepository = new SupabaseTalentRepository();
const postgresTalentRepository = new SupabaseTalentRepository(
  () => Promise.resolve(getPostgresQueryClient()),
  "postgres"
);

export function getTalentRepository(
  override?: TalentRepository
): TalentRepository {
  if (override) return override;
  if (isPostgresConfigured()) return postgresTalentRepository;
  return isSupabaseConfigured()
    ? supabaseTalentRepository
    : sandboxTalentRepository;
}
