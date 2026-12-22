import type { FeeRepository } from "./interface";
import { SandboxFeeRepository } from "./sandbox-repository";
import { SupabaseFeeRepository } from "./supabase-repository";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxFeeRepository = new SandboxFeeRepository();
const supabaseFeeRepository = new SupabaseFeeRepository();

export function getFeeRepository(override?: FeeRepository): FeeRepository {
  if (override) return override;
  return isSupabaseConfigured() ? supabaseFeeRepository : sandboxFeeRepository;
}
