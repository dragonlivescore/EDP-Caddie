import type { DataRepository } from "./interface";
import { SandboxDataRepository } from "./sandbox-repository";
import { SupabaseDataRepository } from "./supabase-repository";
import {
  getActiveBackendMode,
  isPostgresConfigured,
  type ActiveBackendMode,
} from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxDataRepository = new SandboxDataRepository();
const supabaseDataRepository = new SupabaseDataRepository();
const postgresDataRepository = new SupabaseDataRepository(
  () => Promise.resolve(getPostgresQueryClient()),
  { hasDbTriggers: true, mode: "postgres" }
);

export function getActiveRepositoryMode(): ActiveBackendMode {
  return getActiveBackendMode();
}

export function getDataRepository(override?: DataRepository): DataRepository {
  if (override) return override;
  if (isPostgresConfigured()) return postgresDataRepository;
  return isSupabaseConfigured() ? supabaseDataRepository : sandboxDataRepository;
}
