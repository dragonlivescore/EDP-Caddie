import crypto from "node:crypto";
import type {
  CoursesAndEnrollmentsResult,
  IdpHubResult,
  IdpMentorOption,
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
  canViewEmployee,
} from "@/lib/rbac/permissions";
import { getTodayIsoLocal, normalizeVietnamese, sortCdCodeAsc } from "@/lib/utils";
import type {
  AssessmentCycle,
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
  TrainingEvidenceItem,
  TrainingMilestoneCode,
} from "@/types/domain";

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function diffDaysIso(fromDate: string, toDate: string): number {
  const a = new Date(`${fromDate}T00:00:00.000Z`).getTime();
  const b = new Date(`${toDate}T00:00:00.000Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

function suggestMentorForEmployee(
  db: SandboxDatabase,
  emp: Employee
): string | null {
  const teamLead = emp.teamId
    ? db.teams.find((t) => t.id === emp.teamId)?.leadEmployeeId ?? null
    : null;
  if (teamLead && teamLead !== emp.id) return teamLead;

  const gradeACaddie = db.employees.find(
    (candidate) =>
      candidate.id !== emp.id &&
      candidate.employmentStatus === "active" &&
      candidate.teamId === emp.teamId &&
      candidate.caddieGrade === "A"
  );
  if (gradeACaddie) return gradeACaddie.id;

  const trainer = db.employees.find(
    (candidate) =>
      candidate.id !== emp.id &&
      candidate.employmentStatus === "active" &&
      candidate.positionId === "pos-trainer"
  );
  return trainer?.id ?? null;
}

function listMentorOptions(db: SandboxDatabase): IdpMentorOption[] {
  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const posMap = new Map(db.positions.map((p) => [p.id, p]));

  return db.employees
    .filter(
      (e) =>
        e.employmentStatus === "active" &&
        (e.caddieGrade === "A" ||
          e.positionId === "pos-trainer" ||
          e.positionId === "pos-supervisor" ||
          e.positionId === "pos-master")
    )
    .sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode))
    .map((e) => {
      const team = e.teamId ? teamMap.get(e.teamId) : null;
      const pos = posMap.get(e.positionId);
      return {
        id: e.id,
        cdCode: e.cdCode,
        fullName: e.fullName,
        roleLabel:
          e.caddieGrade === "A"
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
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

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
  const q = filters?.search ? normalizeVietnamese(filters.search) : "";

  const visibleGoals = db.idpGoals
    .filter((g) => {
      const emp = db.employees.find((e) => e.id === g.employeeId);
      if (!emp) return false;
      const isMentor = Boolean(
        actor.employeeId && actor.employeeId === g.mentorEmployeeId
      );
      if (!canViewEmployee(actor, emp) && !isMentor) {
        return false;
      }
      if (filters?.employeeId && g.employeeId !== filters.employeeId) {
        return false;
      }
      if (filters?.teamId && filters.teamId !== "all" && emp.teamId !== filters.teamId) {
        return false;
      }
      if (filters?.status && filters.status !== "all" && g.status !== filters.status) {
        return false;
      }
      if (q) {
        const hay = normalizeVietnamese(
          `${emp.cdCode ?? ""} ${emp.fullName} ${g.title} ${g.criteriaCode ?? ""} ${g.criteriaName ?? ""}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((g) => toIdpGoalView(db, actor, g, today));

  const filteredGoals = filters?.onlyOverdue
    ? visibleGoals.filter((g) => g.isOverdue)
    : visibleGoals;

  filteredGoals.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    return a.dueDate.localeCompare(b.dueDate);
  });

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

  let nextStatus = input.status ?? goal.status;
  let nextProgress =
    input.progressPercent !== undefined
      ? Math.max(0, Math.min(100, Math.round(input.progressPercent)))
      : goal.progressPercent;

  if (nextStatus === "completed") {
    nextProgress = 100;
    goal.completedAt = goal.completedAt ?? now;
  } else if (nextProgress === 100 && !input.status) {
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
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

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
    throw new Error("Chỉ Trainer, CD Master, GOM hoặc Admin mới được tạo khóa học.");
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
  if (!canManageCourses(actor) && !canManageIdpForEmployee(actor, emp)) {
    throw new Error("Bạn không có quyền ghi nhận kết quả đào tạo cho nhân sự này.");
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

    for (const ob of db.onboardingChecklists) {
      if (
        ob.employeeId === emp.id &&
        ob.status !== "completed" &&
        (ob.linkedCourseId === course.id ||
          (course.linkedMilestone && ob.linkedMilestone === course.linkedMilestone))
      ) {
        ob.status = "completed";
        ob.completedBy = actor.id;
        ob.completedByName = actor.fullName;
        ob.completedAt = now;
        ob.note = `Tự động hoàn tất khi vượt qua khóa ${course.code}`;
        ob.updatedAt = now;
      }
    }

    if (course.linkedMilestone) {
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
        if (!asg.unlockedMilestones.includes(course.linkedMilestone)) {
          asg.unlockedMilestones = [
            ...asg.unlockedMilestones,
            course.linkedMilestone,
          ];
          asg.milestoneHistory.push({
            milestone: course.linkedMilestone,
            unlockedAt: now,
            unlockedBy: actor.id,
            unlockedByName: actor.fullName,
            note: `Tự động mở khóa sau khi đạt khóa ${course.code}`,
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
          asg.updatedAt = now;
          unlockedMilestones.push(course.linkedMilestone);
        }
      }
    }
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

function buildOnboardingSummaryForEmployee(
  db: SandboxDatabase,
  emp: Employee
): OnboardingEmployeeSummary {
  const team = emp.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  const items = db.onboardingChecklists
    .filter((i) => i.employeeId === emp.id)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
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
    (b.completedAt ?? "").localeCompare(a.completedAt ?? "")
  );
}
