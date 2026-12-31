import { parseMonthlyAssessmentExcel } from "@/lib/excel/monthly-assessment-excel";
import type {
  AssessmentRepository,
  AssessmentsHubInitialData,
  MonthlyBatchEvaluationItem,
  MonthlyCarryForwardResult,
} from "./interface";
import { getCurrentMonthlyPeriodKey } from "./monthly-period";
import { loadSandboxDb } from "@/lib/data/repository";
import {
  acknowledgeOrAppealAssignmentForUser,
  batchSaveMonthlyEvaluationsForUser,
  bulkAssignEmployeesToCycleForUser,
  calibrateAssignmentForUser,
  carryForwardMonthlyScoresForUser,
  cloneFrameworkVersionForUser,
  createCycleForUser,
  deleteCycleForUser,
  ensureMonthlyCycleForUser,
  findNextEditableMonthlyAssignmentForUser,
  getActiveCycleDashboardSnippet,
  getAssignmentDetailForUser,
  getCalibrationOverviewForUser,
  listAssignmentsForCycle,
  listCyclesForUser,
  listFrameworksForUser,
  listMyAssessmentsForUser,
  requestAssignmentRevisionForUser,
  resolveAppealForUser,
  saveAssignmentEvaluationForUser,
  unlockCycleForUser,
  updateAssignmentMilestonesForUser,
  updateCycleDetailsForUser,
  updateCycleStatusForUser,
  updateFrameworkForUser,
} from "./repository";
import type { ResponseInputItem } from "./scoring";
import type {
  AssessmentAssignmentDetail,
  AssessmentAssignmentListItem,
  AssessmentCycle,
  AssessmentCycleStatus,
  AssessmentCycleType,
  AssessmentCycleView,
  AssessmentEvidenceType,
  AssessmentPeriodType,
  AssessmentResponderType,
  CalibrationOverview,
  CompetencyFramework,
  SessionUser,
  TrainingMilestoneCode,
} from "@/types/domain";

export class SandboxAssessmentRepository implements AssessmentRepository {
  readonly mode = "sandbox" as const;

  async getAssessmentsHubDataForUser(
    actor: SessionUser,
    options?: {
      ensurePeriodKey?: string | null;
      includeCalibration?: boolean;
    }
  ): Promise<AssessmentsHubInitialData> {
    const periodKey = options?.ensurePeriodKey || getCurrentMonthlyPeriodKey();
    const isEmployeeOnly =
      actor.roles.length > 0 &&
      actor.roles.every((r) => r === "caddy_employee");
    let ensuredMonthly: AssessmentCycleView | null = null;
    if (!isEmployeeOnly) {
      try {
        ensuredMonthly = ensureMonthlyCycleForUser(actor, periodKey);
      } catch {
        ensuredMonthly = null;
      }
    }
    const cycles = listCyclesForUser(actor);
    const frameworks = listFrameworksForUser(actor);
    const teams = [...loadSandboxDb().teams];
    const myAssessments = actor.employeeId ? listMyAssessmentsForUser(actor) : [];
    const selectedCycleId =
      ensuredMonthly?.id ||
      cycles.find((c) => c.cycleType === "monthly")?.id ||
      cycles[0]?.id ||
      "";
    const assignments = selectedCycleId
      ? listAssignmentsForCycle(actor, selectedCycleId)
      : [];
    const calibration =
      selectedCycleId && options?.includeCalibration
        ? getCalibrationOverviewForUser(actor, selectedCycleId)
        : null;
    return {
      cycles,
      frameworks,
      teams,
      myAssessments,
      selectedCycleId,
      initialMonthlyPeriodKey: ensuredMonthly?.periodKey || periodKey,
      assignments,
      calibration,
    };
  }

  async getCycleWithAssignmentsForUser(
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
  }> {
    const cycle = listCyclesForUser(actor).find((c) => c.id === cycleId) ?? null;
    if (!cycle) return { cycle: null, assignments: [] };
    const assignments = listAssignmentsForCycle(actor, cycleId, filters);
    return { cycle, assignments };
  }

  async ensureMonthlyCycleWithAssignmentsForUser(
    actor: SessionUser,
    periodKey?: string | null
  ): Promise<{
    cycle: AssessmentCycleView;
    assignments: AssessmentAssignmentListItem[];
  }> {
    const cycle = ensureMonthlyCycleForUser(actor, periodKey);
    const assignments = listAssignmentsForCycle(actor, cycle.id);
    return { cycle, assignments };
  }

