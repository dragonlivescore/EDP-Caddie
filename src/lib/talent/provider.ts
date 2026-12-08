import type { TalentRepository } from "./interface";
import { SandboxTalentRepository } from "./sandbox-repository";
import { SupabaseTalentRepository } from "./supabase-repository";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxTalentRepository = new SandboxTalentRepository();
const supabaseTalentRepository = new SupabaseTalentRepository();

export function getTalentRepository(
  override?: TalentRepository
): TalentRepository {
  if (override) return override;
  return isSupabaseConfigured()
    ? supabaseTalentRepository
    : sandboxTalentRepository;
}
