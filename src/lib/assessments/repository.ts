import crypto from "node:crypto";
import {
  appendAuditLog,
  getOpsStatisticsForUser,
  loadSandboxDb,
  saveSandboxDb,
} from "@/lib/data/repository";
import {
  canApproveFinalAssessment,
  canCalibrateAssessments,
  canManageAssessmentCycles,
  canManageFrameworks,
  canManageNewCaddieAssessments,
  canUnlockAssessmentCycle,
  canViewTotalScore,
  hasPermission,
  isInUserTeamScope,
  shouldDisplayCaddieStars,
} from "@/lib/rbac/permissions";
import { sortCdCodeAsc } from "@/lib/utils";
import type {
  AssessmentAppeal,
  AssessmentApproval,
  AssessmentAssignment,
  AssessmentAssignmentDetail,
  AssessmentAssignmentListItem,
  AssessmentCycle,
  AssessmentCycleStatus,
  AssessmentCycleType,
  AssessmentCycleView,
  AssessmentEvidence,
  AssessmentEvidenceType,
  AssessmentPeriodType,
  AssessmentResponderType,
  AssessmentResponse,
  CalibrationOverview,
  CalibrationRecord,
  CalibrationTeamSummary,
  CompetencyFramework,
  CycleUnlockLog,
  Employee,
  GroupScoreBreakdown,
  OpsReferenceSnapshot,
  SessionUser,
  TeamType,
  TrainingMilestoneCode,
} from "@/types/domain";
import {
  calculateAssessmentScores,
  calculateDiscrepancy,
  getApplicableGroups,
  getPerformanceBand,
  isCriterionUnlocked,
  scoreToPublicStars,
  validateEvaluationSubmission,
  type AssessmentScopeOptions,
  type ResponseInputItem,
  type ValidationIssue,
} from "./scoring";

export class AssessmentValidationError extends Error {
  issues: ValidationIssue[];
  constructor(message: string, issues: ValidationIssue[] = []) {
    super(message);
    this.name = "AssessmentValidationError";
    this.issues = issues;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function canAccessAssignment(
  actor: SessionUser,
  emp: Employee,
  assignment: AssessmentAssignment
): boolean {
  if (actor.employeeId && actor.employeeId === emp.id) return true;
  if (
    actor.employeeId &&
    (assignment.evaluatorEmployeeId === actor.employeeId ||
      assignment.trainerEmployeeId === actor.employeeId)
  ) {
    return true;
  }
  const scope = hasPermission(actor, "assessments:read");
  if (!scope) return false;
  if (actor.primaryRole === "caddy_supervisor" && actor.roles.length === 1) {
    return isInUserTeamScope(actor, emp);
  }
  if (
    actor.roles.includes("gom") ||
    actor.roles.includes("caddy_master") ||
    actor.roles.includes("system_admin") ||
    actor.roles.includes("caddy_assistant") ||
    actor.roles.includes("caddy_trainer")
  ) {
    return true;
  }
  if (actor.roles.includes("caddy_supervisor")) {
    return isInUserTeamScope(actor, emp);
  }
  return false;
}

function isScorePublishedForEmployee(cycle: AssessmentCycle): boolean {
  return cycle.status === "published" || cycle.status === "locked";
}

function canSeeManagerScoresForAssignment(
  actor: SessionUser,
  emp: Employee,
  cycle: AssessmentCycle
): boolean {
  if (
    actor.roles.includes("gom") ||
    actor.roles.includes("caddy_master") ||
    actor.roles.includes("system_admin") ||
    actor.roles.includes("caddy_trainer") ||
    actor.roles.includes("caddy_assistant")
  ) {
    return true;
  }
  if (actor.roles.includes("caddy_supervisor")) {
    return isInUserTeamScope(actor, emp) && actor.employeeId !== emp.id;
  }
  if (actor.employeeId && actor.employeeId === emp.id) {
    return isScorePublishedForEmployee(cycle);
  }
  return false;
}

function buildLiveOpsSnapshot(
  actor: SessionUser,
  emp: Employee,
  cycle: AssessmentCycle
): OpsReferenceSnapshot {
  const stats = getOpsStatisticsForUser(actor, {
    employeeId: emp.id,
    fromDate: cycle.startDate,
    toDate: cycle.endDate,
  });
  const summary = stats.byCaddie[0];
  return {
    fromDate: stats.fromDate,
    toDate: stats.toDate,
    penaltyCount: summary?.penaltyCount ?? 0,
    totalPenaltyDays: summary?.totalPenaltyDays ?? 0,
    leaveCount: summary?.leaveCount ?? 0,
    shiftSwapCount: summary?.shiftSwapCount ?? 0,
    swapSupportCount: summary?.swapSupportCount ?? 0,
    hasAlert: summary?.hasAlert ?? false,
    alerts: summary?.alerts ?? [],
    recentPenalties: stats.penalties
      .filter((p) => !p.isVoided)
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        incidentDate: p.incidentDate,
        violationContent: p.violationContent,
        penaltyMode: p.penaltyMode,
        penaltyDays: p.penaltyDays,
        effectivePenaltyDays: p.effectivePenaltyDays,
        customHandling: p.customHandling,
        supplementsCount: p.supplements.length,
      })),
  };
}

function computeGroupBreakdowns(
  framework: CompetencyFramework,
  allResponses: AssessmentResponse[],
  opts?: AssessmentScopeOptions
): {
  groupScores: GroupScoreBreakdown[];
  selfTotal: number | null;
  managerTotal: number | null;
} {
  const selfSummary = calculateAssessmentScores(
    framework,
    allResponses.filter((r) => r.responderType === "self"),
    opts
  );
  const mgrSummary = calculateAssessmentScores(
    framework,
    allResponses.filter((r) => r.responderType === "manager"),
    opts
  );
  const trnSummary = calculateAssessmentScores(
    framework,
    allResponses.filter((r) => r.responderType === "trainer"),
    opts
  );

  const groupScores: GroupScoreBreakdown[] = selfSummary.groups.map((sg) => {
    const m = mgrSummary.groups.find((x) => x.groupId === sg.groupId);
    const t = trnSummary.groups.find((x) => x.groupId === sg.groupId);
    return {
      groupId: sg.groupId,
      groupCode: sg.groupCode,
      groupName: sg.groupName,
      weightPercent: sg.weightPercent,
      selfScore: sg.score,
      managerScore: m?.score ?? null,
      trainerScore: t?.score ?? null,
      scoredCriteriaCount: m?.scoredCriteriaCount ?? sg.scoredCriteriaCount,
      naCriteriaCount: m?.naCriteriaCount ?? sg.naCriteriaCount,
      totalCriteriaCount: sg.totalCriteriaCount,
    };
  });

  return {
    groupScores,
    selfTotal: selfSummary.totalScore,
    managerTotal: mgrSummary.totalScore,
  };
}

