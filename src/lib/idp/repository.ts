import crypto from "node:crypto";
import type {
  CoursesAndEnrollmentsResult,
  IdpHubResult,
  IdpMentorOption,
  TrainingSessionsResult,
} from "./interface";
import {
  calculateAssessmentScores,
  formatCompetencyGroupLabel,
} from "@/lib/assessments/scoring";
import {
  appendAuditLog,
  ensureDefaultOnboardingItemsInDb,
  loadSandboxDb,
  saveSandboxDb,
} from "@/lib/data/repository";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import {
  canApproveIdp,
  canManageAssessmentCycles,
  canManageCourses,
  canManageIdpForEmployee,
  canManageOnboardingForEmployee,
  canManageTrainingSessions,
  canViewEmployee,
} from "@/lib/rbac/permissions";
import {
  compareIsoAsc,
  compareIsoDesc,
  getCdNameSearchRank,
  getTodayIsoLocal,
  sortCdCodeAsc,
} from "@/lib/utils";
import type {
  AssessmentCycle,
  CaddieTrainingHandoverSummary,
  CourseEnrollment,
  CourseEnrollmentStatus,
  CourseEnrollmentView,
  Employee,
  IdpGoal,
  IdpGoalStatus,
  IdpGoalView,
  OnboardingEmployeeSummary,
  OnboardingItemStatus,
  SessionUser,
  TrainingCourse,
  TrainingCourseContentItem,
  TrainingCourseDeliveryMethod,
  TrainingCriterionScoreItem,
  TrainingEvidenceItem,
  TrainingFollowUpStatus,
  TrainingMilestoneCode,
  TrainingSession,
  TrainingSessionReport,
  TrainingSessionReportView,
  TrainingSessionStatus,
  TrainingSessionView,
} from "@/types/domain";

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function diffDaysIso(fromDate: string, toDate: string): number {
  const a = new Date(`${fromDate}T00:00:00.000Z`).getTime();
  const b = new Date(`${toDate}T00:00:00.000Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

const LEGACY_IDP_POSITION_CODES: Record<string, string> = {
  "pos-trainer": "CADDIE_TRAINER",
  "pos-leader": "TEAM_LEADER",
  "pos-supervisor": "TEAM_LEADER",
  "pos-master": "CADDIE_MASTER",
};

function resolveIdpPositionCode(
  posMap: Map<string, { code: string }>,
  positionId: string
): string {
  const fromDb = posMap.get(positionId)?.code?.trim().toUpperCase();
  if (fromDb) return fromDb;
  return LEGACY_IDP_POSITION_CODES[positionId] ?? "";
}

function isMentorManagementOrTrainerCode(code: string): boolean {
  return (
    code === "CADDIE_TRAINER" ||
    code === "TEAM_LEADER" ||
    code === "CADDIE_SUPERVISOR" ||
    code === "CADDIE_MASTER"
  );
}

function suggestMentorForEmployee(
  db: SandboxDatabase,
  emp: Employee
): string | null {
  const teamLead = emp.teamId
    ? db.teams.find((t) => t.id === emp.teamId)?.leadEmployeeId ?? null
    : null;
  if (teamLead && teamLead !== emp.id) {
    const leadEmp = db.employees.find((e) => e.id === teamLead);
    if (!leadEmp || leadEmp.employmentStatus !== "resigned") {
      return teamLead;
    }
  }

  const gradeACaddie = db.employees.find(
    (candidate) =>
      candidate.id !== emp.id &&
      candidate.employmentStatus === "active" &&
      candidate.teamId === emp.teamId &&
      candidate.caddieGrade === "A"
  );
  if (gradeACaddie) return gradeACaddie.id;

  const posMap = new Map(db.positions.map((p) => [p.id, p]));
  const trainer = db.employees.find(
    (candidate) =>
      candidate.id !== emp.id &&
      candidate.employmentStatus === "active" &&
      resolveIdpPositionCode(posMap, candidate.positionId) === "CADDIE_TRAINER"
  );
  return trainer?.id ?? null;
}

function listMentorOptions(db: SandboxDatabase): IdpMentorOption[] {
  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const posMap = new Map(db.positions.map((p) => [p.id, p]));

  return db.employees
    .filter((e) => {
      if (e.employmentStatus !== "active") return false;
      const posCode = resolveIdpPositionCode(posMap, e.positionId);
      return e.caddieGrade === "A" || isMentorManagementOrTrainerCode(posCode);
    })
    .sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode))
    .map((e) => {
      const team = e.teamId ? teamMap.get(e.teamId) : null;
      const pos = posMap.get(e.positionId);
      const posCode = resolveIdpPositionCode(posMap, e.positionId);
      const isMgmtOrTrainer = isMentorManagementOrTrainerCode(posCode);
      return {
        id: e.id,
        cdCode: e.cdCode,
        fullName: e.fullName,
        roleLabel: isMgmtOrTrainer
          ? pos?.name ?? "Quản lý / Trainer"
          : e.caddieGrade === "A"
            ? "CD Hạng A"
            : pos?.name ?? "Quản lý / Trainer",
        teamId: e.teamId,
        teamCode: team?.code ?? null,
      };
    });
}

function toIdpGoalView(
  db: SandboxDatabase,
  actor: SessionUser,
  goal: IdpGoal,
  today: string
): IdpGoalView {
  const plan = db.idpPlans.find((p) => p.id === goal.planId);
  const emp = db.employees.find((e) => e.id === goal.employeeId);
  const mentor = goal.mentorEmployeeId
    ? db.employees.find((m) => m.id === goal.mentorEmployeeId)
    : null;
  const team = emp?.teamId
    ? db.teams.find((t) => t.id === emp.teamId)
    : null;
  const logs = db.idpProgressLogs
    .filter((l) => l.goalId === goal.id)
    .sort((a, b) => compareIsoDesc(a.createdAt, b.createdAt));

  const isOverdue =
    goal.status !== "completed" &&
    goal.status !== "cancelled" &&
    goal.dueDate < today;
  const daysOverdue = isOverdue ? diffDaysIso(goal.dueDate, today) : 0;

  const isSelf = Boolean(actor.employeeId && actor.employeeId === goal.employeeId);
  const isMentor = Boolean(
    actor.employeeId && actor.employeeId === goal.mentorEmployeeId
  );
  const canManage = emp ? canManageIdpForEmployee(actor, emp) : false;

  return {
    ...clone(goal),
    planTitle: plan?.title ?? "Kế hoạch IDP",
    planStatus: plan?.status ?? "active",
    employeeCdCode: emp?.cdCode ?? null,
    employeeCode: emp?.employeeCode ?? "",
    employeeName: emp?.fullName ?? "Nhân sự",
    teamId: emp?.teamId ?? null,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    mentorCdCode: mentor?.cdCode ?? null,
    mentorName: mentor?.fullName ?? null,
    isOverdue,
    daysOverdue,
    logs: clone(logs),
    canEdit: canManage || isSelf || isMentor,
    canApprove: canApproveIdp(actor),
    canMentorCheckin: isMentor || canManage,
  };
}

function syncParentPlanStatus(db: SandboxDatabase, planId: string, now: string) {
  const plan = db.idpPlans.find((p) => p.id === planId);
  if (!plan) return;
  const goals = db.idpGoals.filter((g) => g.planId === planId);
  if (goals.length === 0) return;

  const hasCompleted = goals.some((g) => g.status === "completed");
  const allDone = goals.every(
    (g) => g.status === "completed" || g.status === "cancelled"
  );
  if (allDone && hasCompleted) {
    plan.status = "completed";
    plan.updatedAt = now;
  } else if (
    goals.some((g) => g.status === "in_progress") &&
    plan.status === "draft"
  ) {
    plan.status = "active";
    plan.updatedAt = now;
  }
}

export function autoGenerateDraftIdpsFromPublishedCycleInDb(
  db: SandboxDatabase,
  actor: SessionUser,
  cycle: AssessmentCycle,
  options?: { gapThreshold?: number }
): { plansCreated: number; goalsCreated: number } {
  const threshold = options?.gapThreshold ?? 2.5;
  const fw = db.competencyFrameworks.find((f) => f.id === cycle.frameworkId);
  if (!fw) {
    return { plansCreated: 0, goalsCreated: 0 };
  }

  const groupById = new Map(fw.groups.map((g) => [g.id, g]));
  const criteriaById = new Map(
    fw.groups.flatMap((g) => g.criteria.map((c) => [c.id, c]))
  );

  const now = new Date().toISOString();
  const baseDate = new Date();
  const defaultDueDate = new Date(baseDate.getTime() + 45 * 86400000)
    .toISOString()
    .slice(0, 10);

  let plansCreated = 0;
  let goalsCreated = 0;

  const assignments = db.assessmentAssignments.filter(
    (a) => a.cycleId === cycle.id
  );

  for (const asg of assignments) {
    const emp = db.employees.find((e) => e.id === asg.employeeId);
    if (!emp || emp.employmentStatus === "resigned") continue;

    const responsesForAsg = db.assessmentResponses.filter(
      (r) => r.assignmentId === asg.id && !r.isNa && r.score !== null
    );
    const bestScoreByCrit = new Map<string, number>();
    for (const r of responsesForAsg) {
      if (r.responderType === "manager") {
        bestScoreByCrit.set(r.criteriaId, r.score as number);
      } else if (
        r.responderType === "trainer" &&
        !bestScoreByCrit.has(r.criteriaId)
      ) {
        bestScoreByCrit.set(r.criteriaId, r.score as number);
      }
    }

    const gapCriteria: Array<{
      criteriaId: string;
      criteriaCode: string;
      criteriaName: string;
      groupCode: string;
      score: number;
    }> = [];

    for (const [critId, score] of bestScoreByCrit.entries()) {
      if (score <= threshold) {
        const crit = criteriaById.get(critId);
        if (!crit) continue;
        const grp = groupById.get(crit.groupId);
        gapCriteria.push({
          criteriaId: crit.id,
          criteriaCode: crit.code,
          criteriaName: crit.name,
          groupCode: grp?.code ?? "A",
          score,
        });
      }
    }

    if (gapCriteria.length === 0) continue;

    let plan = db.idpPlans.find(
      (p) => p.employeeId === emp.id && p.sourceCycleId === cycle.id
    );
    if (!plan) {
      plan = {
        id: crypto.randomUUID(),
        employeeId: emp.id,
        sourceCycleId: cycle.id,
        title: `IDP tự động từ ${cycle.name}`,
        status: "draft",
        thresholdScore: threshold,
        createdBy: actor.id,
        approvedBy: null,
        approvedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      db.idpPlans.unshift(plan);
      plansCreated += 1;
    }

    const suggestedMentorId = suggestMentorForEmployee(db, emp);

    for (const gap of gapCriteria) {
      const alreadyExists = db.idpGoals.some(
        (g) => g.planId === plan!.id && g.criteriaId === gap.criteriaId
      );
      if (alreadyExists) continue;

      db.idpGoals.unshift({
        id: crypto.randomUUID(),
        planId: plan.id,
        employeeId: emp.id,
        criteriaId: gap.criteriaId,
        criteriaCode: gap.criteriaCode,
        criteriaName: gap.criteriaName,
        groupCode: gap.groupCode,
        currentScore: gap.score,
        targetScore: Math.max(3.5, Math.min(5, gap.score + 1)),
        title: `Cải thiện tiêu chí [${gap.criteriaCode}] ${gap.criteriaName}`,
        actionPlan: `Ôn tập chuẩn hành vi ${formatCompetencyGroupLabel(gap.groupCode)}, thực hành kèm cặp cùng Mentor và hoàn thành khóa đào tạo tương ứng trước hạn.`,
        mentorEmployeeId: suggestedMentorId,
        dueDate: defaultDueDate,
        status: "draft",
        progressPercent: 0,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      goalsCreated += 1;
    }
  }

  return { plansCreated, goalsCreated };
}

export function generateGapBasedIdpsForCycle(
  actor: SessionUser,
  cycleId: string,
  options?: { gapThreshold?: number }
): { plansCreated: number; goalsCreated: number } {
  if (!canApproveIdp(actor) && !canManageAssessmentCycles(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const cycle = db.assessmentCycles.find((c) => c.id === cycleId);
  if (!cycle) {
    throw new Error("Không tìm thấy kỳ đánh giá.");
  }
  const summary = autoGenerateDraftIdpsFromPublishedCycleInDb(
    db,
    actor,
    cycle,
    options
  );
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "GENERATE_GAP_IDP",
    entityType: "assessment_cycle",
    entityId: cycle.id,
    newData: {
      cycleCode: cycle.code,
      gapThreshold: options?.gapThreshold ?? 2.5,
      ...summary,
    },
    reason: `Sinh bản nháp IDP theo khoảng cách năng lực từ kỳ ${cycle.name}`,
  });

  return summary;
}

export function listIdpHubForUser(
  actor: SessionUser,
  filters?: {
    teamId?: string;
    status?: string;
    onlyOverdue?: boolean;
    employeeId?: string;
    search?: string;
  }
): IdpHubResult {
  const db = loadSandboxDb();
  const today = getTodayIsoLocal();
  const rawSearch = filters?.search?.trim() || "";

  const visibleGoalsWithRank = db.idpGoals
    .map((g) => {
      const emp = db.employees.find((e) => e.id === g.employeeId);
      if (!emp) return null;
      const isMentor = Boolean(
        actor.employeeId && actor.employeeId === g.mentorEmployeeId
      );
      if (!canViewEmployee(actor, emp) && !isMentor) {
        return null;
      }
      if (filters?.employeeId && g.employeeId !== filters.employeeId) {
        return null;
      }
      if (filters?.teamId && filters.teamId !== "all" && emp.teamId !== filters.teamId) {
        return null;
      }
      if (filters?.status && filters.status !== "all" && g.status !== filters.status) {
        return null;
      }
      const rank = rawSearch
        ? getCdNameSearchRank(
            {
              cdCode: emp.cdCode,
              fullNameNormalized: emp.fullNameNormalized,
              extraText: `${g.title} ${g.criteriaCode ?? ""} ${g.criteriaName ?? ""}`,
            },
            rawSearch
          )
        : 0;
      if (rank === null) return null;
      return { view: toIdpGoalView(db, actor, g, today), rank };
    })
    .filter((x): x is { view: IdpGoalView; rank: number } => x !== null);

  const filteredWithRank = filters?.onlyOverdue
    ? visibleGoalsWithRank.filter(({ view }) => view.isOverdue)
    : visibleGoalsWithRank;

  filteredWithRank.sort((a, b) => {
    if (rawSearch && a.rank !== b.rank) return a.rank - b.rank;
    if (a.view.isOverdue !== b.view.isOverdue) return a.view.isOverdue ? -1 : 1;
    return compareIsoAsc(a.view.dueDate, b.view.dueDate);
  });

  const filteredGoals = filteredWithRank.map(({ view }) => view);
  const visibleGoals = visibleGoalsWithRank.map(({ view }) => view);

  const visiblePlanIds = new Set(visibleGoals.map((g) => g.planId));
  const plans = db.idpPlans.filter((p) => {
    if (visiblePlanIds.has(p.id)) return true;
    const emp = db.employees.find((e) => e.id === p.employeeId);
    return emp ? canViewEmployee(actor, emp) : false;
  });

  return {
    goals: filteredGoals,
    plans: clone(plans),
    mentors: listMentorOptions(db),
    summary: {
      totalGoals: visibleGoals.length,
      draftCount: visibleGoals.filter((g) => g.status === "draft").length,
      inProgressCount: visibleGoals.filter((g) => g.status === "in_progress")
        .length,
      completedCount: visibleGoals.filter((g) => g.status === "completed")
        .length,
      overdueCount: visibleGoals.filter((g) => g.isOverdue).length,
    },
  };
}

export function createManualIdpGoalForUser(
  actor: SessionUser,
  input: {
    employeeId: string;
    title: string;
    actionPlan: string;
    groupCode?: string | null;
    criteriaId?: string | null;
    mentorEmployeeId?: string | null;
    dueDate: string;
    targetScore?: number;
  }
): IdpGoalView {
  const db = loadSandboxDb();
  const emp = db.employees.find((e) => e.id === input.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ CD.");
  if (!canManageIdpForEmployee(actor, emp)) {
    throw new Error("Bạn không có quyền tạo mục tiêu IDP cho nhân sự này.");
  }
  if (input.mentorEmployeeId && input.mentorEmployeeId === emp.id) {
    throw new Error("Không thể gán chính CD làm Mentor của bản thân.");
  }

  const now = new Date().toISOString();
  let plan = db.idpPlans.find(
    (p) =>
      p.employeeId === emp.id &&
      (p.status === "active" || p.status === "draft")
  );
  if (!plan) {
    plan = {
      id: crypto.randomUUID(),
      employeeId: emp.id,
      sourceCycleId: null,
      title: `Kế hoạch phát triển năng lực — ${emp.cdCode ? `CD ${emp.cdCode}` : emp.fullName}`,
      status: canApproveIdp(actor) ? "active" : "draft",
      thresholdScore: 2.5,
      createdBy: actor.id,
      approvedBy: canApproveIdp(actor) ? actor.id : null,
      approvedAt: canApproveIdp(actor) ? now : null,
      createdAt: now,
      updatedAt: now,
    };
    db.idpPlans.unshift(plan);
  }

  let critCode: string | null = null;
  let critName: string | null = null;
  let groupCode = input.groupCode ?? null;
  if (input.criteriaId) {
    for (const fw of db.competencyFrameworks) {
      for (const grp of fw.groups) {
        const found = grp.criteria.find((c) => c.id === input.criteriaId);
        if (found) {
          critCode = found.code;
          critName = found.name;
          groupCode = groupCode ?? grp.code;
          break;
        }
      }
    }
  }

  const autoApprove = canApproveIdp(actor);
  const goal: IdpGoal = {
    id: crypto.randomUUID(),
    planId: plan.id,
    employeeId: emp.id,
    criteriaId: input.criteriaId ?? null,
    criteriaCode: critCode,
    criteriaName: critName,
    groupCode,
    currentScore: null,
    targetScore: input.targetScore ?? 3.5,
    title: input.title.trim(),
    actionPlan: input.actionPlan.trim(),
    mentorEmployeeId:
      input.mentorEmployeeId ?? suggestMentorForEmployee(db, emp),
    dueDate: input.dueDate,
    status: autoApprove ? "in_progress" : "draft",
    progressPercent: 0,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  db.idpGoals.unshift(goal);

  db.idpProgressLogs.unshift({
    id: crypto.randomUUID(),
    goalId: goal.id,
    actorUserId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.primaryRole,
    actionType: autoApprove ? "approved" : "status_change",
    previousStatus: null,
    newStatus: goal.status,
    progressPercent: 0,
    note: "Tạo mục tiêu IDP mới.",
    createdAt: now,
  });

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "CREATE_IDP_GOAL",
    entityType: "idp_goal",
    entityId: goal.id,
    newData: { employeeId: emp.id, title: goal.title, dueDate: goal.dueDate },
    reason: `Tạo mục tiêu IDP cho ${emp.cdCode ? `CD ${emp.cdCode}` : emp.fullName}`,
  });

  return toIdpGoalView(db, actor, goal, getTodayIsoLocal());
}

export function approveIdpGoalForUser(
  actor: SessionUser,
  goalId: string,
  note?: string
): IdpGoalView {
  if (!canApproveIdp(actor)) {
    throw new Error("Chỉ CD Master, GOM hoặc Admin mới được duyệt kế hoạch IDP.");
  }
  const db = loadSandboxDb();
  const goal = db.idpGoals.find((g) => g.id === goalId);
  if (!goal) throw new Error("Không tìm thấy mục tiêu IDP.");

  const now = new Date().toISOString();
  const prevStatus = goal.status;
  if (goal.status === "draft") {
    goal.status = "in_progress";
  }
  goal.updatedAt = now;

  const plan = db.idpPlans.find((p) => p.id === goal.planId);
  if (plan && plan.status === "draft") {
    plan.status = "active";
    plan.approvedBy = actor.id;
    plan.approvedAt = now;
    plan.updatedAt = now;
  }

  db.idpProgressLogs.unshift({
    id: crypto.randomUUID(),
    goalId: goal.id,
    actorUserId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.primaryRole,
    actionType: "approved",
    previousStatus: prevStatus,
    newStatus: goal.status,
    progressPercent: goal.progressPercent,
    note: note?.trim() || "Phê duyệt kích hoạt mục tiêu IDP.",
    createdAt: now,
  });

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "APPROVE_IDP_GOAL",
    entityType: "idp_goal",
    entityId: goal.id,
    oldData: { status: prevStatus },
    newData: { status: goal.status },
    reason: note?.trim() || "Phê duyệt mục tiêu IDP",
  });

  return toIdpGoalView(db, actor, goal, getTodayIsoLocal());
}

export function assignMentorForGoal(
  actor: SessionUser,
  goalId: string,
  mentorEmployeeId: string | null,
  note?: string
): IdpGoalView {
  const db = loadSandboxDb();
  const goal = db.idpGoals.find((g) => g.id === goalId);
  if (!goal) throw new Error("Không tìm thấy mục tiêu IDP.");
  const emp = db.employees.find((e) => e.id === goal.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ CD.");
  if (!canManageIdpForEmployee(actor, emp)) {
    throw new Error("Bạn không có quyền gán Mentor cho nhân sự này.");
  }
  if (mentorEmployeeId && mentorEmployeeId === emp.id) {
    throw new Error("Không thể gán chính CD làm Mentor của bản thân.");
  }
  const mentor = mentorEmployeeId
    ? db.employees.find((m) => m.id === mentorEmployeeId)
    : null;
  if (mentorEmployeeId && !mentor) {
    throw new Error("Không tìm thấy Mentor được chọn.");
  }

  const prevMentorId = goal.mentorEmployeeId;
  const now = new Date().toISOString();
  const today = getTodayIsoLocal();
  goal.mentorEmployeeId = mentorEmployeeId;
  goal.updatedAt = now;

  db.idpProgressLogs.unshift({
    id: crypto.randomUUID(),
    goalId: goal.id,
    actorUserId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.primaryRole,
    actionType: "mentor_assigned",
    previousStatus: goal.status,
    newStatus: goal.status,
    progressPercent: goal.progressPercent,
    note:
      note?.trim() ||
      (mentor
        ? `Phân công Mentor: ${mentor.cdCode ? `[CD ${mentor.cdCode}] ` : ""}${mentor.fullName}`
        : "Gỡ phân công Mentor"),
    createdAt: now,
  });

  if (mentor) {
    db.history.unshift(
      {
        id: crypto.randomUUID(),
        employeeId: emp.id,
        eventType: "manager_change",
        eventDate: today,
        title: `Gán Mentor kèm cặp IDP: ${mentor.fullName}`,
        description: `Mục tiêu: ${goal.title}`,
        oldValue: { mentorEmployeeId: prevMentorId },
        newValue: { mentorEmployeeId: mentor.id, goalId: goal.id },
        recordedBy: actor.id,
        recordedByName: actor.fullName,
        createdAt: now,
      },
      {
        id: crypto.randomUUID(),
        employeeId: mentor.id,
        eventType: "recognition",
        eventDate: today,
        title: `Đảm nhiệm Mentor kèm cặp ${emp.cdCode ? `CD ${emp.cdCode}` : emp.fullName}`,
        description: `Hướng dẫn mục tiêu IDP: ${goal.title}`,
        oldValue: null,
        newValue: { menteeEmployeeId: emp.id, goalId: goal.id },
        recordedBy: actor.id,
        recordedByName: actor.fullName,
        createdAt: now,
      }
    );
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "ASSIGN_IDP_MENTOR",
    entityType: "idp_goal",
    entityId: goal.id,
    oldData: { mentorEmployeeId: prevMentorId },
    newData: { mentorEmployeeId },
    reason: note?.trim() || "Phân công Mentor kèm cặp IDP",
  });

  return toIdpGoalView(db, actor, goal, today);
}

export function updateIdpGoalProgressForUser(
  actor: SessionUser,
  goalId: string,
  input: {
    status?: IdpGoalStatus;
    progressPercent?: number;
    actionType?: "status_change" | "mentor_checkin";
    note?: string;
  }
): IdpGoalView {
  const db = loadSandboxDb();
  const goal = db.idpGoals.find((g) => g.id === goalId);
  if (!goal) throw new Error("Không tìm thấy mục tiêu IDP.");
  const emp = db.employees.find((e) => e.id === goal.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ CD.");

  const isSelf = Boolean(actor.employeeId && actor.employeeId === emp.id);
  const isMentor = Boolean(
    actor.employeeId && actor.employeeId === goal.mentorEmployeeId
  );
  const canManage = canManageIdpForEmployee(actor, emp);
  if (!isSelf && !isMentor && !canManage) {
    throw new Error("Bạn không có quyền cập nhật mục tiêu IDP này.");
  }
  if (input.actionType === "mentor_checkin" && !isMentor && !canManage) {
    throw new Error("Chỉ Mentor hoặc Quản lý mới được xác nhận check-in kèm cặp.");
  }

  const prevStatus = goal.status;
  const now = new Date().toISOString();
  const today = getTodayIsoLocal();

  const isSelfOnly = isSelf && !canManage && !isMentor;
  if (isSelfOnly) {
    if (prevStatus === "draft" || input.status === "draft") {
      throw new Error(
        "FORBIDDEN: Mục tiêu IDP đang ở trạng thái Nháp hoặc không được phép tự chuyển về Nháp."
      );
    }
    if (input.status === "cancelled") {
      throw new Error(
        "FORBIDDEN: Chỉ Quản lý hoặc Mentor mới có quyền hủy mục tiêu IDP."
      );
    }
    if (input.status === "completed") {
      throw new Error(
        "FORBIDDEN: Chỉ Mentor hoặc Quản lý mới có quyền xác nhận hoàn thành mục tiêu IDP."
      );
    }
  }

  let nextStatus = input.status ?? goal.status;
  let nextProgress =
    input.progressPercent !== undefined
      ? Math.max(0, Math.min(100, Math.round(input.progressPercent)))
      : goal.progressPercent;

  if (nextStatus === "completed") {
    nextProgress = 100;
    goal.completedAt = goal.completedAt ?? now;
  } else if (nextProgress === 100 && !input.status && !isSelfOnly) {
    nextStatus = "completed";
    goal.completedAt = goal.completedAt ?? now;
  } else if (nextStatus === "in_progress") {
    goal.completedAt = null;
  }

  goal.status = nextStatus;
  goal.progressPercent = nextProgress;
  goal.updatedAt = now;

  syncParentPlanStatus(db, goal.planId, now);

  db.idpProgressLogs.unshift({
    id: crypto.randomUUID(),
    goalId: goal.id,
    actorUserId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.primaryRole,
    actionType: input.actionType ?? "status_change",
    previousStatus: prevStatus,
    newStatus: nextStatus,
    progressPercent: nextProgress,
    note: input.note?.trim() || null,
    createdAt: now,
  });

  if (nextStatus === "completed" && prevStatus !== "completed") {
    db.history.unshift({
      id: crypto.randomUUID(),
      employeeId: emp.id,
      eventType: "training_completed",
      eventDate: today,
      title: `Hoàn thành mục tiêu IDP: ${goal.title}`,
      description: input.note?.trim() || "Hoàn thành kế hoạch cải thiện năng lực.",
      oldValue: { status: prevStatus },
      newValue: { goalId: goal.id, status: "completed", progressPercent: 100 },
      recordedBy: actor.id,
      recordedByName: actor.fullName,
      createdAt: now,
    });

    if (goal.mentorEmployeeId) {
      db.history.unshift({
        id: crypto.randomUUID(),
        employeeId: goal.mentorEmployeeId,
        eventType: "achievement",
        eventDate: today,
        title: `Hoàn tất kèm cặp IDP cho ${emp.cdCode ? `CD ${emp.cdCode}` : emp.fullName}`,
        description: `Mục tiêu hoàn thành: ${goal.title}`,
        oldValue: null,
        newValue: { goalId: goal.id, menteeEmployeeId: emp.id },
        recordedBy: actor.id,
        recordedByName: actor.fullName,
        createdAt: now,
      });
    }
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action:
      input.actionType === "mentor_checkin"
        ? "IDP_MENTOR_CHECKIN"
        : "UPDATE_IDP_PROGRESS",
    entityType: "idp_goal",
    entityId: goal.id,
    oldData: { status: prevStatus },
    newData: { status: nextStatus, progressPercent: nextProgress },
    reason: input.note?.trim() || `Cập nhật tiến độ IDP (${nextProgress}%)`,
  });

  return toIdpGoalView(db, actor, goal, today);
}

function toEnrollmentView(
  db: SandboxDatabase,
  enr: CourseEnrollment
): CourseEnrollmentView {
  const course = db.trainingCourses.find((c) => c.id === enr.courseId);
  const emp = db.employees.find((e) => e.id === enr.employeeId);
  const team = emp?.teamId
    ? db.teams.find((t) => t.id === emp.teamId)
    : null;
  const delta =
    enr.preTestScore !== null && enr.postTestScore !== null
      ? Number((enr.postTestScore - enr.preTestScore).toFixed(1))
      : null;

  return {
    ...clone(enr),
    courseCode: course?.code ?? "",
    courseTitle: course?.title ?? "Khóa đào tạo",
    competencyGroupCode: course?.competencyGroupCode ?? "A",
    linkedMilestone: course?.linkedMilestone ?? null,
    passScore: course?.passScore ?? 75,
    employeeCdCode: emp?.cdCode ?? null,
    employeeName: emp?.fullName ?? "Nhân sự",
    teamCode: team?.code ?? null,
    deltaScore: delta,
  };
}

export function listCoursesAndEnrollmentsForUser(
  actor: SessionUser,
  filters?: { groupCode?: string; employeeId?: string }
): CoursesAndEnrollmentsResult {
  const db = loadSandboxDb();
  const courses = db.trainingCourses
    .filter((c) => {
      if (filters?.groupCode && filters.groupCode !== "all") {
        const hasGroupInItems = (c.trainingContentItems ?? []).some(
          (item) => item.groupCode === filters.groupCode
        );
        if (c.competencyGroupCode !== filters.groupCode && !hasGroupInItems) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  const enrollments = db.courseEnrollments
    .filter((enr) => {
      const emp = db.employees.find((e) => e.id === enr.employeeId);
      if (!emp || !canViewEmployee(actor, emp)) return false;
      if (filters?.employeeId && enr.employeeId !== filters.employeeId) {
        return false;
      }
      if (filters?.groupCode && filters.groupCode !== "all") {
        const course = db.trainingCourses.find((c) => c.id === enr.courseId);
        const hasGroupInItems = (course?.trainingContentItems ?? []).some(
          (item) => item.groupCode === filters.groupCode
        );
        if (
          !course ||
          (course.competencyGroupCode !== filters.groupCode && !hasGroupInItems)
        ) {
          return false;
        }
      }
      return true;
    })
    .map((enr) => toEnrollmentView(db, enr))
    .sort((a, b) => compareIsoDesc(a.updatedAt, b.updatedAt));

  return {
    courses: clone(courses),
    enrollments,
  };
}

export function createCourseForUser(
  actor: SessionUser,
  input: {
    code: string;
    title: string;
    description?: string;
    competencyGroupCode: string;
    linkedMilestone?: TrainingMilestoneCode | null;
    trainingContentItems?: Array<{
      code: string;
      groupCode: string;
      label: string;
    }>;
    targetAudiences?: string[];
    deliveryMethod?: "classroom" | "on_field" | "blended";
    durationHours: number;
    passScore?: number;
    isMandatoryOnboarding?: boolean;
  }
): TrainingCourse {
  if (!canManageCourses(actor)) {
    throw new Error(
      "Chỉ CD Master, GOM hoặc Admin mới được tạo Chuyên đề chuẩn. Trainer vui lòng mở Buổi đào tạo từ chuyên đề có sẵn."
    );
  }
  const db = loadSandboxDb();
  const cleanCode = input.code.trim().toUpperCase();
  if (!cleanCode || !input.title.trim()) {
    throw new Error("Mã khóa học và tên khóa học là bắt buộc.");
  }
  if (db.trainingCourses.some((c) => c.code.toUpperCase() === cleanCode)) {
    throw new Error(`Mã khóa học ${cleanCode} đã tồn tại.`);
  }

  const seenContentKeys = new Set<string>();
  const normalizedContentItems = (input.trainingContentItems ?? [])
    .map((item) => ({
      code: item.code.trim().toUpperCase(),
      groupCode: item.groupCode.trim().toUpperCase(),
      label: item.label.trim(),
    }))
    .filter((item) => {
      if (!item.code || !item.label) return false;
      const key = `${item.groupCode}:${item.code}:${item.label.toLowerCase()}`;
      if (seenContentKeys.has(key)) return false;
      seenContentKeys.add(key);
      return true;
    });

  const normalizedAudiences = Array.from(
    new Set((input.targetAudiences ?? []).map((a) => a.trim()).filter(Boolean))
  );

  const deliveryMethod =
    input.deliveryMethod === "classroom" ||
    input.deliveryMethod === "on_field" ||
    input.deliveryMethod === "blended"
      ? input.deliveryMethod
      : "blended";

  const rawDescription = input.description?.trim() || "";
  const autoDescription =
    !rawDescription && normalizedContentItems.length > 0
      ? `Nội dung đào tạo: ${normalizedContentItems
          .map((item) => `${item.code} — ${item.label}`)
          .join(", ")}`.slice(0, 500)
      : rawDescription;

  const now = new Date().toISOString();
  const course: TrainingCourse = {
    id: crypto.randomUUID(),
    code: cleanCode,
    title: input.title.trim(),
    description: autoDescription,
    competencyGroupCode: input.competencyGroupCode.trim().toUpperCase(),
    linkedMilestone: input.linkedMilestone ?? null,
    trainingContentItems: normalizedContentItems,
    targetAudiences: normalizedAudiences,
    deliveryMethod,
    durationHours: input.durationHours,
    passScore: input.passScore ?? 75,
    isMandatoryOnboarding: input.isMandatoryOnboarding ?? false,
    isActive: true,
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
  };
  db.trainingCourses.unshift(course);
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "CREATE_TRAINING_COURSE",
    entityType: "training_course",
    entityId: course.id,
    newData: {
      code: course.code,
      title: course.title,
      competencyGroupCode: course.competencyGroupCode,
      contentCount: course.trainingContentItems.length,
      deliveryMethod: course.deliveryMethod,
      targetAudiences: course.targetAudiences,
    },
    reason: `Tạo mới khóa học ${course.code}`,
  });

  return clone(course);
}

export function recordCourseEnrollmentForUser(
  actor: SessionUser,
  input: {
    courseId: string;
    employeeId: string;
    preTestScore?: number | null;
    postTestScore?: number | null;
    status?: CourseEnrollmentStatus;
    notes?: string | null;
  }
): {
  enrollment: CourseEnrollmentView;
  unlockedMilestones: TrainingMilestoneCode[];
} {
  const db = loadSandboxDb();
  const course = db.trainingCourses.find((c) => c.id === input.courseId);
  if (!course) throw new Error("Không tìm thấy khóa học.");
  const emp = db.employees.find((e) => e.id === input.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ CD.");
  if (!canManageTrainingSessions(actor) && !canManageIdpForEmployee(actor, emp)) {
    throw new Error("Bạn không có quyền ghi nhận kết quả đào tạo cho nhân sự này.");
  }
  if (
    actor.employeeId &&
    actor.employeeId === emp.id &&
    !actor.roles.includes("system_admin")
  ) {
    throw new Error(
      "FORBIDDEN: Vi phạm tách bạch trách nhiệm (SoD): không thể tự ghi nhận điểm hoặc hoàn thành khóa đào tạo cho chính mình."
    );
  }

  const now = new Date().toISOString();
  const today = getTodayIsoLocal();

  let enr = db.courseEnrollments.find(
    (e) => e.courseId === course.id && e.employeeId === emp.id
  );
  const prevStatus = enr?.status ?? null;

  const preScore =
    input.preTestScore !== undefined
      ? input.preTestScore
      : enr?.preTestScore ?? null;
  const postScore =
    input.postTestScore !== undefined
      ? input.postTestScore
      : enr?.postTestScore ?? null;

  let nextStatus: CourseEnrollmentStatus =
    input.status ?? enr?.status ?? "enrolled";
  if (postScore !== null && postScore !== undefined) {
    nextStatus = postScore >= course.passScore ? "completed" : "failed";
  } else if (preScore !== null && preScore !== undefined && nextStatus === "enrolled") {
    nextStatus = "in_progress";
  }

  if (!enr) {
    enr = {
      id: crypto.randomUUID(),
      courseId: course.id,
      employeeId: emp.id,
      status: nextStatus,
      preTestScore: preScore,
      postTestScore: postScore,
      completedAt: nextStatus === "completed" ? now : null,
      instructorUserId: actor.id,
      instructorName: actor.fullName,
      notes: input.notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    };
    db.courseEnrollments.unshift(enr);
  } else {
    enr.status = nextStatus;
    enr.preTestScore = preScore;
    enr.postTestScore = postScore;
    enr.completedAt = nextStatus === "completed" ? enr.completedAt ?? now : null;
    enr.instructorUserId = actor.id;
    enr.instructorName = actor.fullName;
    if (input.notes !== undefined) {
      enr.notes = input.notes?.trim() || null;
    }
    enr.updatedAt = now;
  }

  const unlockedMilestones: TrainingMilestoneCode[] = [];

  if (nextStatus === "completed") {
    if (prevStatus !== "completed") {
      db.history.unshift({
        id: crypto.randomUUID(),
        employeeId: emp.id,
        eventType: "training_completed",
        eventDate: today,
        title: `Hoàn thành khóa học [${course.code}] ${course.title}`,
        description:
          preScore !== null && postScore !== null
            ? `Điểm Pre-Test: ${preScore} → Post-Test: ${postScore} (Đạt chuẩn ≥ ${course.passScore}).`
            : `Hoàn thành khóa đào tạo đạt chuẩn (≥ ${course.passScore}).`,
        oldValue: preScore !== null ? { preTestScore: preScore } : null,
        newValue: {
          courseId: course.id,
          courseCode: course.code,
          postTestScore: postScore,
        },
        recordedBy: actor.id,
        recordedByName: actor.fullName,
        createdAt: now,
      });
    }

    unlockedMilestones.push(
      ...unlockOnboardingAndMilestonesInDb(db, actor, emp, {
        courseId: course.id,
        linkedMilestone: course.linkedMilestone,
        label: `khóa ${course.code}`,
        now,
      })
    );
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "RECORD_COURSE_TEST",
    entityType: "course_enrollment",
    entityId: enr.id,
    newData: {
      courseCode: course.code,
      employeeId: emp.id,
      preTestScore: preScore,
      postTestScore: postScore,
      status: nextStatus,
      unlockedMilestones,
    },
    reason: `Cập nhật kết quả khóa học ${course.code} (${nextStatus})`,
  });

  return {
    enrollment: toEnrollmentView(db, enr),
    unlockedMilestones,
  };
}

function unlockOnboardingAndMilestonesInDb(
  db: SandboxDatabase,
  actor: SessionUser,
  emp: Employee,
  opts: {
    courseId: string | null;
    linkedMilestone: TrainingMilestoneCode | null;
    label: string;
    now: string;
  }
): TrainingMilestoneCode[] {
  const unlockedMilestones: TrainingMilestoneCode[] = [];

  for (const ob of db.onboardingChecklists) {
    if (
      ob.employeeId === emp.id &&
      ob.status !== "completed" &&
      ((opts.courseId && ob.linkedCourseId === opts.courseId) ||
        (opts.linkedMilestone && ob.linkedMilestone === opts.linkedMilestone))
    ) {
      ob.status = "completed";
      ob.completedBy = actor.id;
      ob.completedByName = actor.fullName;
      ob.completedAt = opts.now;
      ob.note = `Tự động hoàn tất khi đạt ${opts.label}`;
      ob.updatedAt = opts.now;
    }
  }

  if (opts.linkedMilestone) {
    for (const asg of db.assessmentAssignments) {
      if (asg.employeeId !== emp.id) continue;
      const cycle = db.assessmentCycles.find((c) => c.id === asg.cycleId);
      if (
        !cycle ||
        cycle.cycleType !== "new_caddie_onboarding" ||
        cycle.status === "locked"
      ) {
        continue;
      }
      if (!asg.unlockedMilestones.includes(opts.linkedMilestone)) {
        asg.unlockedMilestones = [
          ...asg.unlockedMilestones,
          opts.linkedMilestone,
        ];
        asg.milestoneHistory.push({
          milestone: opts.linkedMilestone,
          unlockedAt: opts.now,
          unlockedBy: actor.id,
          unlockedByName: actor.fullName,
          note: `Tự động mở khóa sau khi đạt ${opts.label}`,
        });

        const fw = db.competencyFrameworks.find(
          (f) => f.id === cycle.frameworkId
        );
        if (fw) {
          const team = emp.teamId
            ? db.teams.find((t) => t.id === emp.teamId)
            : null;
          const asgResponses = db.assessmentResponses.filter(
            (r) => r.assignmentId === asg.id
          );
          const scopeOpts = {
            employeeTeamType: team?.teamType ?? null,
            cycleType: cycle.cycleType,
            unlockedMilestones: asg.unlockedMilestones,
          };
          const selfSummary = calculateAssessmentScores(
            fw,
            asgResponses.filter((r) => r.responderType === "self"),
            scopeOpts
          );
          const mgrSummary = calculateAssessmentScores(
            fw,
            asgResponses.filter((r) => r.responderType === "manager"),
            scopeOpts
          );
          const trnSummary = calculateAssessmentScores(
            fw,
            asgResponses.filter((r) => r.responderType === "trainer"),
            scopeOpts
          );
          asg.groupScoresJson = selfSummary.groups.map((sg) => {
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
              scoredCriteriaCount:
                m?.scoredCriteriaCount ?? sg.scoredCriteriaCount,
              naCriteriaCount: m?.naCriteriaCount ?? sg.naCriteriaCount,
              totalCriteriaCount: sg.totalCriteriaCount,
            };
          });
        }
        asg.updatedAt = opts.now;
        unlockedMilestones.push(opts.linkedMilestone);
      }
    }
  }

  return unlockedMilestones;
}

function round2Score(n: number): number {
  return Math.round(n * 100) / 100;
}

const FOLLOW_UP_LABEL_VI: Record<TrainingFollowUpStatus, string> = {
  passed: "Đạt yêu cầu",
  needs_follow_up: "Cần kèm tiếp",
  failed: "Chưa đạt — học lại",
};

function toTrainingReportView(
  db: SandboxDatabase,
  report: TrainingSessionReport,
  session?: TrainingSession | null
): TrainingSessionReportView {
  const sess =
    session ?? db.trainingSessions.find((s) => s.id === report.sessionId) ?? null;
  const course = sess?.courseId
    ? db.trainingCourses.find((c) => c.id === sess.courseId) ?? null
    : null;
  const emp = db.employees.find((e) => e.id === report.employeeId) ?? null;
  const team = emp?.teamId
    ? db.teams.find((t) => t.id === emp.teamId) ?? null
    : null;
  const delta =
    report.preTestScore !== null && report.postTestScore !== null
      ? Number((report.postTestScore - report.preTestScore).toFixed(1))
      : null;

  return {
    ...clone(report),
    sessionTitle: sess?.title ?? "Buổi đào tạo",
    sessionDate: sess?.sessionDate ?? report.createdAt.slice(0, 10),
    sessionEndDate: sess?.endDate ?? null,
    deliveryMethod: sess?.deliveryMethod ?? "on_field",
    courseId: sess?.courseId ?? null,
    courseCode: course?.code ?? null,
    courseTitle: course?.title ?? null,
    competencyGroupCode: sess?.competencyGroupCode ?? "A",
    linkedMilestone: sess?.linkedMilestone ?? null,
    employeeCdCode: emp?.cdCode ?? null,
    employeeName: emp?.fullName ?? "Nhân sự",
    teamId: emp?.teamId ?? null,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    caddieGrade: emp?.caddieGrade ?? null,
    deltaScore: delta,
  };
}

function toTrainingSessionView(
  db: SandboxDatabase,
  session: TrainingSession,
  visibleReports: TrainingSessionReportView[]
): TrainingSessionView {
  const course = session.courseId
    ? db.trainingCourses.find((c) => c.id === session.courseId) ?? null
    : null;
  const sortedReports = [...visibleReports].sort((a, b) =>
    sortCdCodeAsc(a.employeeCdCode, b.employeeCdCode)
  );
  const submittedReports = sortedReports.filter(
    (r) => r.reportStatus === "submitted"
  );
  const scored = submittedReports.filter((r) => r.overallScore !== null);
  const averageScore =
    scored.length > 0
      ? round2Score(
          scored.reduce((acc, r) => acc + (r.overallScore ?? 0), 0) /
            scored.length
        )
      : null;

  return {
    ...clone(session),
    courseCode: course?.code ?? null,
    courseTitle: course?.title ?? null,
    reports: sortedReports,
    totalParticipants: sortedReports.length,
    submittedReportsCount: submittedReports.length,
    pendingReportsCount: sortedReports.length - submittedReports.length,
    needsFollowUpCount: submittedReports.filter(
      (r) =>
        r.followUpStatus !== "passed" ||
        r.criterionScores.some((c) => c.score !== null && c.score <= 2)
    ).length,
    averageScore,
  };
}

export function listTrainingSessionsForUser(
  actor: SessionUser,
  filters?: {
    employeeId?: string;
    teamId?: string;
    courseId?: string;
    status?: TrainingSessionStatus;
    onlyNeedsFollowUp?: boolean;
  }
): TrainingSessionsResult {
  const db = loadSandboxDb();
  const sessions = db.trainingSessions ?? [];
  const allReports = db.trainingSessionReports ?? [];
  const sessionById = new Map(sessions.map((s) => [s.id, s]));

  // All visible reports within actor's RBAC scope (unfiltered by course/status so handover hints stay accurate)
  const visibleReportsAll: TrainingSessionReportView[] = [];
  for (const r of allReports) {
    const emp = db.employees.find((e) => e.id === r.employeeId);
    if (!emp || !canViewEmployee(actor, emp)) continue;
    const sess = sessionById.get(r.sessionId);
    if (!sess) continue;
    visibleReportsAll.push(toTrainingReportView(db, r, sess));
  }

  visibleReportsAll.sort((a, b) => {
    const dateDiff = compareIsoDesc(a.sessionDate, b.sessionDate);
    if (dateDiff !== 0) return dateDiff;
    return compareIsoDesc(
      a.submittedAt ?? a.updatedAt,
      b.submittedAt ?? b.updatedAt
    );
  });

  // Latest submitted report per employee (for multi-trainer handover)
  const latestReportByEmployeeId: Record<string, TrainingSessionReportView> = {};
  const sessionCountByEmployeeId = new Map<string, number>();
  for (const rep of visibleReportsAll) {
    if (rep.reportStatus !== "submitted") continue;
    sessionCountByEmployeeId.set(
      rep.employeeId,
      (sessionCountByEmployeeId.get(rep.employeeId) ?? 0) + 1
    );
    if (!latestReportByEmployeeId[rep.employeeId]) {
      latestReportByEmployeeId[rep.employeeId] = rep;
    }
  }

  // Build Handover Queue (caddies whose latest submitted report needs follow-up or has criteria <= 2)
  const handoverQueue: CaddieTrainingHandoverSummary[] = [];
  for (const rep of Object.values(latestReportByEmployeeId)) {
    if (filters?.employeeId && rep.employeeId !== filters.employeeId) continue;
    if (filters?.teamId && filters.teamId !== "all" && rep.teamId !== filters.teamId) {
      continue;
    }
    const lowScoreCriteria = rep.criterionScores.filter(
      (c) => c.score !== null && c.score <= 2
    );
    const needsAttention =
      rep.followUpStatus === "needs_follow_up" ||
      rep.followUpStatus === "failed" ||
      lowScoreCriteria.length > 0;
    if (!needsAttention) continue;
    handoverQueue.push({
      employeeId: rep.employeeId,
      cdCode: rep.employeeCdCode,
      fullName: rep.employeeName,
      teamId: rep.teamId,
      teamCode: rep.teamCode,
      teamName: rep.teamName,
      caddieGrade: rep.caddieGrade,
      latestReport: rep,
      totalSessionsCount: sessionCountByEmployeeId.get(rep.employeeId) ?? 1,
      lowScoreCriteria,
    });
  }
  handoverQueue.sort((a, b) =>
    compareIsoDesc(
      a.latestReport.submittedAt ?? a.latestReport.sessionDate,
      b.latestReport.submittedAt ?? b.latestReport.sessionDate
    )
  );

  // Filtered reports & sessions
  const filteredReports = visibleReportsAll.filter((rep) => {
    if (filters?.employeeId && rep.employeeId !== filters.employeeId) return false;
    if (filters?.teamId && filters.teamId !== "all" && rep.teamId !== filters.teamId) {
      return false;
    }
    if (filters?.courseId && rep.courseId !== filters.courseId) return false;
    if (filters?.onlyNeedsFollowUp) {
      const low = rep.criterionScores.some(
        (c) => c.score !== null && c.score <= 2
      );
      if (rep.reportStatus === "submitted" && rep.followUpStatus === "passed" && !low) {
        return false;
      }
    }
    return true;
  });

  const reportsBySessionId = new Map<string, TrainingSessionReportView[]>();
  for (const rep of filteredReports) {
    const arr = reportsBySessionId.get(rep.sessionId) ?? [];
    arr.push(rep);
    reportsBySessionId.set(rep.sessionId, arr);
  }

  const canSeeEmptyOrAllSessions = canManageTrainingSessions(actor);
  const filteredSessions = sessions
    .filter((sess) => {
      if (filters?.courseId && sess.courseId !== filters.courseId) return false;
      if (filters?.status && sess.status !== filters.status) return false;
      const sessReports = reportsBySessionId.get(sess.id) ?? [];
      if (
        filters?.employeeId ||
        (filters?.teamId && filters.teamId !== "all") ||
        filters?.onlyNeedsFollowUp
      ) {
        return sessReports.length > 0;
      }
      if (!canSeeEmptyOrAllSessions) {
        return sessReports.length > 0;
      }
      return true;
    })
    .map((sess) =>
      toTrainingSessionView(db, sess, reportsBySessionId.get(sess.id) ?? [])
    )
    .sort((a, b) => {
      const dateDiff = compareIsoDesc(a.sessionDate, b.sessionDate);
      if (dateDiff !== 0) return dateDiff;
      return compareIsoDesc(a.createdAt, b.createdAt);
    });

  return {
    sessions: filteredSessions,
    reports: filteredReports,
    handoverQueue,
    latestReportByEmployeeId,
  };
}

export function createTrainingSessionForUser(
  actor: SessionUser,
  input: {
    courseId?: string | null;
    title: string;
    sessionDate: string;
    endDate?: string | null;
    deliveryMethod?: TrainingCourseDeliveryMethod;
    competencyGroupCode?: string;
    linkedMilestone?: TrainingMilestoneCode | null;
    contentItems?: TrainingCourseContentItem[];
    employeeIds: string[];
    summaryNote?: string | null;
  }
): TrainingSessionView {
  if (!canManageTrainingSessions(actor)) {
    throw new Error(
      "Chỉ Trainer, CD Master, GOM hoặc Admin mới được mở buổi đào tạo."
    );
  }
  const db = loadSandboxDb();
  if (!Array.isArray(db.trainingSessions)) db.trainingSessions = [];
  if (!Array.isArray(db.trainingSessionReports)) db.trainingSessionReports = [];

  const cleanTitle = input.title.trim();
  if (cleanTitle.length < 3) {
    throw new Error("Tên buổi / đợt đào tạo tối thiểu 3 ký tự.");
  }
  const sessionDate = input.sessionDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) {
    throw new Error("Ngày bắt đầu buổi đào tạo không hợp lệ.");
  }
  const endDate = input.endDate?.trim() || null;
  if (endDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new Error("Ngày kết thúc không hợp lệ.");
    }
    if (endDate < sessionDate) {
      throw new Error("Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");
    }
  }

  const course = input.courseId
    ? db.trainingCourses.find((c) => c.id === input.courseId) ?? null
    : null;
  if (input.courseId && !course) {
    throw new Error("Không tìm thấy Chuyên đề chuẩn được chọn.");
  }

  const rawContent =
    input.contentItems && input.contentItems.length > 0
      ? input.contentItems
      : course?.trainingContentItems ?? [];
  const seenKeys = new Set<string>();
  const normalizedContent: TrainingCourseContentItem[] = rawContent
    .map((item) => ({
      code: item.code.trim().toUpperCase(),
      groupCode: item.groupCode.trim().toUpperCase() || "A",
      label: item.label.trim(),
    }))
    .filter((item) => {
      if (!item.code || !item.label) return false;
      const key = `${item.groupCode}:${item.code}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

  if (normalizedContent.length === 0) {
    throw new Error(
      "Vui lòng chọn ít nhất 1 tiêu chí / nội dung đào tạo cho buổi học."
    );
  }

  const uniqueEmpIds = Array.from(
    new Set((input.employeeIds ?? []).map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueEmpIds.length === 0) {
    throw new Error("Vui lòng chọn ít nhất 1 CD tham gia buổi đào tạo.");
  }
  const validEmployees = uniqueEmpIds
    .map((id) => db.employees.find((e) => e.id === id))
    .filter((e): e is Employee => Boolean(e));
  if (validEmployees.length === 0) {
    throw new Error("Không tìm thấy hồ sơ CD hợp lệ trong danh sách đã chọn.");
  }

  const deliveryMethod: TrainingCourseDeliveryMethod =
    input.deliveryMethod === "classroom" ||
    input.deliveryMethod === "on_field" ||
    input.deliveryMethod === "blended"
      ? input.deliveryMethod
      : course?.deliveryMethod ?? "on_field";

  const competencyGroupCode = (
    input.competencyGroupCode?.trim() ||
    course?.competencyGroupCode ||
    normalizedContent[0]?.groupCode ||
    "A"
  ).toUpperCase();

  const linkedMilestone =
    input.linkedMilestone !== undefined
      ? input.linkedMilestone
      : course?.linkedMilestone ?? null;

  const now = new Date().toISOString();
  const session: TrainingSession = {
    id: crypto.randomUUID(),
    courseId: course?.id ?? null,
    title: cleanTitle,
    sessionDate,
    endDate,
    deliveryMethod,
    competencyGroupCode,
    linkedMilestone,
    contentItems: normalizedContent,
    trainerUserId: actor.id,
    trainerName: actor.fullName,
    status: "in_progress",
    summaryNote: input.summaryNote?.trim() || null,
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
  };
  db.trainingSessions.unshift(session);

  const createdReportViews: TrainingSessionReportView[] = [];
  for (const emp of validEmployees) {
    const report: TrainingSessionReport = {
      id: crypto.randomUUID(),
      sessionId: session.id,
      employeeId: emp.id,
      reportStatus: "pending",
      criterionScores: normalizedContent.map((c) => ({
        code: c.code,
        groupCode: c.groupCode,
        label: c.label,
        score: null,
      })),
      overallScore: null,
      followUpStatus: "needs_follow_up",
      achievedNotes: "",
      improvementNotes: "",
      preTestScore: null,
      postTestScore: null,
      trainerUserId: actor.id,
      trainerName: actor.fullName,
      submittedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    db.trainingSessionReports.unshift(report);
    createdReportViews.push(toTrainingReportView(db, report, session));
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "CREATE_TRAINING_SESSION",
    entityType: "training_session",
    entityId: session.id,
    newData: {
      title: session.title,
      courseId: session.courseId,
      sessionDate: session.sessionDate,
      endDate: session.endDate,
      participantCount: validEmployees.length,
      criteriaCount: normalizedContent.length,
    },
    reason: `Mở buổi đào tạo "${session.title}" (${validEmployees.length} CD)`,
  });

  return toTrainingSessionView(db, session, createdReportViews);
}

export function addParticipantsToSessionForUser(
  actor: SessionUser,
  sessionId: string,
  employeeIds: string[]
): TrainingSessionView {
  if (!canManageTrainingSessions(actor)) {
    throw new Error(
      "Chỉ Trainer, CD Master, GOM hoặc Admin mới được thêm học viên vào buổi đào tạo."
    );
  }
  const db = loadSandboxDb();
  const session = (db.trainingSessions ?? []).find((s) => s.id === sessionId);
  if (!session) {
    throw new Error("Không tìm thấy buổi đào tạo.");
  }
  if (session.status === "cancelled") {
    throw new Error("Buổi đào tạo đã hủy, không thể thêm học viên.");
  }

  const existingEmpIds = new Set(
    (db.trainingSessionReports ?? [])
      .filter((r) => r.sessionId === session.id)
      .map((r) => r.employeeId)
  );
  const now = new Date().toISOString();
  let addedCount = 0;

  for (const empId of Array.from(new Set(employeeIds))) {
    if (existingEmpIds.has(empId)) continue;
    const emp = db.employees.find((e) => e.id === empId);
    if (!emp) continue;
    db.trainingSessionReports.unshift({
      id: crypto.randomUUID(),
      sessionId: session.id,
      employeeId: emp.id,
      reportStatus: "pending",
      criterionScores: session.contentItems.map((c) => ({
        code: c.code,
        groupCode: c.groupCode,
        label: c.label,
        score: null,
      })),
      overallScore: null,
      followUpStatus: "needs_follow_up",
      achievedNotes: "",
      improvementNotes: "",
      preTestScore: null,
      postTestScore: null,
      trainerUserId: actor.id,
      trainerName: actor.fullName,
      submittedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    existingEmpIds.add(emp.id);
    addedCount += 1;
  }

  if (addedCount > 0) {
    if (session.status === "completed") {
      session.status = "in_progress";
    }
    session.updatedAt = now;
    saveSandboxDb(db);

    appendAuditLog({
      actor,
      action: "ADD_TRAINING_SESSION_PARTICIPANTS",
      entityType: "training_session",
      entityId: session.id,
      newData: { addedCount },
      reason: `Bổ sung ${addedCount} CD vào buổi "${session.title}"`,
    });
  }

  const sessionReports = db.trainingSessionReports
    .filter((r) => r.sessionId === session.id)
    .map((r) => toTrainingReportView(db, r, session));

  return toTrainingSessionView(db, session, sessionReports);
}

export function submitTrainingSessionReportForUser(
  actor: SessionUser,
  reportId: string,
  input: {
    criterionScores: TrainingCriterionScoreItem[];
    followUpStatus?: TrainingFollowUpStatus;
    achievedNotes?: string;
    improvementNotes?: string;
    preTestScore?: number | null;
    postTestScore?: number | null;
    submit?: boolean;
  }
): {
  report: TrainingSessionReportView;
  session: TrainingSessionView;
  unlockedMilestones: TrainingMilestoneCode[];
} {
  if (!canManageTrainingSessions(actor)) {
    throw new Error(
      "Chỉ Trainer, CD Master, GOM hoặc Admin mới được lập phiếu báo cáo đào tạo."
    );
  }
  const db = loadSandboxDb();
  const report = (db.trainingSessionReports ?? []).find(
    (r) => r.id === reportId
  );
  if (!report) {
    throw new Error("Không tìm thấy phiếu báo cáo đào tạo.");
  }
  const session = (db.trainingSessions ?? []).find(
    (s) => s.id === report.sessionId
  );
  if (!session) {
    throw new Error("Không tìm thấy buổi đào tạo tương ứng.");
  }
  if (session.status === "cancelled") {
    throw new Error(
      "Buổi đào tạo đã hủy, không thể lập hoặc cập nhật phiếu báo cáo."
    );
  }
  if (actor.employeeId && report.employeeId === actor.employeeId) {
    throw new Error(
      "Không được tự chấm phiếu báo cáo đào tạo cho chính mình (nguyên tắc tách bạch SoD)."
    );
  }
  const emp = db.employees.find((e) => e.id === report.employeeId);
  if (!emp) {
    throw new Error("Không tìm thấy hồ sơ CD.");
  }

  const shouldSubmit = input.submit !== false;
  const sourceCriteria =
    input.criterionScores && input.criterionScores.length > 0
      ? input.criterionScores
      : report.criterionScores;

  const normalizedScores: TrainingCriterionScoreItem[] = sourceCriteria.map(
    (item) => {
      let score: 1 | 2 | 3 | 4 | 5 | null = null;
      if (item.score !== null && item.score !== undefined) {
        const n = Number(item.score);
        if (!Number.isInteger(n) || n < 1 || n > 5) {
          throw new Error(
            `Điểm tiêu chí ${item.code} phải là số nguyên từ 1 đến 5.`
          );
        }
        score = n as 1 | 2 | 3 | 4 | 5;
      }
      return {
        code: item.code.trim().toUpperCase(),
        groupCode: item.groupCode.trim().toUpperCase() || "A",
        label: item.label.trim(),
        score,
      };
    }
  );

  const scoredItems = normalizedScores.filter((item) => item.score !== null);
  if (shouldSubmit) {
    if (normalizedScores.length === 0 || scoredItems.length === 0) {
      throw new Error(
        "Vui lòng chấm điểm bậc 1–5 cho các tiêu chí đã đào tạo trước khi nộp phiếu."
      );
    }
    const missing = normalizedScores.find((item) => item.score === null);
    if (missing) {
      throw new Error(
        `Vui lòng chấm điểm tiêu chí [${missing.code}] ${missing.label} trước khi nộp phiếu.`
      );
    }
  }

  const overallScore =
    scoredItems.length > 0
      ? round2Score(
          scoredItems.reduce((acc, item) => acc + (item.score ?? 0), 0) /
            scoredItems.length
        )
      : null;

  const hasLowScore = scoredItems.some((item) => (item.score ?? 5) <= 2);

  let followUpStatus: TrainingFollowUpStatus =
    input.followUpStatus ??
    (overallScore === null
      ? "needs_follow_up"
      : overallScore < 2.0
        ? "failed"
        : overallScore < 3.0 || hasLowScore
          ? "needs_follow_up"
          : "passed");

  if (
    followUpStatus !== "passed" &&
    followUpStatus !== "needs_follow_up" &&
    followUpStatus !== "failed"
  ) {
    followUpStatus = "needs_follow_up";
  }

  const achievedNotes =
    input.achievedNotes !== undefined
      ? input.achievedNotes.trim()
      : report.achievedNotes;
  const improvementNotes =
    input.improvementNotes !== undefined
      ? input.improvementNotes.trim()
      : report.improvementNotes;

  if (
    shouldSubmit &&
    (hasLowScore || followUpStatus !== "passed") &&
    improvementNotes.length < 5
  ) {
    throw new Error(
      "Khi học viên có tiêu chí mức 1–2 hoặc cần kèm tiếp, vui lòng ghi rõ Điểm chưa đạt / Lưu ý cho buổi sau (tối thiểu 5 ký tự)."
    );
  }

  const preTestScore =
    input.preTestScore !== undefined ? input.preTestScore : report.preTestScore;
  const postTestScore =
    input.postTestScore !== undefined
      ? input.postTestScore
      : report.postTestScore;

  if (
    preTestScore !== null &&
    (Number.isNaN(preTestScore) || preTestScore < 0 || preTestScore > 100)
  ) {
    throw new Error("Điểm Pre-Test (tùy chọn) phải nằm trong khoảng 0–100.");
  }
  if (
    postTestScore !== null &&
    (Number.isNaN(postTestScore) || postTestScore < 0 || postTestScore > 100)
  ) {
    throw new Error("Điểm Post-Test (tùy chọn) phải nằm trong khoảng 0–100.");
  }

  const prevReportStatus = report.reportStatus;
  const now = new Date().toISOString();

  report.criterionScores = normalizedScores;
  report.overallScore = overallScore;
  report.followUpStatus = followUpStatus;
  report.achievedNotes = achievedNotes;
  report.improvementNotes = improvementNotes;
  report.preTestScore = preTestScore;
  report.postTestScore = postTestScore;
  report.trainerUserId = actor.id;
  report.trainerName = actor.fullName;
  if (shouldSubmit) {
    report.reportStatus = "submitted";
    report.submittedAt = now;
  }
  report.updatedAt = now;

  // Sync session completion status
  const allSessionReports = db.trainingSessionReports.filter(
    (r) => r.sessionId === session.id
  );
  const allSubmitted =
    allSessionReports.length > 0 &&
    allSessionReports.every((r) => r.reportStatus === "submitted");
  session.status = allSubmitted ? "completed" : "in_progress";
  session.updatedAt = now;

  const unlockedMilestones: TrainingMilestoneCode[] = [];

  if (shouldSubmit) {
    if (prevReportStatus !== "submitted") {
      const descParts: string[] = [
        `Điểm TB: ${overallScore !== null ? `${overallScore.toFixed(2)}/5` : "—"} · ${FOLLOW_UP_LABEL_VI[followUpStatus]}`,
      ];
      if (achievedNotes) descParts.push(`Đạt: ${achievedNotes}`);
      if (improvementNotes) descParts.push(`Cần kèm: ${improvementNotes}`);
      db.history.unshift({
        id: crypto.randomUUID(),
        employeeId: emp.id,
        eventType: "training_completed",
        eventDate: session.sessionDate,
        title: `Báo cáo đào tạo: ${session.title}`.slice(0, 200),
        description: descParts.join(" · ").slice(0, 600),
        oldValue: null,
        newValue: {
          sessionId: session.id,
          reportId: report.id,
          overallScore,
          followUpStatus,
        },
        recordedBy: actor.id,
        recordedByName: actor.fullName,
        createdAt: now,
      });
    }

    if (followUpStatus === "passed") {
      unlockedMilestones.push(
        ...unlockOnboardingAndMilestonesInDb(db, actor, emp, {
          courseId: session.courseId,
          linkedMilestone: session.linkedMilestone,
          label: `buổi đào tạo "${session.title}" (${overallScore?.toFixed(2) ?? "—"}/5)`,
          now,
        })
      );
    }
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: shouldSubmit ? "SUBMIT_TRAINING_REPORT" : "SAVE_TRAINING_REPORT_DRAFT",
    entityType: "training_session_report",
    entityId: report.id,
    newData: {
      sessionId: session.id,
      employeeId: emp.id,
      overallScore,
      followUpStatus,
      reportStatus: report.reportStatus,
      unlockedMilestones,
    },
    reason: `${shouldSubmit ? "Nộp" : "Lưu nháp"} phiếu báo cáo đào tạo cho ${emp.cdCode ? `CD ${emp.cdCode}` : emp.fullName}`,
  });

  const sessionReportViews = allSessionReports.map((r) =>
    toTrainingReportView(db, r, session)
  );
  const updatedReportView =
    sessionReportViews.find((r) => r.id === report.id) ??
    toTrainingReportView(db, report, session);

  return {
    report: updatedReportView,
    session: toTrainingSessionView(db, session, sessionReportViews),
    unlockedMilestones,
  };
}

function buildOnboardingSummaryForEmployee(
  db: SandboxDatabase,
  emp: Employee
): OnboardingEmployeeSummary {
  const team = emp.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  const items = db.onboardingChecklists
    .filter((i) => i.employeeId === emp.id)
    .sort((a, b) => compareIsoAsc(a.dueDate, b.dueDate));
  return {
    employeeId: emp.id,
    cdCode: emp.cdCode,
    employeeCode: emp.employeeCode,
    fullName: emp.fullName,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    hireDate: emp.hireDate,
    employmentStatus: emp.employmentStatus,
    completedCount: items.filter((i) => i.status === "completed").length,
    totalCount: items.length,
    items: clone(items),
  };
}

export function listOnboardingChecklistsForUser(
  actor: SessionUser,
  filters?: { teamId?: string; employeeId?: string }
): OnboardingEmployeeSummary[] {
  const db = loadSandboxDb();
  const empIdsWithItems = Array.from(
    new Set(db.onboardingChecklists.map((i) => i.employeeId))
  );

  return empIdsWithItems
    .map((empId) => db.employees.find((e) => e.id === empId))
    .filter((emp): emp is Employee => {
      if (!emp) return false;
      if (!canViewEmployee(actor, emp)) return false;
      if (filters?.employeeId && emp.id !== filters.employeeId) return false;
      if (filters?.teamId && filters.teamId !== "all" && emp.teamId !== filters.teamId) {
        return false;
      }
      return true;
    })
    .sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode))
    .map((emp) => buildOnboardingSummaryForEmployee(db, emp));
}

export function ensureOnboardingChecklistForEmployee(
  actor: SessionUser,
  employeeId: string
): OnboardingEmployeeSummary {
  const db = loadSandboxDb();
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ nhân sự.");
  if (!canManageOnboardingForEmployee(actor, emp)) {
    throw new Error("Bạn không có quyền khởi tạo Onboarding cho nhân sự này.");
  }

  const created = ensureDefaultOnboardingItemsInDb(db, emp, actor);
  saveSandboxDb(db);

  if (created.length > 0) {
    appendAuditLog({
      actor,
      action: "CREATE_ONBOARDING_CHECKLIST",
      entityType: "employee",
      entityId: emp.id,
      newData: { createdCount: created.length },
      reason: `Khởi tạo checklist Onboarding cho ${emp.cdCode ? `CD ${emp.cdCode}` : emp.fullName}`,
    });
  }

  return buildOnboardingSummaryForEmployee(db, emp);
}

export function updateOnboardingItemStatusForUser(
  actor: SessionUser,
  itemId: string,
  status: OnboardingItemStatus,
  note?: string
): OnboardingEmployeeSummary {
  const db = loadSandboxDb();
  const item = db.onboardingChecklists.find((i) => i.id === itemId);
  if (!item) throw new Error("Không tìm thấy hạng mục Onboarding.");
  const emp = db.employees.find((e) => e.id === item.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ nhân sự.");
  if (!canManageOnboardingForEmployee(actor, emp)) {
    throw new Error("Bạn không có quyền cập nhật Onboarding cho nhân sự này.");
  }

  const now = new Date().toISOString();
  const prevStatus = item.status;
  item.status = status;
  item.completedBy = status === "completed" ? actor.id : null;
  item.completedByName = status === "completed" ? actor.fullName : null;
  item.completedAt = status === "completed" ? now : null;
  if (note !== undefined) {
    item.note = note.trim() || null;
  }
  item.updatedAt = now;

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "UPDATE_ONBOARDING_ITEM",
    entityType: "onboarding_checklist",
    entityId: item.id,
    oldData: { status: prevStatus },
    newData: { status, itemKey: item.itemKey },
    reason: note?.trim() || `Cập nhật Onboarding: ${item.title}`,
  });

  return buildOnboardingSummaryForEmployee(db, emp);
}

