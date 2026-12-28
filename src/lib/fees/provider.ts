import type { FeeRepository } from "./interface";
import { SandboxFeeRepository } from "./sandbox-repository";
import { SupabaseFeeRepository } from "./supabase-repository";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxFeeRepository = new SandboxFeeRepository();
const supabaseFeeRepository = new SupabaseFeeRepository();
const postgresFeeRepository = new SupabaseFeeRepository(
  () => Promise.resolve(getPostgresQueryClient()),
  "postgres"
);

export function getFeeRepository(override?: FeeRepository): FeeRepository {
  if (override) return override;
  if (isPostgresConfigured()) return postgresFeeRepository;
  return isSupabaseConfigured() ? supabaseFeeRepository : sandboxFeeRepository;
}