function toAssignmentListItem(
  db: ReturnType<typeof loadSandboxDb>,
  actor: SessionUser,
  assignment: AssessmentAssignment,
  cycle: AssessmentCycle
): AssessmentAssignmentListItem | null {
  const emp = db.employees.find((e) => e.id === assignment.employeeId);
  if (!emp || !canAccessAssignment(actor, emp, assignment)) return null;

  const team = emp.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  const pos = db.positions.find((p) => p.id === emp.positionId);
  const evaluator = assignment.evaluatorEmployeeId
    ? db.employees.find((e) => e.id === assignment.evaluatorEmployeeId)
    : null;
  const trainer = assignment.trainerEmployeeId
    ? db.employees.find((e) => e.id === assignment.trainerEmployeeId)
    : null;

  const canSeeScore =
    canViewTotalScore(actor, emp) &&
    (actor.employeeId !== emp.id ||
      isScorePublishedForEmployee(cycle) ||
      actor.roles.includes("gom") ||
      actor.roles.includes("caddy_master"));

  const canSeeSelf =
    actor.employeeId === emp.id || canSeeManagerScoresForAssignment(actor, emp, cycle);

  const rawSelf = canSeeSelf ? assignment.selfTotalScore : null;
  const rawMgr = canSeeScore ? assignment.managerTotalScore : null;
  const rawCal = canSeeScore ? assignment.calibratedTotalScore : null;
  const rawFinal = canSeeScore ? assignment.finalTotalScore : null;

  const disc =
    canSeeScore && assignment.selfTotalScore !== null && assignment.managerTotalScore !== null
      ? calculateDiscrepancy(assignment.selfTotalScore, assignment.managerTotalScore)
      : { gap: 0, isLargeDiscrepancy: false };

  // Quick ops count in cycle range
  const penalties = db.penaltyRecords.filter(
    (p) =>
      !p.isVoided &&
      p.employeeId === emp.id &&
      p.incidentDate >= cycle.startDate &&
      p.incidentDate <= cycle.endDate
  );
  const marks = db.attendanceMarks.filter(
    (m) =>
      !m.isVoided &&
      m.employeeId === emp.id &&
      m.markDate >= cycle.startDate &&
      m.markDate <= cycle.endDate
  );

  const pendingAppealCount = db.assessmentAppeals.filter(
    (ap) => ap.assignmentId === assignment.id && ap.status === "pending"
  ).length;

  return {
    id: assignment.id,
    cycleId: assignment.cycleId,
    employeeId: emp.id,
    cdCode: emp.cdCode,
    employeeCode: emp.employeeCode,
    employeeName: emp.fullName,
    teamId: emp.teamId,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    teamType: team?.teamType ?? null,
    positionCode: pos?.code ?? "CADDIE_C",
    positionName: pos?.name ?? "Caddie",
    caddieGrade: emp.caddieGrade,
    showStarBadge: shouldDisplayCaddieStars(pos?.code),
    unlockedMilestones: assignment.unlockedMilestones || ["M1_ORIENTATION"],
    evaluatorEmployeeId: assignment.evaluatorEmployeeId,
    evaluatorName: evaluator?.fullName ?? null,
    evaluatorRoleType: assignment.evaluatorRoleType,
    trainerEmployeeId: assignment.trainerEmployeeId,
    trainerName: trainer?.fullName ?? null,
    status: assignment.status,
    selfTotalScore: rawSelf,
    managerTotalScore: rawMgr,
    calibratedTotalScore: rawCal,
    finalTotalScore: rawFinal,
    discrepancyGap: disc.gap,
    isLargeDiscrepancy: disc.isLargeDiscrepancy,
    canViewTotalScore: canSeeScore,
    opsQuick: {
      penaltyCount: penalties.length,
      totalPenaltyDays: round2(
        penalties.reduce((acc, p) => {
          const extra = (p.supplements || []).reduce(
            (s, x) => s + (Number(x.additionalPenaltyDays) || 0),
            0
          );
          return acc + p.penaltyDays + extra;
        }, 0)
      ),
      leaveCount: marks.filter((m) => m.markType === "leave").length,
      shiftSwapCount: marks.filter((m) => m.markType === "shift_swap").length,
    },
    revisionNote: assignment.revisionNote,
    pendingAppealCount,
    selfSubmittedAt: assignment.selfSubmittedAt,
    managerSubmittedAt: assignment.managerSubmittedAt,
    acknowledgedAt: assignment.acknowledgedAt,
  };
}

// =============================================================================
// 1. Frameworks API
// =============================================================================

