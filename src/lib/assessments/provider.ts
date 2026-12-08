import type { AssessmentRepository } from "./interface";
import { SandboxAssessmentRepository } from "./sandbox-repository";
import { SupabaseAssessmentRepository } from "./supabase-repository";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const sandboxAssessmentRepository = new SandboxAssessmentRepository();
const supabaseAssessmentRepository = new SupabaseAssessmentRepository();

export function getAssessmentRepository(
  override?: AssessmentRepository
): AssessmentRepository {
  if (override) return override;
  return isSupabaseConfigured()
    ? supabaseAssessmentRepository
    : sandboxAssessmentRepository;
}
