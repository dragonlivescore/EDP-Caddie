import type {
  AssessmentAssignmentDetail,
  AssessmentAssignmentListItem,
  AssessmentCycle,
  AssessmentCycleType,
  AssessmentCycleView,
  AssessmentCycleStatus,
  AssessmentEvidenceType,
  AssessmentPeriodType,
  AssessmentResponderType,
  CalibrationOverview,
  CompetencyFramework,
  SessionUser,
  Team,
  TrainingMilestoneCode,
} from "@/types/domain";
import type { ResponseInputItem } from "./scoring";

export interface MonthlyBatchEvaluationItem {
  assignmentId: string;
  /** Map mã nhóm (M1..M5) hoặc criteriaId -> điểm 1..5 */
  groupScores: Record<string, 1 | 2 | 3 | 4 | 5 | null>;
  bonusAwarded: boolean;
  bonusNote?: string | null;
  generalComment?: string | null;
}

export interface AssessmentsHubInitialData {
  cycles: AssessmentCycleView[];
  frameworks: CompetencyFramework[];
  teams: Team[];
  myAssessments: Array<{
    cycle: AssessmentCycle;
    assignment: AssessmentAssignmentListItem;
  }>;
  selectedCycleId: string;
  initialMonthlyPeriodKey: string;
  assignments: AssessmentAssignmentListItem[];
  calibration: CalibrationOverview | null;
}

export interface MonthlyCarryForwardResult {
  copiedCount: number;
  skippedCount: number;
  sourceCycleCode: string | null;
  sourceCycleName: string | null;
  assignments: AssessmentAssignmentListItem[];
}

export interface AssessmentRepository {
  readonly mode: "postgres" | "supabase" | "sandbox";

  getAssessmentsHubDataForUser(
    actor: SessionUser,
    options?: {
      ensurePeriodKey?: string | null;
      includeCalibration?: boolean;
    }
  ): Promise<AssessmentsHubInitialData>;

  getCycleWithAssignmentsForUser(
    actor: SessionUser,
    cycleId: string,
    filters?: {
      teamId?: string;
      status?: string;
      search?: string;
      onlyDiscrepancy?: boolean;
    }
  ): Promise<{
    cycle: AssessmentCycleView | null;
    assignments: AssessmentAssignmentListItem[];
  }>;

  ensureMonthlyCycleWithAssignmentsForUser(
    actor: SessionUser,
    periodKey?: string | null
  ): Promise<{
    cycle: AssessmentCycleView;
    assignments: AssessmentAssignmentListItem[];
  }>;

  ensureMonthlyCycleForUser(
    actor: SessionUser,
    periodKey?: string | null
  ): Promise<AssessmentCycleView>;

  batchSaveMonthlyEvaluationsForUser(
    actor: SessionUser,
    cycleId: string,
    input: {
      items: MonthlyBatchEvaluationItem[];
      submit: boolean;
    }
  ): Promise<{
    savedCount: number;
    assignments: AssessmentAssignmentListItem[];
  }>;

  carryForwardMonthlyScoresForUser(
    actor: SessionUser,
    cycleId: string,
    opts?: { teamId?: string }
  ): Promise<MonthlyCarryForwardResult>;

  importMonthlyExcelForUser(
    actor: SessionUser,
    cycleId: string,
    input: {
      buffer: Buffer | Uint8Array;
      submit: boolean;
    }
  ): Promise<
    | {
        ok: true;
        savedCount: number;
        skippedEmptyCount: number;
        assignments: AssessmentAssignmentListItem[];
      }
    | {
        ok: false;
        error: string;
        preview?: {
          totalDataRows: number;
          validCount: number;
          skippedEmptyCount: number;
          errorCount: number;
          rows: Array<{
            rowNumber: number;
            cdCode: string | null;
            employeeCode: string;
            employeeName: string;
            status: "valid" | "skipped_empty" | "error";
            errors: string[];
          }>;
        };
      }
  >;

  listFrameworksForUser(actor: SessionUser): Promise<CompetencyFramework[]>;

  updateFrameworkForUser(
    actor: SessionUser,
    frameworkId: string,
    input: {
      name?: string;
      description?: string;
      isActive?: boolean;
      groups?: Array<{
        id: string;
        name?: string;
        weightPercent: number;
        criteria?: Array<{
          id: string;
          name?: string;
          weightInGroup?: number;
          isRequired?: boolean;
          allowNa?: boolean;
          evaluatedByTrainer?: boolean;
        }>;
      }>;
    }
  ): Promise<CompetencyFramework>;

  cloneFrameworkVersionForUser(
    actor: SessionUser,
    frameworkId: string,
    input: { versionLabel: string; name?: string }
  ): Promise<CompetencyFramework>;