  async ensureMonthlyCycleForUser(
    actor: SessionUser,
    periodKey?: string | null
  ): Promise<AssessmentCycleView> {
    return ensureMonthlyCycleForUser(actor, periodKey);
  }

  async batchSaveMonthlyEvaluationsForUser(
    actor: SessionUser,
    cycleId: string,
    input: {
      items: MonthlyBatchEvaluationItem[];
      submit: boolean;
    }
  ): Promise<{
    savedCount: number;
    assignments: AssessmentAssignmentListItem[];
  }> {
    return batchSaveMonthlyEvaluationsForUser(actor, cycleId, input);
  }

  async carryForwardMonthlyScoresForUser(
    actor: SessionUser,
    cycleId: string,
    opts?: { teamId?: string }
  ): Promise<MonthlyCarryForwardResult> {
    return carryForwardMonthlyScoresForUser(actor, cycleId, opts);
  }

  async importMonthlyExcelForUser(
    actor: SessionUser,
    cycleId: string,
    input: {
      buffer: Buffer | Uint8Array;
      submit: boolean;
    }
  ) {
    const cycle = listCyclesForUser(actor).find((c) => c.id === cycleId);
    if (!cycle) throw new Error("NOT_FOUND");
    if (cycle.cycleType !== "monthly") {
      return {
        ok: false as const,
        error: "Nhập Excel đánh giá nhanh chỉ áp dụng cho kỳ Đánh giá Hàng tháng.",
      };
    }
    if (cycle.status === "published" || cycle.status === "locked") {
      return {
        ok: false as const,
        error: "Kỳ đánh giá tháng đã công bố hoặc đã khóa, không thể nhập Excel.",
      };
    }
    const assignments = listAssignmentsForCycle(actor, cycleId);
    const preview = await parseMonthlyAssessmentExcel(input.buffer, assignments);
    if (preview.errorCount > 0) {
      return {
        ok: false as const,
        error: `File Excel còn ${preview.errorCount} dòng lỗi. Vui lòng sửa hết lỗi trước khi nhập lên hệ thống.`,
        preview: {
          totalDataRows: preview.totalDataRows,
          validCount: preview.validCount,
          skippedEmptyCount: preview.skippedEmptyCount,
          errorCount: preview.errorCount,
          rows: preview.rows
            .filter((r) => r.status === "error")
            .slice(0, 30)
            .map((r) => ({
              rowNumber: r.rowNumber,
              cdCode: r.cdCode,
              employeeCode: r.employeeCode,
              employeeName: r.employeeName,
              status: r.status,
              errors: r.errors,
            })),
        },
      };
    }
    if (preview.validItems.length === 0) {
      return {
        ok: false as const,
        error: "Không có dòng hợp lệ nào có điểm để nhập lên hệ thống.",
      };
    }
    const saved = batchSaveMonthlyEvaluationsForUser(actor, cycleId, {
      items: preview.validItems,
      submit: input.submit,
    });
    return {
      ok: true as const,
      savedCount: saved.savedCount,
      skippedEmptyCount: preview.skippedEmptyCount,
      assignments: saved.assignments,
    };
  }

  async listFrameworksForUser(
    actor: SessionUser
  ): Promise<CompetencyFramework[]> {
    return listFrameworksForUser(actor);
  }

  async updateFrameworkForUser(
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
  ): Promise<CompetencyFramework> {
    return updateFrameworkForUser(actor, frameworkId, input);
  }

  async cloneFrameworkVersionForUser(
    actor: SessionUser,
    frameworkId: string,
    input: { versionLabel: string; name?: string }
  ): Promise<CompetencyFramework> {
    return cloneFrameworkVersionForUser(actor, frameworkId, input);
  }

  async listCyclesForUser(actor: SessionUser): Promise<AssessmentCycleView[]> {
    return listCyclesForUser(actor);
  }

  async createCycleForUser(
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
  ): Promise<AssessmentCycleView> {
    return createCycleForUser(actor, input);
  }

  async bulkAssignEmployeesToCycleForUser(
    actor: SessionUser,
    cycleId: string,
    employeeIds: string[]
  ): Promise<{ added: number; skipped: number }> {
    return bulkAssignEmployeesToCycleForUser(actor, cycleId, employeeIds);
  }

