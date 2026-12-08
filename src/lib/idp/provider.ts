import type { IdpTrainingRepository } from "./interface";
import { SandboxIdpRepository } from "./sandbox-repository";
import { SupabaseIdpRepository } from "./supabase-repository";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxIdpRepository = new SandboxIdpRepository();
const supabaseIdpRepository = new SupabaseIdpRepository();

export function getIdpRepository(
  override?: IdpTrainingRepository
): IdpTrainingRepository {
  if (override) return override;
  return isSupabaseConfigured() ? supabaseIdpRepository : sandboxIdpRepository;
}