export function getTrainingEvidenceForEmployee(
  employeeId: string
): TrainingEvidenceItem[] {
  const db = loadSandboxDb();
  const items: TrainingEvidenceItem[] = [];

  for (const rep of db.trainingSessionReports ?? []) {
    if (rep.employeeId !== employeeId || rep.reportStatus !== "submitted") {
      continue;
    }
    const sess = (db.trainingSessions ?? []).find((s) => s.id === rep.sessionId);
    if (!sess) continue;
    const scorePart =
      rep.overallScore !== null ? `Điểm TB ${rep.overallScore.toFixed(2)}/5` : "Đã báo cáo";
    const statusLabel = FOLLOW_UP_LABEL_VI[rep.followUpStatus];
    const critDetail = rep.criterionScores
      .filter((c) => c.score !== null)
      .map((c) => `${c.code}: ${c.score}/5`)
      .join(", ");
    const summaryParts = [
      `${scorePart} (${statusLabel})`,
      critDetail ? `Tiêu chí: ${critDetail}` : "",
      rep.achievedNotes ? `Đạt: ${rep.achievedNotes}` : "",
      rep.improvementNotes ? `Chưa đạt: ${rep.improvementNotes}` : "",
      `Trainer: ${rep.trainerName}`,
    ].filter(Boolean);

    items.push({
      sourceType: "training_report",
      title: `[${sess.sessionDate}] ${sess.title}`,
      competencyGroupCode: sess.competencyGroupCode,
      criteriaId: null,
      criteriaCode:
        rep.criterionScores.map((c) => c.code).join(", ") || null,
      summary: summaryParts.join(" · "),
      completedAt: rep.submittedAt ?? rep.updatedAt,
      preTestScore: rep.preTestScore,
      postTestScore: rep.postTestScore,
      overallScore: rep.overallScore,
      achievedNotes: rep.achievedNotes || null,
      improvementNotes: rep.improvementNotes || null,
      mentorName: rep.trainerName,
    });
  }

  for (const enr of db.courseEnrollments) {
    if (enr.employeeId !== employeeId || enr.status !== "completed") continue;
    const course = db.trainingCourses.find((c) => c.id === enr.courseId);
    if (!course) continue;
    const scorePart =
      enr.preTestScore !== null && enr.postTestScore !== null
        ? `Pre ${enr.preTestScore} → Post ${enr.postTestScore}`
        : enr.postTestScore !== null
          ? `Post-Test ${enr.postTestScore}`
          : "Hoàn thành đạt chuẩn";
    items.push({
      sourceType: "course",
      title: `[${course.code}] ${course.title}`,
      competencyGroupCode: course.competencyGroupCode,
      criteriaId: null,
      criteriaCode: null,
      summary: `${scorePart} · Giảng viên: ${enr.instructorName ?? "Trainer"}`,
      completedAt: enr.completedAt,
      preTestScore: enr.preTestScore,
      postTestScore: enr.postTestScore,
      mentorName: enr.instructorName,
    });
  }

  for (const goal of db.idpGoals) {
    if (goal.employeeId !== employeeId) continue;
    const hasMentorCheckin = db.idpProgressLogs.some(
      (l) => l.goalId === goal.id && l.actionType === "mentor_checkin"
    );
    if (goal.status !== "completed" && !hasMentorCheckin) continue;
    const mentor = goal.mentorEmployeeId
      ? db.employees.find((m) => m.id === goal.mentorEmployeeId)
      : null;

    items.push({
      sourceType: "idp_mentor",
      title: goal.title,
      competencyGroupCode: goal.groupCode,
      criteriaId: goal.criteriaId,
      criteriaCode: goal.criteriaCode,
      summary:
        goal.status === "completed"
          ? `IDP hoàn thành 100%${mentor ? ` · Mentor: ${mentor.fullName}` : ""}`
          : `IDP tiến độ ${goal.progressPercent}% (Mentor đã xác nhận)`,
      completedAt: goal.completedAt ?? goal.updatedAt,
      preTestScore: null,
      postTestScore: null,
      mentorName: mentor?.fullName ?? null,
    });
  }

  return items.sort((a, b) =>
    compareIsoDesc(a.completedAt ?? "", b.completedAt ?? "")
  );
}
