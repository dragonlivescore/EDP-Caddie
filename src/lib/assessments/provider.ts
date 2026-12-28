import type { AssessmentRepository } from "./interface";
import { SandboxAssessmentRepository } from "./sandbox-repository";
import { SupabaseAssessmentRepository } from "./supabase-repository";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxAssessmentRepository = new SandboxAssessmentRepository();
const supabaseAssessmentRepository = new SupabaseAssessmentRepository();
const postgresAssessmentRepository = new SupabaseAssessmentRepository(
  () => Promise.resolve(getPostgresQueryClient()),
  "postgres"
);

export function getAssessmentRepository(
  override?: AssessmentRepository
): AssessmentRepository {
  if (override) return override;
  if (isPostgresConfigured()) return postgresAssessmentRepository;
  return isSupabaseConfigured()
    ? supabaseAssessmentRepository
    : sandboxAssessmentRepository;
}