export function listFrameworksForUser(actor: SessionUser): CompetencyFramework[] {
  if (!hasPermission(actor, "frameworks:read")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  return clone(
    [...db.competencyFrameworks].sort((a, b) =>
      a.isActive === b.isActive ? b.createdAt.localeCompare(a.createdAt) : a.isActive ? -1 : 1
    )
  );
}

export function updateFrameworkForUser(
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
): CompetencyFramework {
  if (!canManageFrameworks(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const fw = db.competencyFrameworks.find((f) => f.id === frameworkId);
  if (!fw) throw new Error("NOT_FOUND");
  if (fw.isLocked) {
    throw new Error("FRAMEWORK_LOCKED");
  }

  const oldSnapshot = clone({
    name: fw.name,
    groups: fw.groups.map((g) => ({ id: g.id, code: g.code, weightPercent: g.weightPercent })),
  });

  if (input.groups) {
    const coreGroupIds = new Set(
      fw.groups
        .filter((g) => !g.applicableTeamTypes || g.applicableTeamTypes.length === 0)
        .map((g) => g.id)
    );
    const sumCoreWeights = input.groups
      .filter((g) => coreGroupIds.has(g.id))
      .reduce((acc, g) => acc + g.weightPercent, 0);
    if (Math.abs(sumCoreWeights - 100) > 0.01) {
      throw new AssessmentValidationError(
        `Tổng trọng số các nhóm chung (A, B, C) phải bằng 100% (hiện tại là ${sumCoreWeights}%).`
      );
    }
    for (const gPatch of input.groups) {
      const targetGroup = fw.groups.find((g) => g.id === gPatch.id);
      if (!targetGroup) continue;
      if (gPatch.weightPercent < 0 || gPatch.weightPercent > 100) {
        throw new AssessmentValidationError("Trọng số nhóm phải từ 0% đến 100%.");
      }
      targetGroup.weightPercent = gPatch.weightPercent;
      if (gPatch.name?.trim()) targetGroup.name = gPatch.name.trim();
      if (gPatch.criteria) {
        for (const cPatch of gPatch.criteria) {
          const targetCrit = targetGroup.criteria.find((c) => c.id === cPatch.id);
          if (!targetCrit) continue;
          if (cPatch.name?.trim()) targetCrit.name = cPatch.name.trim();
          if (typeof cPatch.weightInGroup === "number" && cPatch.weightInGroup > 0) {
            targetCrit.weightInGroup = cPatch.weightInGroup;
          }
          if (typeof cPatch.isRequired === "boolean") {
            targetCrit.isRequired = cPatch.isRequired;
          }
          if (typeof cPatch.allowNa === "boolean") {
            targetCrit.allowNa = cPatch.allowNa;
          }
          if (typeof cPatch.evaluatedByTrainer === "boolean") {
            targetCrit.evaluatedByTrainer = cPatch.evaluatedByTrainer;
          }
        }
      }
    }
  }

  if (input.name?.trim()) fw.name = input.name.trim();
  if (typeof input.description === "string") fw.description = input.description.trim();
  if (typeof input.isActive === "boolean") {
    if (input.isActive) {
      for (const other of db.competencyFrameworks) {
        other.isActive = other.id === fw.id;
      }
    } else {
      fw.isActive = false;
    }
  }
  fw.updatedAt = new Date().toISOString();
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "UPDATE_COMPETENCY_FRAMEWORK",
    entityType: "competency_framework",
    entityId: fw.id,
    oldData: oldSnapshot,
    newData: {
      name: fw.name,
      groups: fw.groups.map((g) => ({ id: g.id, code: g.code, weightPercent: g.weightPercent })),
    },
  });

  return clone(fw);
}

export function cloneFrameworkVersionForUser(
  actor: SessionUser,
  frameworkId: string,
  input: { versionLabel: string; name?: string }
): CompetencyFramework {
  if (!canManageFrameworks(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const source = db.competencyFrameworks.find((f) => f.id === frameworkId);
  if (!source) throw new Error("NOT_FOUND");

  const versionLabel = input.versionLabel.trim();
  if (!versionLabel) {
    throw new AssessmentValidationError("Vui lòng nhập tên phiên bản mới (VD: v1.1).");
  }

  const now = new Date().toISOString();
  const newFwId = `fw-${crypto.randomUUID().slice(0, 8)}`;
  const cloned = clone(source);
  cloned.id = newFwId;
  cloned.code = `${source.code}_${versionLabel.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()}_${Date.now().toString().slice(-4)}`;
  cloned.versionLabel = versionLabel;
  cloned.name = input.name?.trim() || `${source.name} (${versionLabel})`;
  cloned.isLocked = false;
  cloned.isActive = true;
  cloned.createdBy = actor.id;
  cloned.createdAt = now;
  cloned.updatedAt = now;

  for (const g of cloned.groups) {
    const newGroupId = `grp-${crypto.randomUUID().slice(0, 8)}`;
    g.id = newGroupId;
    g.frameworkId = newFwId;
    for (const c of g.criteria) {
      c.id = `crit-${crypto.randomUUID().slice(0, 8)}`;
      c.groupId = newGroupId;
    }
  }

  for (const existing of db.competencyFrameworks) {
    existing.isActive = false;
  }
  db.competencyFrameworks.unshift(cloned);
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "CLONE_COMPETENCY_FRAMEWORK",
    entityType: "competency_framework",
    entityId: cloned.id,
    newData: { sourceId: source.id, versionLabel: cloned.versionLabel, name: cloned.name },
  });

  return clone(cloned);
}

// =============================================================================
// 2. Cycles & 11-Step Lifecycle API
// =============================================================================

export function listCyclesForUser(actor: SessionUser): AssessmentCycleView[] {
  if (!hasPermission(actor, "assessments:read")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  return db.assessmentCycles
    .slice()
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map((cycle) => {
      const fw = db.competencyFrameworks.find((f) => f.id === cycle.frameworkId);
      const cycleAssignments = db.assessmentAssignments.filter(
        (a) => a.cycleId === cycle.id
      );
      const scoped = cycleAssignments
        .map((a) => toAssignmentListItem(db, actor, a, cycle))
        .filter((x): x is AssessmentAssignmentListItem => Boolean(x));

      const pendingAppealsCount = scoped.reduce(
        (acc, a) => acc + a.pendingAppealCount,
        0
      );

      return {
        ...clone(cycle),
        frameworkName: fw?.name ?? "Khung năng lực CD",
        frameworkVersion: fw?.versionLabel ?? "v1.0",
        totalAssignments: scoped.length,
        selfSubmittedCount: scoped.filter((a) => a.selfSubmittedAt !== null).length,
        managerSubmittedCount: scoped.filter((a) => a.managerSubmittedAt !== null).length,
        calibratedCount: scoped.filter((a) => a.calibratedTotalScore !== null).length,
        publishedOrAcknowledgedCount: scoped.filter((a) =>
          ["published", "acknowledged", "appealed"].includes(a.status)
        ).length,
        largeDiscrepancyCount: scoped.filter((a) => a.isLargeDiscrepancy).length,
        pendingAppealsCount,
        approvals: clone(
          db.assessmentApprovals.filter((ap) => ap.cycleId === cycle.id)
        ),
        unlockLogs: clone(
          db.cycleUnlockLogs.filter((u) => u.cycleId === cycle.id)
        ),
      };
    });
}

export function createCycleForUser(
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
  }
): AssessmentCycleView {
  const cycleType: AssessmentCycleType = input.cycleType || "periodic";
  if (cycleType === "new_caddie_onboarding") {
    if (!canManageNewCaddieAssessments(actor)) {
      throw new Error("FORBIDDEN");
    }
  } else if (!canManageAssessmentCycles(actor)) {
    throw new Error("FORBIDDEN");
  }
  if (input.endDate < input.startDate) {
    throw new AssessmentValidationError("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.");
  }

  const db = loadSandboxDb();
  const cleanCode = input.code.trim().toUpperCase();
  if (!cleanCode || !input.name.trim()) {
    throw new AssessmentValidationError("Mã kỳ và tên kỳ đánh giá là bắt buộc.");
  }
  if (db.assessmentCycles.some((c) => c.code.toUpperCase() === cleanCode)) {
    throw new AssessmentValidationError(`Mã kỳ đánh giá "${cleanCode}" đã tồn tại.`);
  }

  const fw =
    (input.frameworkId
      ? db.competencyFrameworks.find((f) => f.id === input.frameworkId)
      : db.competencyFrameworks.find((f) => f.isActive)) ??
    db.competencyFrameworks[0];
  if (!fw) {
    throw new AssessmentValidationError("Chưa có khung năng lực hợp lệ.");
  }

  const now = new Date().toISOString();
  const cycleId = `cycle-${crypto.randomUUID().slice(0, 8)}`;
  const cycle: AssessmentCycle = {
    id: cycleId,
    code: cleanCode,
    name: input.name.trim(),
    cycleType,
    periodType: input.periodType,
    startDate: input.startDate,
    endDate: input.endDate,
    selfReviewDeadline: input.selfReviewDeadline || null,
    managerReviewDeadline: input.managerReviewDeadline || null,
    frameworkId: fw.id,
    status:
      input.initialStatus ||
      (cycleType === "new_caddie_onboarding" ? "manager_review" : "open"),
    penaltyDeductionMode: "reference_only",
    createdBy: actor.id,
    publishedBy: null,
    publishedAt: null,
    lockedBy: null,
    lockedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  fw.isLocked = true;
  fw.updatedAt = now;

  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const primaryLineMap = new Map<string, string>();
  const primaryRelMap = new Map<string, string>();
  const trainerLineMap = new Map<string, string>();

  for (const rl of db.reportingLines) {
    if (rl.effectiveTo !== null) continue;
    if (rl.relationshipType === "assigned_trainer") {
      trainerLineMap.set(rl.employeeId, rl.managerEmployeeId);
    } else if (rl.isPrimary) {
      primaryLineMap.set(rl.employeeId, rl.managerEmployeeId);
      primaryRelMap.set(rl.employeeId, rl.relationshipType);
    }
  }

  // CD Master & GOM không có phiếu đánh giá (quản lý mức cao, đánh giá ở hệ thống khác)
  const targetEmployees = db.employees.filter((emp) => {
    if (emp.employmentStatus === "resigned") return false;
    if (emp.positionId === "pos-gom" || emp.positionId === "pos-master") {
      return false;
    }
    if (
      actor.primaryRole === "caddy_supervisor" &&
      actor.roles.length === 1 &&
      !isInUserTeamScope(actor, emp)
    ) {
      return false;
    }
    if (input.employeeIds && input.employeeIds.length > 0) {
      return input.employeeIds.includes(emp.id);
    }
    if (input.teamIds && input.teamIds.length > 0) {
      return emp.teamId ? input.teamIds.includes(emp.teamId) : false;
    }
    if (cycleType === "new_caddie_onboarding") {
      return emp.employmentStatus === "probation";
    }
    return true;
  });

  if (targetEmployees.length === 0) {
    throw new AssessmentValidationError(
      cycleType === "new_caddie_onboarding"
        ? "Không có CD mới (thử việc) nào phù hợp để mở kỳ đánh giá."
        : "Không có nhân sự phù hợp để tạo kỳ đánh giá."
    );
  }

  const initialMilestones: TrainingMilestoneCode[] =
    cycleType === "new_caddie_onboarding"
      ? ["M1_ORIENTATION"]
      : ["M1_ORIENTATION", "M2_GOLF_BASICS", "M3_CART_SAFETY", "M4_FIELD_PRACTICE"];

  for (const emp of targetEmployees) {
    const team = emp.teamId ? teamMap.get(emp.teamId) : null;
    const applicableGroups = getApplicableGroups(fw, team?.teamType ?? null);
    let evaluatorEmployeeId: string | null = primaryLineMap.get(emp.id) ?? "emp-cm-1";
    let evaluatorRoleType: AssessmentAssignment["evaluatorRoleType"] = "direct_supervisor";
    if (cycleType === "new_caddie_onboarding") {
      evaluatorEmployeeId =
        trainerLineMap.get(emp.id) ?? primaryLineMap.get(emp.id) ?? "emp-tr-1";
    } else if (primaryRelMap.get(emp.id) === "caddie_master") {
      evaluatorEmployeeId = "emp-cm-1";
      evaluatorRoleType = "caddie_master";
    }

    const emptyGroupScores = applicableGroups.map((g) => ({
      groupId: g.id,
      groupCode: g.code,
      groupName: g.name,
      weightPercent: g.weightPercent,
      selfScore: null,
      managerScore: null,
      trainerScore: null,
      scoredCriteriaCount: 0,
      naCriteriaCount: 0,
      totalCriteriaCount: g.criteria.filter((c) =>
        isCriterionUnlocked(c, cycleType, initialMilestones)
      ).length,
    }));

    db.assessmentAssignments.push({
      id: `asg-${cycleId}-${emp.id}`,
      cycleId,
      employeeId: emp.id,
      evaluatorEmployeeId,
      trainerEmployeeId: trainerLineMap.get(emp.id) ?? null,
      evaluatorRoleType,
      status: "not_started",
      selfTotalScore: null,
      managerTotalScore: null,
      calibratedTotalScore: null,
      finalTotalScore: null,
      groupScoresJson: emptyGroupScores,
      opsSnapshotJson: null,
      unlockedMilestones: [...initialMilestones],
      milestoneHistory:
        cycleType === "new_caddie_onboarding"
          ? [
              {
                milestone: "M1_ORIENTATION",
                unlockedAt: now,
                unlockedBy: actor.id,
                unlockedByName: actor.fullName,
                note: "Mở khóa mặc định Chặng 1 khi bắt đầu đánh giá CD mới.",
              },
            ]
          : [],
      revisionNote: null,
      selfSubmittedAt: null,
      managerSubmittedAt: null,
      acknowledgedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  db.assessmentCycles.unshift(cycle);
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "CREATE_ASSESSMENT_CYCLE",
    entityType: "assessment_cycle",
    entityId: cycleId,
    newData: {
      code: cycle.code,
      name: cycle.name,
      cycleType: cycle.cycleType,
      frameworkId: fw.id,
      assignmentsCount: targetEmployees.length,
    },
  });

  return listCyclesForUser(actor).find((c) => c.id === cycleId)!;
}

export function updateCycleStatusForUser(
  actor: SessionUser,
  cycleId: string,
  nextStatus: AssessmentCycleStatus,
  note?: string
): AssessmentCycleView {
  const db = loadSandboxDb();
  const cycle = db.assessmentCycles.find((c) => c.id === cycleId);
  if (!cycle) throw new Error("NOT_FOUND");
  if (cycle.status === "locked") {
    throw new AssessmentValidationError(
      "Kỳ đánh giá đã khóa. Chỉ CD Master hoặc GOM mới có quyền mở khóa kỳ kèm lý do bắt buộc."
    );
  }

  const prevStatus = cycle.status;
  const now = new Date().toISOString();

  if (nextStatus === "published") {
    if (!canApproveFinalAssessment(actor)) {
      throw new Error("FORBIDDEN_GOM_ONLY");
    }
    cycle.status = "published";
    cycle.publishedBy = actor.id;
    cycle.publishedAt = now;
    cycle.updatedAt = now;

    db.assessmentApprovals.unshift({
      id: `appr-${crypto.randomUUID().slice(0, 8)}`,
      cycleId: cycle.id,
      approvalStep: "gom_final_approve",
      decision: "approved",
      note: note?.trim() || "Phê duyệt chốt kỳ đánh giá và công bố kết quả.",
      approvedBy: actor.id,
      approvedByName: actor.fullName,
      approvedByRole: actor.primaryRole,
      createdAt: now,
    });

    for (const assignment of db.assessmentAssignments) {
      if (assignment.cycleId !== cycle.id) continue;
      const effectiveFinal =
        assignment.calibratedTotalScore ??
        assignment.managerTotalScore ??
        assignment.selfTotalScore;
      assignment.finalTotalScore = effectiveFinal;
      if (!["acknowledged", "appealed"].includes(assignment.status)) {
        assignment.status = "published";
      }
      assignment.updatedAt = now;

      const emp = db.employees.find((e) => e.id === assignment.employeeId);
      if (emp && effectiveFinal !== null) {
        emp.publicSkillRating = effectiveFinal;
        emp.publicSkillStars = scoreToPublicStars(effectiveFinal);
        emp.updatedAt = now;

        const alreadyLogged = db.history.some(
          (h) =>
            h.employeeId === emp.id &&
            h.eventType === "assessment_completed" &&
            (h.newValue as { cycleId?: string } | null)?.cycleId === cycle.id
        );
        if (!alreadyLogged) {
          db.history.unshift({
            id: `hist-edp-${cycle.id}-${emp.id}`,
            employeeId: emp.id,
            eventType: "assessment_completed",
            eventDate: cycle.endDate,
            title: `Hoàn thành ${cycle.name}`,
            description: `Điểm tổng hợp chính thức: ${effectiveFinal.toFixed(2)}/5.00 (Đã phê duyệt công bố).`,
            oldValue: null,
            newValue: {
              cycleId: cycle.id,
              cycleCode: cycle.code,
              finalTotalScore: effectiveFinal,
            },
            recordedBy: actor.id,
            recordedByName: actor.fullName,
            createdAt: now,
          });
        }
      }
    }
  } else if (nextStatus === "locked") {
    if (!canApproveFinalAssessment(actor) && !canManageAssessmentCycles(actor)) {
      throw new Error("FORBIDDEN");
    }
    if (cycle.status !== "published") {
      throw new AssessmentValidationError(
        "Chỉ có thể khóa kỳ sau khi GOM đã phê duyệt công bố kết quả (published)."
      );
    }
    cycle.status = "locked";
    cycle.lockedBy = actor.id;
    cycle.lockedAt = now;
    cycle.updatedAt = now;

    db.assessmentApprovals.unshift({
      id: `appr-${crypto.randomUUID().slice(0, 8)}`,
      cycleId: cycle.id,
      approvalStep: "cycle_lock",
      decision: "approved",
      note: note?.trim() || "Khóa kỳ đánh giá và lưu lịch sử bất biến.",
      approvedBy: actor.id,
      approvedByName: actor.fullName,
      approvedByRole: actor.primaryRole,
      createdAt: now,
    });
  } else {
    if (!canManageAssessmentCycles(actor) && !canApproveFinalAssessment(actor)) {
      throw new Error("FORBIDDEN");
    }
    if (nextStatus === "calibration" && prevStatus === "pending_gom_approval") {
      if (!canApproveFinalAssessment(actor) && !canCalibrateAssessments(actor)) {
        throw new Error("FORBIDDEN");
      }
      db.assessmentApprovals.unshift({
        id: `appr-${crypto.randomUUID().slice(0, 8)}`,
        cycleId: cycle.id,
        approvalStep: "gom_final_approve",
        decision: "returned",
        note: note?.trim() || "Trả lại vòng Hiệu chỉnh (Calibration).",
        approvedBy: actor.id,
        approvedByName: actor.fullName,
        approvedByRole: actor.primaryRole,
        createdAt: now,
      });
    } else if (nextStatus === "pending_gom_approval") {
      db.assessmentApprovals.unshift({
        id: `appr-${crypto.randomUUID().slice(0, 8)}`,
        cycleId: cycle.id,
        approvalStep: "cd_master_review",
        decision: "approved",
        note: note?.trim() || "CD Master tổng hợp hoàn tất và trình GOM phê duyệt.",
        approvedBy: actor.id,
        approvedByName: actor.fullName,
        approvedByRole: actor.primaryRole,
        createdAt: now,
      });
    }
    cycle.status = nextStatus;
    cycle.updatedAt = now;
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "UPDATE_ASSESSMENT_CYCLE_STATUS",
    entityType: "assessment_cycle",
    entityId: cycle.id,
    oldData: { status: prevStatus },
    newData: { status: cycle.status },
    reason: note || null,
  });

  return listCyclesForUser(actor).find((c) => c.id === cycle.id)!;
}

export function unlockCycleForUser(
  actor: SessionUser,
  cycleId: string,
  input: { reason: string; targetStatus?: "published" | "calibration" }
): AssessmentCycleView {
  if (!canUnlockAssessmentCycle(actor)) {
    throw new Error("FORBIDDEN_GOM_ONLY");
  }
  const db = loadSandboxDb();
  const cycle = db.assessmentCycles.find((c) => c.id === cycleId);
  if (!cycle) throw new Error("NOT_FOUND");
  if (cycle.status !== "locked") {
    throw new AssessmentValidationError("Kỳ đánh giá hiện không ở trạng thái đã khóa.");
  }
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 20) {
    throw new AssessmentValidationError(
      "Lý do mở khóa kỳ đánh giá bắt buộc tối thiểu 20 ký tự."
    );
  }

  const now = new Date().toISOString();
  const target = input.targetStatus || "published";
  cycle.status = target;
  cycle.updatedAt = now;

  const log: CycleUnlockLog = {
    id: `unlock-${crypto.randomUUID().slice(0, 8)}`,
    cycleId: cycle.id,
    reason: cleanReason,
    unlockedBy: actor.id,
    unlockedByName: actor.fullName,
    unlockedByRole: actor.primaryRole,
    createdAt: now,
  };
  db.cycleUnlockLogs.unshift(log);
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "UNLOCK_ASSESSMENT_CYCLE",
    entityType: "assessment_cycle",
    entityId: cycle.id,
    oldData: { status: "locked" },
    newData: { status: target },
    reason: cleanReason,
  });

  return listCyclesForUser(actor).find((c) => c.id === cycle.id)!;
}