  async updateCycleStatusForUser(
    actor: SessionUser,
    cycleId: string,
    nextStatus: AssessmentCycleStatus,
    note?: string
  ): Promise<AssessmentCycleView> {
    return updateCycleStatusForUser(actor, cycleId, nextStatus, note);
  }

  async updateCycleDetailsForUser(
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
  ): Promise<AssessmentCycleView> {
    return updateCycleDetailsForUser(actor, cycleId, input);
  }

  async deleteCycleForUser(
    actor: SessionUser,
    cycleId: string,
    reason?: string
  ): Promise<{
    deletedCycleId: string;
    deletedCode: string;
    deletedAssignmentsCount: number;
  }> {
    return deleteCycleForUser(actor, cycleId, reason);
  }

  async unlockCycleForUser(
    actor: SessionUser,
    cycleId: string,
    input: { reason: string; targetStatus?: "published" | "calibration" }
  ): Promise<AssessmentCycleView> {
    return unlockCycleForUser(actor, cycleId, input);
  }

  async listAssignmentsForCycle(
    actor: SessionUser,
    cycleId: string,
    filters?: {
      teamId?: string;
      status?: string;
      search?: string;
      onlyDiscrepancy?: boolean;
    }
  ): Promise<AssessmentAssignmentListItem[]> {
    return listAssignmentsForCycle(actor, cycleId, filters);
  }

  async findNextEditableMonthlyAssignmentForUser(
    actor: SessionUser,
    cycleId: string,
    currentAssignmentId: string
  ): Promise<{ id: string; label: string } | null> {
    return findNextEditableMonthlyAssignmentForUser(
      actor,
      cycleId,
      currentAssignmentId
    );
  }

  async getAssignmentDetailForUser(
    actor: SessionUser,
    assignmentId: string
  ): Promise<AssessmentAssignmentDetail> {
    return getAssignmentDetailForUser(actor, assignmentId);
  }

  async saveAssignmentEvaluationForUser(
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
  ): Promise<AssessmentAssignmentDetail> {
    return saveAssignmentEvaluationForUser(actor, assignmentId, input);
  }

  async updateAssignmentMilestonesForUser(
    actor: SessionUser,
    assignmentId: string,
    input: {
      unlockedMilestones: TrainingMilestoneCode[];
      note?: string | null;
    }
  ): Promise<AssessmentAssignmentDetail> {
    return updateAssignmentMilestonesForUser(actor, assignmentId, input);
  }

  async requestAssignmentRevisionForUser(
    actor: SessionUser,
    assignmentId: string,
    note: string
  ): Promise<AssessmentAssignmentDetail> {
    return requestAssignmentRevisionForUser(actor, assignmentId, note);
  }

  async calibrateAssignmentForUser(
    actor: SessionUser,
    assignmentId: string,
    input: { calibratedScore: number; rationale: string }
  ): Promise<AssessmentAssignmentDetail> {
    return calibrateAssignmentForUser(actor, assignmentId, input);
  }

  async getCalibrationOverviewForUser(
    actor: SessionUser,
    cycleId: string
  ): Promise<CalibrationOverview> {
    return getCalibrationOverviewForUser(actor, cycleId);
  }

  async acknowledgeOrAppealAssignmentForUser(
    actor: SessionUser,
    assignmentId: string,
    input: { action: "acknowledge" | "appeal"; reason?: string }
  ): Promise<AssessmentAssignmentDetail> {
    return acknowledgeOrAppealAssignmentForUser(actor, assignmentId, input);
  }

  async resolveAppealForUser(
    actor: SessionUser,
    appealId: string,
    input: {
      decision: "accepted" | "rejected";
      resolutionNote: string;
      adjustedFinalScore?: number;
      expectedAssignmentId?: string;
    }
  ): Promise<AssessmentAssignmentDetail> {
    return resolveAppealForUser(actor, appealId, input);
  }

  async listMyAssessmentsForUser(actor: SessionUser): Promise<
    Array<{
      cycle: AssessmentCycle;
      assignment: AssessmentAssignmentListItem;
    }>
  > {
    return listMyAssessmentsForUser(actor);
  }

  async getActiveCycleDashboardSnippet(actor: SessionUser): Promise<{
    cycle: AssessmentCycleView | null;
  }> {
    return getActiveCycleDashboardSnippet(actor);
  }
}
