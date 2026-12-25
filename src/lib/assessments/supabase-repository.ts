import type { AssessmentRepository } from "./interface";
import {
  acknowledgeOrAppealAssignmentForUser,
  bulkAssignEmployeesToCycleForUser,
  calibrateAssignmentForUser,
  cloneFrameworkVersionForUser,
  createCycleForUser,
  deleteCycleForUser,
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
import { runWithDbSnapshot } from "@/lib/data/repository";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAppealToRow,
  assessmentApprovalToRow,
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  assessmentEvidenceToRow,
  assessmentResponseToRow,
  auditLogToRow,
  calibrationRecordToRow,
  cycleUnlockLogToRow,
  employeeHistoryEventToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import {
  formatSupabaseError,
  insertRows,
  loadSnapshotFromSupabase,
  updateRowById,
  upsertRows,
} from "@/lib/data/supabase-snapshot";
import { idpGoalToRow, idpPlanToRow } from "@/lib/idp/supabase-mappers";
import type { SupabaseClientFactory } from "@/lib/data/supabase-repository";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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

export class SupabaseAssessmentRepository implements AssessmentRepository {
  readonly mode = "supabase" as const;

  constructor(private readonly customClientFactory?: SupabaseClientFactory) {}

  private async getClient(): Promise<SupabaseLikeClient> {
    const client = this.customClientFactory
      ? await this.customClientFactory()
      : ((await createSupabaseServerClient()) as unknown as SupabaseLikeClient | null);
    if (!client) {
      throw new Error(
        "Chưa xác thực phiên Supabase hoặc thiếu cấu hình kết nối."
      );
    }
    return client;
  }

  private async loadSnapshot(
    client: SupabaseLikeClient,
    options?: { includeHistory?: boolean }
  ): Promise<SandboxDatabase> {
    return loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      reportingLines: true,
      ops: true,
      assessments: true,
      idp: true,
      history: Boolean(options?.includeHistory),
    });
  }

  async listFrameworksForUser(
    actor: SessionUser
  ): Promise<CompetencyFramework[]> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      assessments: true,
    });
    return runWithDbSnapshot(snapshot, () => listFrameworksForUser(actor));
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
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      assessments: true,
    });

    const prevFwById = new Map(
      snapshot.competencyFrameworks.map((f) => [f.id, JSON.stringify(f)])
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const updated = runWithDbSnapshot(snapshot, () =>
      updateFrameworkForUser(actor, frameworkId, input)
    );

    for (const fw of snapshot.competencyFrameworks) {
      const prev = prevFwById.get(fw.id);
      if (prev && prev !== JSON.stringify(fw)) {
        await updateRowById(client, "competency_frameworks", fw.id, {
          name: fw.name,
          description: fw.description,
          is_active: fw.isActive,
          updated_at: fw.updatedAt,
        });
      }
    }

    for (const g of updated.groups) {
      await updateRowById(client, "competency_groups", g.id, {
        name: g.name,
        weight_percent: g.weightPercent,
        updated_at: updated.updatedAt,
      });
      for (const c of g.criteria) {
        await updateRowById(client, "competency_criteria", c.id, {
          name: c.name,
          weight_in_group: c.weightInGroup,
          is_required: c.isRequired,
          allow_na: c.allowNa,
          evaluated_by_trainer: c.evaluatedByTrainer,
          updated_at: updated.updatedAt,
        });
      }
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return updated;
  }

  async cloneFrameworkVersionForUser(
    actor: SessionUser,
    frameworkId: string,
    input: { versionLabel: string; name?: string }
  ): Promise<CompetencyFramework> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      assessments: true,
    });
    const prevFwIds = new Set(snapshot.competencyFrameworks.map((f) => f.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const cloned = runWithDbSnapshot(snapshot, () =>
      cloneFrameworkVersionForUser(actor, frameworkId, input)
    );

    for (const fw of snapshot.competencyFrameworks) {
      if (prevFwIds.has(fw.id)) {
        await updateRowById(client, "competency_frameworks", fw.id, {
          is_active: fw.isActive,
        });
      }
    }

    await insertRows(client, "competency_frameworks", [
      {
        id: cloned.id,
        code: cloned.code,
        name: cloned.name,
        version_label: cloned.versionLabel,
        description: cloned.description,
        is_active: cloned.isActive,
        is_locked: cloned.isLocked,
        created_by: cloned.createdBy,
        created_at: cloned.createdAt,
        updated_at: cloned.updatedAt,
      },
    ]);

    const groupRows: SqlRow[] = [];
    const criteriaRows: SqlRow[] = [];
    const indicatorRows: SqlRow[] = [];

    for (const g of cloned.groups) {
      groupRows.push({
        id: g.id,
        framework_id: cloned.id,
        code: g.code,
        name: g.name,
        description: g.description,
        weight_percent: g.weightPercent,
        display_order: g.displayOrder,
        ops_reference_enabled: g.opsReferenceEnabled,
        applicable_team_types: g.applicableTeamTypes ?? [],
        created_at: cloned.createdAt,
        updated_at: cloned.updatedAt,
      });
      for (const c of g.criteria) {
        criteriaRows.push({
          id: c.id,
          group_id: g.id,
          code: c.code,
          name: c.name,
          description: c.description,
          weight_in_group: c.weightInGroup,
          display_order: c.displayOrder,
          is_required: c.isRequired,
          allow_na: c.allowNa,
          evaluated_by_trainer: c.evaluatedByTrainer,
          training_milestone: c.trainingMilestone ?? null,
          created_at: cloned.createdAt,
          updated_at: cloned.updatedAt,
        });
        for (const ind of c.behaviorIndicators) {
          indicatorRows.push({
            criteria_id: c.id,
            level: ind.level,
            level_label: ind.levelLabel,
            behavior_description: ind.behaviorDescription,
          });
        }
      }
    }

    await insertRows(client, "competency_groups", groupRows);
    await insertRows(client, "competency_criteria", criteriaRows);
    await insertRows(client, "behavior_indicators", indicatorRows);

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return cloned;
  }

  async listCyclesForUser(actor: SessionUser): Promise<AssessmentCycleView[]> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    return runWithDbSnapshot(snapshot, () => listCyclesForUser(actor));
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
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);

    const beforeCycleIds = new Set(snapshot.assessmentCycles.map((c) => c.id));
    const beforeAsgIds = new Set(
      snapshot.assessmentAssignments.map((a) => a.id)
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const view = runWithDbSnapshot(snapshot, () =>
      createCycleForUser(actor, input)
    );

    const newCycles = snapshot.assessmentCycles.filter(
      (c) => !beforeCycleIds.has(c.id)
    );
    const newAssignments = snapshot.assessmentAssignments.filter(
      (a) => !beforeAsgIds.has(a.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    await insertRows(
      client,
      "assessment_cycles",
      newCycles.map(assessmentCycleToRow)
    );
    try {
      await insertRows(
        client,
        "assessment_assignments",
        newAssignments.map(assessmentAssignmentToRow)
      );
    } catch (asgErr) {
      // Tránh để lại kỳ đánh giá rỗng 0 phiếu nếu lỗi khi tạo phiếu phân công
      for (const c of newCycles) {
        await client.from("assessment_cycles").delete().eq("id", c.id);
      }
      throw asgErr;
    }
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return view;
  }

  async bulkAssignEmployeesToCycleForUser(
    actor: SessionUser,
    cycleId: string,
    employeeIds: string[]
  ): Promise<{ added: number; skipped: number }> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);

    const beforeAsgIds = new Set(
      snapshot.assessmentAssignments.map((a) => a.id)
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const summary = runWithDbSnapshot(snapshot, () =>
      bulkAssignEmployeesToCycleForUser(actor, cycleId, employeeIds)
    );

    const newAssignments = snapshot.assessmentAssignments.filter(
      (a) => !beforeAsgIds.has(a.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    await insertRows(
      client,
      "assessment_assignments",
      newAssignments.map(assessmentAssignmentToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return summary;
  }

  async updateCycleStatusForUser(
    actor: SessionUser,
    cycleId: string,
    nextStatus: AssessmentCycleStatus,
    note?: string
  ): Promise<AssessmentCycleView> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client, { includeHistory: true });

    const prevAsgById = new Map(
      snapshot.assessmentAssignments.map((a) => [a.id, JSON.stringify(a)])
    );
    const prevEmpById = new Map(
      snapshot.employees.map((e) => [e.id, JSON.stringify(e)])
    );
    const beforeApprIds = new Set(
      snapshot.assessmentApprovals.map((a) => a.id)
    );
    const beforeHistIds = new Set(snapshot.history.map((h) => h.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const beforePlanIds = new Set(snapshot.idpPlans.map((p) => p.id));
    const beforeGoalIds = new Set(snapshot.idpGoals.map((g) => g.id));

    const view = runWithDbSnapshot(snapshot, () =>
      updateCycleStatusForUser(actor, cycleId, nextStatus, note)
    );

    const cycle = snapshot.assessmentCycles.find((c) => c.id === cycleId);
    if (cycle) {
      await updateRowById(client, "assessment_cycles", cycle.id, {
        status: cycle.status,
        published_by: cycle.publishedBy,
        published_at: cycle.publishedAt,
        locked_by: cycle.lockedBy,
        locked_at: cycle.lockedAt,
        updated_at: cycle.updatedAt,
      });
    }

    for (const asg of snapshot.assessmentAssignments) {
      if (asg.cycleId !== cycleId) continue;
      if (prevAsgById.get(asg.id) !== JSON.stringify(asg)) {
        await updateRowById(client, "assessment_assignments", asg.id, {
          status: asg.status,
          final_total_score: asg.finalTotalScore,
          ops_snapshot_json: asg.opsSnapshotJson,
          updated_at: asg.updatedAt,
        });
      }
    }

    for (const emp of snapshot.employees) {
      if (prevEmpById.get(emp.id) !== JSON.stringify(emp)) {
        await updateRowById(client, "employees", emp.id, {
          public_skill_rating: emp.publicSkillRating,
          public_skill_stars: emp.publicSkillStars,
          updated_at: emp.updatedAt,
        });
      }
    }

    const newApprovals = snapshot.assessmentApprovals.filter(
      (a) => !beforeApprIds.has(a.id)
    );
    const newHistory = snapshot.history.filter(
      (h) => !beforeHistIds.has(h.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    await insertRows(
      client,
      "assessment_approvals",
      newApprovals.map(assessmentApprovalToRow)
    );
    await insertRows(
      client,
      "employee_history",
      newHistory.map(employeeHistoryEventToRow)
    );
    const newPlans = snapshot.idpPlans.filter((p) => !beforePlanIds.has(p.id));
    const newGoals = snapshot.idpGoals.filter((g) => !beforeGoalIds.has(g.id));
    await insertRows(client, "idp_plans", newPlans.map(idpPlanToRow));
    await insertRows(client, "idp_goals", newGoals.map(idpGoalToRow));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return view;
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
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const view = runWithDbSnapshot(snapshot, () =>
      updateCycleDetailsForUser(actor, cycleId, input)
    );

    const cycle = snapshot.assessmentCycles.find((c) => c.id === cycleId);
    if (cycle) {
      await updateRowById(client, "assessment_cycles", cycle.id, {
        code: cycle.code,
        name: cycle.name,
        period_type: cycle.periodType,
        start_date: cycle.startDate,
        end_date: cycle.endDate,
        self_review_deadline: cycle.selfReviewDeadline,
        manager_review_deadline: cycle.managerReviewDeadline,
        updated_at: cycle.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return view;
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
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () =>
      deleteCycleForUser(actor, cycleId, reason)
    );

    const { data: deletedRow, error: delErr } = await client
      .from("assessment_cycles")
      .delete()
      .eq("id", cycleId)
      .select("id")
      .maybeSingle();
    if (delErr) {
      throw formatSupabaseError("Không thể xóa kỳ đánh giá", delErr);
    }
    if (!deletedRow) {
      throw new Error(
        "FORBIDDEN: Không thể xóa kỳ đánh giá (không có quyền, kỳ không tồn tại hoặc đã công bố/khóa)."
      );
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return result;
  }

  async unlockCycleForUser(
    actor: SessionUser,
    cycleId: string,
    input: { reason: string; targetStatus?: "published" | "calibration" }
  ): Promise<AssessmentCycleView> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);

    const beforeUnlockIds = new Set(snapshot.cycleUnlockLogs.map((u) => u.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const view = runWithDbSnapshot(snapshot, () =>
      unlockCycleForUser(actor, cycleId, input)
    );

    const cycle = snapshot.assessmentCycles.find((c) => c.id === cycleId);
    if (cycle) {
      await updateRowById(client, "assessment_cycles", cycle.id, {
        status: cycle.status,
        updated_at: cycle.updatedAt,
      });
    }

    const newUnlocks = snapshot.cycleUnlockLogs.filter(
      (u) => !beforeUnlockIds.has(u.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    await insertRows(
      client,
      "cycle_unlock_logs",
      newUnlocks.map(cycleUnlockLogToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return view;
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
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    return runWithDbSnapshot(snapshot, () =>
      listAssignmentsForCycle(actor, cycleId, filters)
    );
  }

  async getAssignmentDetailForUser(
    actor: SessionUser,
    assignmentId: string
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    return runWithDbSnapshot(snapshot, () =>
      getAssignmentDetailForUser(actor, assignmentId)
    );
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
      submit: boolean;
    }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);

    const prevRespById = new Map(
      snapshot.assessmentResponses.map((r) => [r.id, JSON.stringify(r)])
    );
    const beforeEvIds = new Set(snapshot.assessmentEvidence.map((e) => e.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      saveAssignmentEvaluationForUser(actor, assignmentId, input)
    );

    const changedResponses = snapshot.assessmentResponses.filter(
      (r) =>
        r.assignmentId === assignmentId &&
        (!prevRespById.has(r.id) || prevRespById.get(r.id) !== JSON.stringify(r))
    );
    await upsertRows(
      client,
      "assessment_responses",
      changedResponses.map(assessmentResponseToRow),
      "assignment_id,criteria_id,responder_type"
    );

    const newEvidence = snapshot.assessmentEvidence.filter(
      (e) => !beforeEvIds.has(e.id)
    );
    await insertRows(
      client,
      "assessment_evidence",
      newEvidence.map(assessmentEvidenceToRow)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        status: asg.status,
        self_total_score: asg.selfTotalScore,
        manager_total_score: asg.managerTotalScore,
        calibrated_total_score: asg.calibratedTotalScore,
        final_total_score: asg.finalTotalScore,
        group_scores_json: asg.groupScoresJson,
        ops_snapshot_json: asg.opsSnapshotJson,
        self_submitted_at: asg.selfSubmittedAt,
        manager_submitted_at: asg.managerSubmittedAt,
        updated_at: asg.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async updateAssignmentMilestonesForUser(
    actor: SessionUser,
    assignmentId: string,
    input: {
      unlockedMilestones: TrainingMilestoneCode[];
      note?: string | null;
    }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      updateAssignmentMilestonesForUser(actor, assignmentId, input)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        unlocked_milestones: asg.unlockedMilestones,
        milestone_history_json: asg.milestoneHistory,
        group_scores_json: asg.groupScoresJson,
        updated_at: asg.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async requestAssignmentRevisionForUser(
    actor: SessionUser,
    assignmentId: string,
    note: string
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      requestAssignmentRevisionForUser(actor, assignmentId, note)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        status: asg.status,
        revision_note: asg.revisionNote,
        updated_at: asg.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async calibrateAssignmentForUser(
    actor: SessionUser,
    assignmentId: string,
    input: { calibratedScore: number; rationale: string }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const beforeCalIds = new Set(snapshot.calibrationRecords.map((c) => c.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      calibrateAssignmentForUser(actor, assignmentId, input)
    );

    const newCal = snapshot.calibrationRecords.filter(
      (c) => !beforeCalIds.has(c.id)
    );
    await insertRows(
      client,
      "calibration_records",
      newCal.map(calibrationRecordToRow)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        calibrated_total_score: asg.calibratedTotalScore,
        status: asg.status,
        updated_at: asg.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async getCalibrationOverviewForUser(
    actor: SessionUser,
    cycleId: string
  ): Promise<CalibrationOverview> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    return runWithDbSnapshot(snapshot, () =>
      getCalibrationOverviewForUser(actor, cycleId)
    );
  }

  async acknowledgeOrAppealAssignmentForUser(
    actor: SessionUser,
    assignmentId: string,
    input: { action: "acknowledge" | "appeal"; reason?: string }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const beforeAppealIds = new Set(snapshot.assessmentAppeals.map((a) => a.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      acknowledgeOrAppealAssignmentForUser(actor, assignmentId, input)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        status: asg.status,
        acknowledged_at: asg.acknowledgedAt,
        updated_at: asg.updatedAt,
      });
    }

    const newAppeals = snapshot.assessmentAppeals.filter(
      (a) => !beforeAppealIds.has(a.id)
    );
    await insertRows(
      client,
      "assessment_appeals",
      newAppeals.map(assessmentAppealToRow)
    );

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async resolveAppealForUser(
    actor: SessionUser,
    appealId: string,
    input: {
      decision: "accepted" | "rejected";
      resolutionNote: string;
      adjustedFinalScore?: number;
    }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const prevEmpById = new Map(
      snapshot.employees.map((e) => [e.id, JSON.stringify(e)])
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      resolveAppealForUser(actor, appealId, input)
    );

    const appeal = snapshot.assessmentAppeals.find((ap) => ap.id === appealId);
    if (appeal) {
      await updateRowById(client, "assessment_appeals", appeal.id, {
        status: appeal.status,
        resolution_note: appeal.resolutionNote,
        resolved_by: appeal.resolvedBy,
        resolved_by_name: appeal.resolvedByName,
        resolved_at: appeal.resolvedAt,
      });

      const asg = snapshot.assessmentAssignments.find(
        (a) => a.id === appeal.assignmentId
      );
      if (asg) {
        await updateRowById(client, "assessment_assignments", asg.id, {
          status: asg.status,
          final_total_score: asg.finalTotalScore,
          updated_at: asg.updatedAt,
        });
      }
    }

    for (const emp of snapshot.employees) {
      if (prevEmpById.get(emp.id) !== JSON.stringify(emp)) {
        await updateRowById(client, "employees", emp.id, {
          public_skill_rating: emp.publicSkillRating,
          public_skill_stars: emp.publicSkillStars,
          updated_at: emp.updatedAt,
        });
      }
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async listMyAssessmentsForUser(actor: SessionUser): Promise<
    Array<{
      cycle: AssessmentCycle;
      assignment: AssessmentAssignmentListItem;
    }>
  > {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    return runWithDbSnapshot(snapshot, () => listMyAssessmentsForUser(actor));
  }

  async getActiveCycleDashboardSnippet(actor: SessionUser): Promise<{
    cycle: AssessmentCycleView | null;
  }> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    return runWithDbSnapshot(snapshot, () =>
      getActiveCycleDashboardSnippet(actor)
    );
  }
}