// =============================================================================
// 3. Assignments Listing, Detail & 11-Step Actions
// =============================================================================

export function listAssignmentsForCycle(
  actor: SessionUser,
  cycleId: string,
  filters?: {
    teamId?: string;
    status?: string;
    search?: string;
    onlyDiscrepancy?: boolean;
  }
): AssessmentAssignmentListItem[] {
  if (!hasPermission(actor, "assessments:read")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const cycle = db.assessmentCycles.find((c) => c.id === cycleId);
  if (!cycle) throw new Error("NOT_FOUND");

  const searchQ = filters?.search?.trim().toLowerCase() || "";

  return db.assessmentAssignments
    .filter((a) => a.cycleId === cycleId)
    .map((a) => toAssignmentListItem(db, actor, a, cycle))
    .filter((item): item is AssessmentAssignmentListItem => Boolean(item))
    .filter((item) => {
      if (filters?.teamId && filters.teamId !== "all" && item.teamId !== filters.teamId) {
        return false;
      }
      if (filters?.status && filters.status !== "all" && item.status !== filters.status) {
        return false;
      }
      if (filters?.onlyDiscrepancy && !item.isLargeDiscrepancy) {
        return false;
      }
      if (searchQ) {
        const hay = `${item.cdCode || ""} ${item.employeeCode} ${item.employeeName}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    })
    .sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode));
}

export function getAssignmentDetailForUser(
  actor: SessionUser,
  assignmentId: string
): AssessmentAssignmentDetail {
  if (!hasPermission(actor, "assessments:read")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const assignment = db.assessmentAssignments.find((a) => a.id === assignmentId);
  if (!assignment) throw new Error("NOT_FOUND");
  const cycle = db.assessmentCycles.find((c) => c.id === assignment.cycleId);
  const fw = cycle
    ? db.competencyFrameworks.find((f) => f.id === cycle.frameworkId)
    : undefined;
  const emp = db.employees.find((e) => e.id === assignment.employeeId);
  if (!cycle || !fw || !emp) throw new Error("NOT_FOUND");
  const empTeam = emp.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  const employeeTeamType: TeamType | null = empTeam?.teamType ?? null;

  const listItem = toAssignmentListItem(db, actor, assignment, cycle);
  if (!listItem) throw new Error("FORBIDDEN");

  const canSeeManager = canSeeManagerScoresForAssignment(actor, emp, cycle);
  const canSeeTotal = listItem.canViewTotalScore;

  const isSelf = Boolean(actor.employeeId && actor.employeeId === emp.id);
  const isCycleLocked = cycle.status === "locked";
  const isPublished = isScorePublishedForEmployee(cycle);

  const canEditSelf =
    !isCycleLocked &&
    !isPublished &&
    isSelf &&
    ["not_started", "self_in_progress", "revision_requested"].includes(assignment.status);

  const isGom = actor.roles.includes("gom");
  const isCdMaster = actor.roles.includes("caddy_master");
  const isSupervisorInScope =
    actor.roles.includes("caddy_supervisor") && isInUserTeamScope(actor, emp);
  const isTrainer = actor.roles.includes("caddy_trainer");
  const isOnboardingCycle = cycle.cycleType === "new_caddie_onboarding";

  // Trong kỳ Đánh giá CD Mới: Trainer trở lên đều được đánh giá phiếu chính
  const canEditManager =
    !isCycleLocked &&
    !isPublished &&
    !isSelf &&
    hasPermission(actor, "assessments:evaluate") &&
    (isGom ||
      isCdMaster ||
      isSupervisorInScope ||
      (isOnboardingCycle && isTrainer));

  const canEditTrainer =
    !isCycleLocked &&
    !isPublished &&
    !isSelf &&
    hasPermission(actor, "assessments:evaluate") &&
    (isTrainer || isCdMaster || isGom);

  const canManageMilestones =
    !isCycleLocked &&
    !isPublished &&
    !isSelf &&
    isOnboardingCycle &&
    canManageNewCaddieAssessments(actor) &&
    (actor.primaryRole !== "caddy_supervisor" || isSupervisorInScope);

  const canRequestRevision =
    !isCycleLocked &&
    !isPublished &&
    (isCdMaster || isGom) &&
    !isSelf;

  const canCalibrate =
    !isCycleLocked &&
    !isPublished &&
    canCalibrateAssessments(actor) &&
    !isSelf;

  const canAcknowledgeOrAppeal =
    cycle.status === "published" &&
    isSelf &&
    assignment.status === "published";

  const canResolveAppeal =
    !isCycleLocked &&
    (isGom || isCdMaster) &&
    db.assessmentAppeals.some(
      (ap) => ap.assignmentId === assignment.id && ap.status === "pending"
    );

  const allResps = db.assessmentResponses.filter(
    (r) => r.assignmentId === assignment.id
  );
  const selfResponses = allResps.filter((r) => r.responderType === "self");
  const managerResponses = canSeeManager
    ? allResps.filter((r) => r.responderType === "manager")
    : [];
  const trainerResponses =
    canSeeManager || isTrainer
      ? allResps.filter((r) => r.responderType === "trainer")
      : [];

  const allEv = db.assessmentEvidence.filter(
    (ev) => ev.assignmentId === assignment.id
  );
  const visibleEv = allEv.filter(
    (ev) => ev.responderType === "self" || canSeeManager || (isTrainer && ev.responderType === "trainer")
  );

  const maskedGroupScores: GroupScoreBreakdown[] = assignment.groupScoresJson.map((g) => ({
    ...g,
    selfScore: isSelf || canSeeManager ? g.selfScore : null,
    managerScore: canSeeManager ? g.managerScore : null,
    trainerScore: canSeeManager || isTrainer ? g.trainerScore : null,
  }));

  const opsSnapshot = buildLiveOpsSnapshot(actor, emp, cycle);
  const scopedFramework: CompetencyFramework = {
    ...clone(fw),
    groups: clone(getApplicableGroups(fw, employeeTeamType)),
  };

  return {
    assignment: listItem,
    cycle: clone(cycle),
    framework: scopedFramework,
    groupScores: maskedGroupScores,
    opsSnapshot,
    selfResponses: clone(selfResponses),
    managerResponses: clone(managerResponses),
    trainerResponses: clone(trainerResponses),
    evidence: clone(visibleEv),
    calibrationRecords: canCalibrateAssessments(actor) || isScorePublishedForEmployee(cycle)
      ? clone(db.calibrationRecords.filter((c) => c.assignmentId === assignment.id))
      : [],
    appeals: clone(db.assessmentAppeals.filter((ap) => ap.assignmentId === assignment.id)),
    permissions: {
      canEditSelf,
      canEditManager,
      canEditTrainer,
      canRequestRevision,
      canCalibrate,
      canAcknowledgeOrAppeal,
      canResolveAppeal,
      canManageMilestones,
      canSeeManagerScores: canSeeManager,
      canSeeTotalScore: canSeeTotal,
    },
  };
}

export function saveAssignmentEvaluationForUser(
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
): AssessmentAssignmentDetail {
  const db = loadSandboxDb();
  const assignment = db.assessmentAssignments.find((a) => a.id === assignmentId);
  if (!assignment) throw new Error("NOT_FOUND");
  const cycle = db.assessmentCycles.find((c) => c.id === assignment.cycleId);
  const fw = cycle
    ? db.competencyFrameworks.find((f) => f.id === cycle.frameworkId)
    : undefined;
  const emp = db.employees.find((e) => e.id === assignment.employeeId);
  if (!cycle || !fw || !emp) throw new Error("NOT_FOUND");
  const empTeam = emp.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  const employeeTeamType: TeamType | null = empTeam?.teamType ?? null;
  const scopeOpts: AssessmentScopeOptions = {
    employeeTeamType,
    cycleType: cycle.cycleType,
    unlockedMilestones: assignment.unlockedMilestones,
  };

  if (cycle.status === "locked") {
    throw new AssessmentValidationError("Kỳ đánh giá đã khóa, không thể chỉnh sửa điểm.");
  }
  if (isScorePublishedForEmployee(cycle)) {
    throw new AssessmentValidationError("Kỳ đánh giá đã công bố kết quả.");
  }

  const isSelf = Boolean(actor.employeeId && actor.employeeId === emp.id);
  const isGom = actor.roles.includes("gom");
  const isCdMaster = actor.roles.includes("caddy_master");
  const isSupervisorInScope =
    actor.roles.includes("caddy_supervisor") && isInUserTeamScope(actor, emp);
  const isTrainer = actor.roles.includes("caddy_trainer");
  const isOnboardingCycle = cycle.cycleType === "new_caddie_onboarding";

  if (input.responderType === "self") {
    if (!isSelf) {
      throw new Error("FORBIDDEN");
    }
    if (
      !["not_started", "self_in_progress", "revision_requested"].includes(
        assignment.status
      )
    ) {
      throw new AssessmentValidationError(
        "Bạn đã nộp phần tự đánh giá cho kỳ này."
      );
    }
  } else if (input.responderType === "manager") {
    if (!hasPermission(actor, "assessments:evaluate")) {
      throw new Error("FORBIDDEN");
    }
    if (isSelf) {
      throw new Error("FORBIDDEN_SELF_EVAL");
    }
    if (!isGom && !isCdMaster && !isSupervisorInScope && !(isOnboardingCycle && isTrainer)) {
      throw new Error("FORBIDDEN");
    }
  } else if (input.responderType === "trainer") {
    if (!hasPermission(actor, "assessments:evaluate")) {
      throw new Error("FORBIDDEN");
    }
    if (isSelf) {
      throw new Error("FORBIDDEN_SELF_EVAL");
    }
    if (!isTrainer && !isCdMaster && !isGom) {
      throw new Error("FORBIDDEN");
    }
  }

  const now = new Date().toISOString();

  // Allowed criteria set (chỉ gồm nhóm áp dụng + tiêu chí đã mở khóa)
  const applicableGroups = getApplicableGroups(fw, employeeTeamType);
  const applicableUnlockedCriteria = applicableGroups
    .flatMap((g) => g.criteria)
    .filter((c) => isCriterionUnlocked(c, cycle.cycleType, assignment.unlockedMilestones));

  const trainerCriteriaIds = new Set(
    applicableUnlockedCriteria
      .filter((c) => isOnboardingCycle || c.evaluatedByTrainer)
      .map((c) => c.id)
  );
  const allCriteriaIds = new Set(applicableUnlockedCriteria.map((c) => c.id));

  // Build candidate responses & evidence for validation before mutating persisted state
  const filteredInputResponses = input.responses.filter((r) => {
    if (!allCriteriaIds.has(r.criteriaId)) return false;
    if (input.responderType === "trainer") {
      return trainerCriteriaIds.has(r.criteriaId);
    }
    return true;
  });

  const existingEvidenceForResponder = db.assessmentEvidence.filter(
    (ev) =>
      ev.assignmentId === assignment.id &&
      ev.responderType === input.responderType
  );
  const newEvidenceItems: AssessmentEvidence[] = (input.evidence || [])
    .filter((ev) => ev.title.trim().length >= 3 && allCriteriaIds.has(ev.criteriaId))
    .map((ev) => ({
      id: `ev-${crypto.randomUUID().slice(0, 8)}`,
      assignmentId: assignment.id,
      criteriaId: ev.criteriaId,
      responderType: input.responderType,
      evidenceType: ev.evidenceType,
      title: ev.title.trim(),
      description: ev.description?.trim() || null,
      referenceUrl: ev.referenceUrl?.trim() || null,
      recordedBy: actor.id,
      recordedByName: actor.fullName,
      createdAt: now,
    }));

  const combinedEvidenceForValidation = [
    ...existingEvidenceForResponder,
    ...newEvidenceItems,
  ];

  if (input.submit) {
    const validation = validateEvaluationSubmission(
      fw,
      filteredInputResponses,
      combinedEvidenceForValidation,
      input.responderType === "trainer"
        ? { ...scopeOpts, criteriaIdFilter: trainerCriteriaIds }
        : scopeOpts
    );
    if (!validation.valid) {
      throw new AssessmentValidationError(
        validation.errors[0]?.message ||
          "Phiếu đánh giá chưa đáp ứng đủ điều kiện bắt buộc.",
        validation.errors
      );
    }
  }

  // Persist responses
  for (const r of filteredInputResponses) {
    const existingIdx = db.assessmentResponses.findIndex(
      (item) =>
        item.assignmentId === assignment.id &&
        item.criteriaId === r.criteriaId &&
        item.responderType === input.responderType
    );
    const sanitizedScore = r.isNa ? null : r.score;
    if (existingIdx >= 0) {
      db.assessmentResponses[existingIdx] = {
        ...db.assessmentResponses[existingIdx],
        responderUserId: actor.id,
        score: sanitizedScore,
        isNa: r.isNa,
        comment: r.comment.trim(),
        updatedAt: now,
      };
    } else {
      db.assessmentResponses.push({
        id: `resp-${crypto.randomUUID().slice(0, 8)}`,
        assignmentId: assignment.id,
        criteriaId: r.criteriaId,
        responderType: input.responderType,
        responderUserId: actor.id,
        score: sanitizedScore,
        isNa: r.isNa,
        comment: r.comment.trim(),
        updatedAt: now,
      });
    }
  }

  // Persist newly attached evidence
  if (newEvidenceItems.length > 0) {
    db.assessmentEvidence.push(...newEvidenceItems);
  }

  // Recompute scores
  const assignmentResps = db.assessmentResponses.filter(
    (r) => r.assignmentId === assignment.id
  );
  const { groupScores, selfTotal, managerTotal } = computeGroupBreakdowns(
    fw,
    assignmentResps,
    scopeOpts
  );

  assignment.groupScoresJson = groupScores;
  assignment.selfTotalScore = selfTotal;
  assignment.managerTotalScore = managerTotal;
  assignment.opsSnapshotJson = buildLiveOpsSnapshot(actor, emp, cycle);
  assignment.updatedAt = now;

  if (input.responderType === "self") {
    if (input.submit) {
      assignment.status = "self_submitted";
      assignment.selfSubmittedAt = now;
      assignment.revisionNote = null;
    } else if (assignment.status === "not_started") {
      assignment.status = "self_in_progress";
    }
  } else if (input.responderType === "manager") {
    if (input.submit) {
      assignment.status = "manager_submitted";
      assignment.managerSubmittedAt = now;
      assignment.revisionNote = null;
    } else if (
      ["not_started", "self_in_progress", "self_submitted", "revision_requested"].includes(
        assignment.status
      )
    ) {
      assignment.status = "manager_in_progress";
    }
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: input.submit ? "SUBMIT_ASSESSMENT" : "SAVE_ASSESSMENT_DRAFT",
    entityType: "assessment_assignment",
    entityId: assignment.id,
    newData: {
      responderType: input.responderType,
      status: assignment.status,
      selfTotalScore: assignment.selfTotalScore,
      managerTotalScore: assignment.managerTotalScore,
    },
  });

  return getAssignmentDetailForUser(actor, assignment.id);
}

export function updateAssignmentMilestonesForUser(
  actor: SessionUser,
  assignmentId: string,
  input: {
    unlockedMilestones: TrainingMilestoneCode[];
    note?: string | null;
  }
): AssessmentAssignmentDetail {
  if (!canManageNewCaddieAssessments(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const assignment = db.assessmentAssignments.find((a) => a.id === assignmentId);
  if (!assignment) throw new Error("NOT_FOUND");
  const cycle = db.assessmentCycles.find((c) => c.id === assignment.cycleId);
  const fw = cycle
    ? db.competencyFrameworks.find((f) => f.id === cycle.frameworkId)
    : undefined;
  const emp = db.employees.find((e) => e.id === assignment.employeeId);
  if (!cycle || !fw || !emp) throw new Error("NOT_FOUND");

  if (cycle.cycleType !== "new_caddie_onboarding") {
    throw new AssessmentValidationError(
      "Tính năng mở khóa tiêu chí theo đào tạo chỉ áp dụng cho kỳ Đánh giá CD Mới."
    );
  }
  if (cycle.status === "locked" || isScorePublishedForEmployee(cycle)) {
    throw new AssessmentValidationError("Kỳ đánh giá đã công bố hoặc khóa.");
  }
  if (actor.employeeId && actor.employeeId === emp.id) {
    throw new Error("FORBIDDEN_SELF_EVAL");
  }
  if (
    actor.primaryRole === "caddy_supervisor" &&
    actor.roles.length === 1 &&
    !isInUserTeamScope(actor, emp)
  ) {
    throw new Error("FORBIDDEN");
  }

  const prevSet = new Set(assignment.unlockedMilestones || ["M1_ORIENTATION"]);
  const nextUnique: TrainingMilestoneCode[] = Array.from(
    new Set<TrainingMilestoneCode>(["M1_ORIENTATION", ...input.unlockedMilestones])
  );

  const now = new Date().toISOString();
  if (!Array.isArray(assignment.milestoneHistory)) {
    assignment.milestoneHistory = [];
  }
  for (const m of nextUnique) {
    if (!prevSet.has(m)) {
      assignment.milestoneHistory.push({
        milestone: m,
        unlockedAt: now,
        unlockedBy: actor.id,
        unlockedByName: actor.fullName,
        note: input.note?.trim() || "Hoàn thành đào tạo & mở khóa chặng đánh giá.",
      });
    }
  }
  assignment.unlockedMilestones = nextUnique;

  const empTeam = emp.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  const assignmentResps = db.assessmentResponses.filter(
    (r) => r.assignmentId === assignment.id
  );
  const { groupScores, selfTotal, managerTotal } = computeGroupBreakdowns(
    fw,
    assignmentResps,
    {
      employeeTeamType: empTeam?.teamType ?? null,
      cycleType: cycle.cycleType,
      unlockedMilestones: nextUnique,
    }
  );
  assignment.groupScoresJson = groupScores;
  assignment.selfTotalScore = selfTotal;
  assignment.managerTotalScore = managerTotal;
  assignment.updatedAt = now;
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "UPDATE_TRAINING_MILESTONES",
    entityType: "assessment_assignment",
    entityId: assignment.id,
    oldData: { unlockedMilestones: Array.from(prevSet) },
    newData: { unlockedMilestones: nextUnique },
    reason: input.note?.trim() || null,
  });

  return getAssignmentDetailForUser(actor, assignment.id);
}

export function requestAssignmentRevisionForUser(
  actor: SessionUser,
  assignmentId: string,
  note: string
): AssessmentAssignmentDetail {
  if (!actor.roles.includes("gom") && !actor.roles.includes("caddy_master")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const assignment = db.assessmentAssignments.find((a) => a.id === assignmentId);
  if (!assignment) throw new Error("NOT_FOUND");
  const cycle = db.assessmentCycles.find((c) => c.id === assignment.cycleId);
  if (!cycle) throw new Error("NOT_FOUND");
  if (cycle.status === "locked" || cycle.status === "published") {
    throw new AssessmentValidationError("Không thể yêu cầu bổ sung khi kỳ đã công bố/khóa.");
  }
  const cleanNote = note.trim();
  if (cleanNote.length < 10) {
    throw new AssessmentValidationError("Vui lòng nhập lý do yêu cầu bổ sung (tối thiểu 10 ký tự).");
  }

  assignment.status = "revision_requested";
  assignment.revisionNote = cleanNote;
  assignment.updatedAt = new Date().toISOString();
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "REQUEST_ASSESSMENT_REVISION",
    entityType: "assessment_assignment",
    entityId: assignment.id,
    reason: cleanNote,
  });

  return getAssignmentDetailForUser(actor, assignment.id);
}

export function calibrateAssignmentForUser(
  actor: SessionUser,
  assignmentId: string,
  input: { calibratedScore: number; rationale: string }
): AssessmentAssignmentDetail {
  if (!canCalibrateAssessments(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const assignment = db.assessmentAssignments.find((a) => a.id === assignmentId);
  if (!assignment) throw new Error("NOT_FOUND");
  const cycle = db.assessmentCycles.find((c) => c.id === assignment.cycleId);
  if (!cycle) throw new Error("NOT_FOUND");
  if (cycle.status === "locked") {
    throw new AssessmentValidationError("Kỳ đánh giá đã khóa, không thể hiệu chỉnh.");
  }
  if (actor.employeeId && actor.employeeId === assignment.employeeId) {
    throw new Error("FORBIDDEN_SELF_EVAL");
  }

  const score = round2(input.calibratedScore);
  if (Number.isNaN(score) || score < 1 || score > 5) {
    throw new AssessmentValidationError("Điểm hiệu chỉnh phải nằm trong khoảng 1.00 – 5.00.");
  }
  const rationale = input.rationale.trim();
  if (rationale.length < 15) {
    throw new AssessmentValidationError(
      "Lý do hiệu chỉnh (Calibration) bắt buộc tối thiểu 15 ký tự."
    );
  }

  const prevScore = assignment.calibratedTotalScore ?? assignment.managerTotalScore;
  const now = new Date().toISOString();

  db.calibrationRecords.unshift({
    id: `cal-${crypto.randomUUID().slice(0, 8)}`,
    assignmentId: assignment.id,
    previousScore: prevScore,
    calibratedScore: score,
    rationale,
    calibratedBy: actor.id,
    calibratedByName: actor.fullName,
    createdAt: now,
  });

  assignment.calibratedTotalScore = score;
  if (!["published", "acknowledged", "appealed"].includes(assignment.status)) {
    assignment.status = "calibrated";
  }
  assignment.updatedAt = now;
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "CALIBRATE_ASSESSMENT",
    entityType: "assessment_assignment",
    entityId: assignment.id,
    oldData: { score: prevScore },
    newData: { calibratedTotalScore: score },
    reason: rationale,
  });

  return getAssignmentDetailForUser(actor, assignment.id);
}

export function getCalibrationOverviewForUser(
  actor: SessionUser,
  cycleId: string
): CalibrationOverview {
  if (!canCalibrateAssessments(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const cycle = db.assessmentCycles.find((c) => c.id === cycleId);
  if (!cycle) throw new Error("NOT_FOUND");

  const items = listAssignmentsForCycle(actor, cycleId);

  const teamOrder = ["team-t1", "team-t2", "team-t3", "team-t4", "team-assistant", "team-trainer", "team-mgmt"];
  const teamsSummary: CalibrationTeamSummary[] = [];

  for (const tid of teamOrder) {
    const team = db.teams.find((t) => t.id === tid);
    if (!team) continue;
    const teamItems = items.filter((i) => i.teamId === tid);
    if (teamItems.length === 0) continue;

    const selfScores = teamItems
      .map((i) => i.selfTotalScore)
      .filter((s): s is number => s !== null);
    const mgrScores = teamItems
      .map((i) => i.managerTotalScore)
      .filter((s): s is number => s !== null);
    const effectiveScores = teamItems
      .map((i) => i.calibratedTotalScore ?? i.managerTotalScore)
      .filter((s): s is number => s !== null);

    teamsSummary.push({
      teamId: team.id,
      teamCode: team.code,
      teamName: team.name,
      totalCount: teamItems.length,
      scoredCount: effectiveScores.length,
      calibratedCount: teamItems.filter((i) => i.calibratedTotalScore !== null).length,
      avgSelfScore:
        selfScores.length > 0
          ? round2(selfScores.reduce((a, b) => a + b, 0) / selfScores.length)
          : null,
      avgManagerScore:
        mgrScores.length > 0
          ? round2(mgrScores.reduce((a, b) => a + b, 0) / mgrScores.length)
          : null,
      avgEffectiveScore:
        effectiveScores.length > 0
          ? round2(effectiveScores.reduce((a, b) => a + b, 0) / effectiveScores.length)
          : null,
      minScore:
        effectiveScores.length > 0 ? Math.min(...effectiveScores) : null,
      maxScore:
        effectiveScores.length > 0 ? Math.max(...effectiveScores) : null,
      largeDiscrepancyCount: teamItems.filter((i) => i.isLargeDiscrepancy).length,
    });
  }

  const bandBuckets = [
    { bandKey: "outstanding", label: "Xuất sắc (4.50–5.00)", count: 0 },
    { bandKey: "good", label: "Tốt (3.75–4.49)", count: 0 },
    { bandKey: "meets", label: "Đạt yêu cầu (3.00–3.74)", count: 0 },
    { bandKey: "needs_improvement", label: "Cần cải thiện (2.00–2.99)", count: 0 },
    { bandKey: "unsatisfactory", label: "Chưa đạt (< 2.00)", count: 0 },
  ];

  const allScored = items
    .map((i) => i.calibratedTotalScore ?? i.managerTotalScore)
    .filter((s): s is number => s !== null);

  for (const s of allScored) {
    const band = getPerformanceBand(s);
    const bucket = bandBuckets.find((b) => b.bandKey === band.key);
    if (bucket) bucket.count += 1;
  }

  const bandDistribution = bandBuckets.map((b) => ({
    ...b,
    percent: allScored.length > 0 ? round2((b.count / allScored.length) * 100) : 0,
  }));

  const flaggedAssignments = items
    .filter((i) => i.isLargeDiscrepancy || i.opsQuick.penaltyCount >= 2)
    .sort((a, b) => b.discrepancyGap - a.discrepancyGap);

  return {
    cycleId,
    teams: teamsSummary,
    bandDistribution,
    flaggedAssignments,
  };
}

export function acknowledgeOrAppealAssignmentForUser(
  actor: SessionUser,
  assignmentId: string,
  input: { action: "acknowledge" | "appeal"; reason?: string }
): AssessmentAssignmentDetail {
  const db = loadSandboxDb();
  const assignment = db.assessmentAssignments.find((a) => a.id === assignmentId);
  if (!assignment) throw new Error("NOT_FOUND");
  if (!actor.employeeId || actor.employeeId !== assignment.employeeId) {
    throw new Error("FORBIDDEN");
  }
  const cycle = db.assessmentCycles.find((c) => c.id === assignment.cycleId);
  if (!cycle || cycle.status !== "published") {
    throw new AssessmentValidationError(
      "Chỉ có thể xác nhận hoặc gửi đề nghị xem xét lại khi kỳ đang ở trạng thái Đã công bố."
    );
  }

  const now = new Date().toISOString();
  if (input.action === "acknowledge") {
    assignment.status = "acknowledged";
    assignment.acknowledgedAt = now;
    assignment.updatedAt = now;
    saveSandboxDb(db);

    appendAuditLog({
      actor,
      action: "ACKNOWLEDGE_ASSESSMENT",
      entityType: "assessment_assignment",
      entityId: assignment.id,
    });
  } else {
    const cleanReason = input.reason?.trim() || "";
    if (cleanReason.length < 15) {
      throw new AssessmentValidationError(
        "Lý do đề nghị xem xét lại bắt buộc tối thiểu 15 ký tự."
      );
    }
    assignment.status = "appealed";
    assignment.updatedAt = now;
    db.assessmentAppeals.unshift({
      id: `apl-${crypto.randomUUID().slice(0, 8)}`,
      assignmentId: assignment.id,
      employeeId: assignment.employeeId,
      reason: cleanReason,
      status: "pending",
      resolutionNote: null,
      resolvedBy: null,
      resolvedByName: null,
      resolvedAt: null,
      createdAt: now,
    });
    saveSandboxDb(db);

    appendAuditLog({
      actor,
      action: "APPEAL_ASSESSMENT",
      entityType: "assessment_assignment",
      entityId: assignment.id,
      reason: cleanReason,
    });
  }

  return getAssignmentDetailForUser(actor, assignment.id);
}

export function resolveAppealForUser(
  actor: SessionUser,
  appealId: string,
  input: {
    decision: "accepted" | "rejected";
    resolutionNote: string;
    adjustedFinalScore?: number;
  }
): AssessmentAssignmentDetail {
  if (!actor.roles.includes("gom") && !actor.roles.includes("caddy_master")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const appeal = db.assessmentAppeals.find((ap) => ap.id === appealId);
  if (!appeal) throw new Error("NOT_FOUND");
  const assignment = db.assessmentAssignments.find(
    (a) => a.id === appeal.assignmentId
  );
  if (!assignment) throw new Error("NOT_FOUND");
  const cycle = db.assessmentCycles.find((c) => c.id === assignment.cycleId);
  if (!cycle || cycle.status === "locked") {
    throw new AssessmentValidationError("Kỳ đã khóa, không thể xử lý khiếu nại.");
  }

  const cleanNote = input.resolutionNote.trim();
  if (cleanNote.length < 10) {
    throw new AssessmentValidationError("Ghi chú phản hồi khiếu nại tối thiểu 10 ký tự.");
  }

  const now = new Date().toISOString();
  appeal.status = input.decision;
  appeal.resolutionNote = cleanNote;
  appeal.resolvedBy = actor.id;
  appeal.resolvedByName = actor.fullName;
  appeal.resolvedAt = now;

  if (
    input.decision === "accepted" &&
    typeof input.adjustedFinalScore === "number" &&
    input.adjustedFinalScore >= 1 &&
    input.adjustedFinalScore <= 5
  ) {
    const score = round2(input.adjustedFinalScore);
    assignment.calibratedTotalScore = score;
    assignment.finalTotalScore = score;
    const emp = db.employees.find((e) => e.id === assignment.employeeId);
    if (emp) {
      emp.publicSkillRating = score;
      emp.publicSkillStars = scoreToPublicStars(score);
      emp.updatedAt = now;
    }
  }
  assignment.status = "published";
  assignment.updatedAt = now;
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "RESOLVE_ASSESSMENT_APPEAL",
    entityType: "assessment_appeal",
    entityId: appeal.id,
    newData: {
      decision: input.decision,
      adjustedFinalScore: input.adjustedFinalScore ?? null,
    },
    reason: cleanNote,
  });

  return getAssignmentDetailForUser(actor, assignment.id);
}

// =============================================================================
// 4. Dashboard & Self-Portal Helpers
// =============================================================================

export function listMyAssessmentsForUser(actor: SessionUser): Array<{
  cycle: AssessmentCycle;
  assignment: AssessmentAssignmentListItem;
}> {
  if (!actor.employeeId) return [];
  const db = loadSandboxDb();
  const out: Array<{
    cycle: AssessmentCycle;
    assignment: AssessmentAssignmentListItem;
  }> = [];

  for (const cycle of db.assessmentCycles) {
    const asg = db.assessmentAssignments.find(
      (a) => a.cycleId === cycle.id && a.employeeId === actor.employeeId
    );
    if (!asg) continue;
    const item = toAssignmentListItem(db, actor, asg, cycle);
    if (item) {
      out.push({ cycle: clone(cycle), assignment: item });
    }
  }
  return out.sort((a, b) => b.cycle.startDate.localeCompare(a.cycle.startDate));
}

export function getActiveCycleDashboardSnippet(actor: SessionUser): {
  cycle: AssessmentCycleView | null;
} {
  if (!hasPermission(actor, "assessments:read")) {
    return { cycle: null };
  }
  const cycles = listCyclesForUser(actor);
  return {
    cycle: cycles[0] ?? null,
  };
}