  listCyclesForUser(actor: SessionUser): Promise<AssessmentCycleView[]>;

  createCycleForUser(
    actor: SessionUser,
    input: {
      code: string;
      name: string;
      cycleType?: AssessmentCycleType;
      periodType: AssessmentPeriodType;
      startDate: string;
      endDate: string;
      selfReviewDeadline?: string | null;
      managerReviewDeadline?: string | null;
      frameworkId?: string;
      initialStatus?: "draft" | "open" | "self_review" | "manager_review";
      teamIds?: string[];
      employeeIds?: string[];
      penaltyDeductionMode?: "reference_only" | "formula_active";
    }
  ): Promise<AssessmentCycleView>;

  bulkAssignEmployeesToCycleForUser(
    actor: SessionUser,
    cycleId: string,
    employeeIds: string[]
  ): Promise<{ added: number; skipped: number }>;

  updateCycleStatusForUser(
    actor: SessionUser,
    cycleId: string,
    nextStatus: AssessmentCycleStatus,
    note?: string
  ): Promise<AssessmentCycleView>;

  updateCycleDetailsForUser(
    actor: SessionUser,
    cycleId: string,
    input: {
      code?: string;
      name?: string;
      periodType?: AssessmentPeriodType;
      startDate?: string;
      endDate?: string;
      selfReviewDeadline?: string | null;
      managerReviewDeadline?: string | null;
    }
  ): Promise<AssessmentCycleView>;

  deleteCycleForUser(
    actor: SessionUser,
    cycleId: string,
    reason?: string
  ): Promise<{
    deletedCycleId: string;
    deletedCode: string;
    deletedAssignmentsCount: number;
  }>;

  unlockCycleForUser(
    actor: SessionUser,
    cycleId: string,
    input: { reason: string; targetStatus?: "published" | "calibration" }
  ): Promise<AssessmentCycleView>;

  listAssignmentsForCycle(
    actor: SessionUser,
    cycleId: string,
    filters?: {
      teamId?: string;
      status?: string;
      search?: string;
      onlyDiscrepancy?: boolean;
    }
  ): Promise<AssessmentAssignmentListItem[]>;

  findNextEditableMonthlyAssignmentForUser(
    actor: SessionUser,
    cycleId: string,
    currentAssignmentId: string,
    preloadedCycle?: AssessmentCycle
  ): Promise<{ id: string; label: string } | null>;

  getAssignmentDetailForUser(
    actor: SessionUser,
    assignmentId: string
  ): Promise<AssessmentAssignmentDetail>;

  saveAssignmentEvaluationForUser(
    actor: SessionUser,
    assignmentId: string,
    input: {
      responderType: AssessmentResponderType;
      responses: ResponseInputItem[];
      evidence?: Array<{
        criteriaId: string;
        evidenceType: AssessmentEvidenceType;
        title: string;
        description?: string | null;
        referenceUrl?: string | null;
      }>;
      bonusAwarded?: boolean;
      bonusNote?: string | null;
      generalComment?: string | null;
      submit: boolean;
    }
  ): Promise<AssessmentAssignmentDetail>;

  updateAssignmentMilestonesForUser(
    actor: SessionUser,
    assignmentId: string,
    input: {
      unlockedMilestones: TrainingMilestoneCode[];
      note?: string | null;
    }
  ): Promise<AssessmentAssignmentDetail>;

  requestAssignmentRevisionForUser(
    actor: SessionUser,
    assignmentId: string,
    note: string
  ): Promise<AssessmentAssignmentDetail>;

  calibrateAssignmentForUser(
    actor: SessionUser,
    assignmentId: string,
    input: { calibratedScore: number; rationale: string }
  ): Promise<AssessmentAssignmentDetail>;

  getCalibrationOverviewForUser(
    actor: SessionUser,
    cycleId: string
  ): Promise<CalibrationOverview>;

  acknowledgeOrAppealAssignmentForUser(
    actor: SessionUser,
    assignmentId: string,
    input: { action: "acknowledge" | "appeal"; reason?: string }
  ): Promise<AssessmentAssignmentDetail>;

  resolveAppealForUser(
    actor: SessionUser,
    appealId: string,
    input: {
      decision: "accepted" | "rejected";
      resolutionNote: string;
      adjustedFinalScore?: number;
      expectedAssignmentId?: string;
    }
  ): Promise<AssessmentAssignmentDetail>;

  listMyAssessmentsForUser(
    actor: SessionUser
  ): Promise<
    Array<{
      cycle: AssessmentCycle;
      assignment: AssessmentAssignmentListItem;
    }>
  >;

  getActiveCycleDashboardSnippet(actor: SessionUser): Promise<{
    cycle: AssessmentCycleView | null;
  }>;
}
