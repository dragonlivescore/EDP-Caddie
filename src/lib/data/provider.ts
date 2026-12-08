import type { DataRepository } from "./interface";
import { SandboxDataRepository } from "./sandbox-repository";
import { SupabaseDataRepository } from "./supabase-repository";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxDataRepository = new SandboxDataRepository();
const supabaseDataRepository = new SupabaseDataRepository();

export function getActiveRepositoryMode(): "supabase" | "sandbox" {
  return isSupabaseConfigured() ? "supabase" : "sandbox";
}

export function getDataRepository(override?: DataRepository): DataRepository {
  if (override) return override;
  return isSupabaseConfigured() ? supabaseDataRepository : sandboxDataRepository;
}
