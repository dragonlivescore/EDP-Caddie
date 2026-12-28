import crypto from "node:crypto";
import type {
  CreateNotificationInput,
  NotificationListResult,
} from "./interface";
import { loadSandboxDb, saveSandboxDb } from "@/lib/data/repository";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import {
  canAccessAdminPortal,
  canManageIdpForEmployee,
  canViewEmployee,
  canWriteOpsForEmployee,
  hasPermission,
  isInPrimaryTeamScope,
  resolveUserPrimaryTeamId,
} from "@/lib/rbac/permissions";
import { compareIsoDesc, formatDateVi, getTodayIsoLocal } from "@/lib/utils";
import type { AppNotification, SessionUser } from "@/types/domain";

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function addDaysIso(isoDate: string, days: number): string {
  const base = new Date(`${isoDate}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function createNotificationInDb(
  db: SandboxDatabase,
  input: CreateNotificationInput
): { notification: AppNotification; created: boolean } {
  if (!Array.isArray(db.notifications)) {
    db.notifications = [];
  }

  const dedupeKey = input.dedupeKey?.trim() || null;
  if (dedupeKey) {
    const existing = db.notifications.find(
      (n) => n.userId === input.userId && n.dedupeKey === dedupeKey
    );
    if (existing) {
      return { notification: clone(existing), created: false };
    }
  }

  const created: AppNotification = {
    id: crypto.randomUUID(),
    userId: input.userId,
    type: input.type,
    severity: input.severity ?? "info",
    title: input.title,
    message: input.message,
    linkUrl: input.linkUrl ?? null,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    dedupeKey,
    isRead: false,
    readAt: null,
    createdAt: new Date().toISOString(),
  };

  db.notifications.unshift(created);
  return { notification: clone(created), created: true };
}

export function createNotification(
  input: CreateNotificationInput
): AppNotification {
  const db = loadSandboxDb();
  const res = createNotificationInDb(db, input);
  if (res.created) {
    saveSandboxDb(db);
  }
  return res.notification;
}

export function syncDynamicNotificationsInDb(
  db: SandboxDatabase,
  user: SessionUser
): { createdCount: number; unreadCount: number } {
  if (!Array.isArray(db.notifications)) {
    db.notifications = [];
  }

  const todayIso = getTodayIsoLocal();
  const dueHorizonIso = addDaysIso(todayIso, 7);
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const hasAdminPortal = canAccessAdminPortal(user);
  const userPrimaryTeamId = resolveUserPrimaryTeamId(
    user,
    user.employeeId ? empMap.get(user.employeeId)?.teamId ?? null : null
  );
  const isTopOrAllRole =
    user.roles.includes("gom") ||
    user.roles.includes("caddy_master") ||
    user.roles.includes("system_admin");
  const isSupervisorOnlyIdp =
    !isTopOrAllRole &&
    !user.roles.includes("caddy_trainer") &&
    user.roles.includes("caddy_supervisor");
  const isSupervisorOnlyAssessment =
    !isTopOrAllRole &&
    !user.roles.includes("caddy_trainer") &&
    !user.roles.includes("caddy_assistant") &&
    user.roles.includes("caddy_supervisor");
  const isSupervisorOnlyOps =
    !isTopOrAllRole &&
    !user.roles.includes("caddy_assistant") &&
    user.roles.includes("caddy_supervisor");
  let createdCount = 0;

  // 1. IDP quá hạn (theo phạm vi tổ chính của tổ trưởng + toàn BP cho quản lý cấp cao/trainer)
  for (const goal of db.idpGoals) {
    const isOverdue =
      goal.status !== "completed" &&
      goal.status !== "cancelled" &&
      goal.dueDate < todayIso;
    if (!isOverdue) continue;

    const emp = empMap.get(goal.employeeId);
    if (!emp) continue;

    const inIdpNotifyScope = isSupervisorOnlyIdp
      ? isInPrimaryTeamScope(user, emp, userPrimaryTeamId)
      : canManageIdpForEmployee(user, emp);

    if (hasAdminPortal && inIdpNotifyScope) {
      const cdPrefix = emp.cdCode ? `[CD ${emp.cdCode}] ` : "";
      const res = createNotificationInDb(db, {
        userId: user.id,
        type: "idp_overdue",
        severity: "urgent",
        title: "Mục tiêu IDP quá hạn",
        message: `${cdPrefix}${emp.fullName} có mục tiêu "${goal.title}" quá hạn (${formatDateVi(goal.dueDate)}).`,
        linkUrl: "/admin/idp",
        entityType: "idp_goal",
        entityId: goal.id,
        dedupeKey: `idp_overdue_mgr:${goal.id}`,
      });
      if (res.created) createdCount += 1;
    }

    if (user.employeeId && user.employeeId === goal.employeeId) {
      const res = createNotificationInDb(db, {
        userId: user.id,
        type: "idp_overdue",
        severity: "urgent",
        title: "Mục tiêu IDP của bạn đã quá hạn",
        message: `"${goal.title}" đã quá hạn ngày ${formatDateVi(goal.dueDate)}. Hãy cập nhật tiến độ hoặc trao đổi với Mentor.`,
        linkUrl: "/my-profile",
        entityType: "idp_goal",
        entityId: goal.id,
        dedupeKey: `idp_overdue_self:${goal.id}`,
      });
      if (res.created) createdCount += 1;
    }
  }

  // 2. Được chỉ định làm Mentor cho mục tiêu IDP
  if (user.employeeId) {
    for (const goal of db.idpGoals) {
      if (goal.mentorEmployeeId !== user.employeeId) continue;
      if (goal.status === "completed" || goal.status === "cancelled") continue;
      const mentee = empMap.get(goal.employeeId);
      const menteeLabel = mentee
        ? `${mentee.cdCode ? `CD ${mentee.cdCode} · ` : ""}${mentee.fullName}`
        : "nhân sự";
      const res = createNotificationInDb(db, {
        userId: user.id,
        type: "mentor_assigned",
        severity: "info",
        title: "Bạn được phân công làm Mentor IDP",
        message: `Kèm cặp ${menteeLabel} cho mục tiêu "${goal.title}" (hạn ${formatDateVi(goal.dueDate)}).`,
        linkUrl: hasAdminPortal ? "/admin/idp" : "/my-profile",
        entityType: "idp_goal",
        entityId: goal.id,
        dedupeKey: `mentor_assigned:${goal.id}`,
      });
      if (res.created) createdCount += 1;
    }
  }

  // 3. Kỳ đánh giá đến hạn (trong vòng 7 ngày hoặc quá hạn nhưng chưa khóa)
  const activeCycleStatuses = new Set(["open", "self_review", "manager_review"]);
  for (const cycle of db.assessmentCycles) {
    if (!activeCycleStatuses.has(cycle.status)) continue;

    const relevantDeadline =
      cycle.status === "self_review"
        ? cycle.selfReviewDeadline || cycle.endDate
        : cycle.managerReviewDeadline || cycle.endDate;
    if (relevantDeadline > dueHorizonIso) continue;

    const cycleAssignments = db.assessmentAssignments.filter(
      (a) => a.cycleId === cycle.id
    );

    if (hasAdminPortal && hasPermission(user, "assessments:read")) {
      const pendingInScope = cycleAssignments.filter((a) => {
        const emp = empMap.get(a.employeeId);
        if (!emp) return false;
        const inNotifyScope = isSupervisorOnlyAssessment
          ? isInPrimaryTeamScope(user, emp, userPrimaryTeamId)
          : canViewEmployee(user, emp);
        if (!inNotifyScope) return false;
        return !["manager_submitted", "calibrated", "approved", "published", "acknowledged"].includes(
          a.status
        );
      });
      if (pendingInScope.length > 0) {
        const res = createNotificationInDb(db, {
          userId: user.id,
          type: "assessment_due",
          severity: relevantDeadline < todayIso ? "urgent" : "warning",
          title: `Kỳ đánh giá "${cycle.name}" sắp đến hạn`,
          message: `Còn ${pendingInScope.length} phiếu đánh giá chưa hoàn tất trong phạm vi (hạn ${formatDateVi(relevantDeadline)}).`,
          linkUrl: "/admin/assessments",
          entityType: "assessment_cycle",
          entityId: cycle.id,
          dedupeKey: `assessment_due:${cycle.id}:${user.primaryRole}`,
        });
        if (res.created) createdCount += 1;
      }
    }

    if (user.employeeId && cycle.cycleType !== "monthly") {
      const myPending = cycleAssignments.find(
        (a) =>
          a.employeeId === user.employeeId &&
          (a.status === "not_started" || a.status === "self_in_progress")
      );
      if (myPending) {
        const res = createNotificationInDb(db, {
          userId: user.id,
          type: "assessment_due",
          severity: "warning",
          title: "Đến hạn Tự đánh giá năng lực",
          message: `Kỳ "${cycle.name}" đang chờ bạn hoàn tất Tự đánh giá (hạn ${formatDateVi(cycle.selfReviewDeadline || cycle.endDate)}).`,
          linkUrl: `/my-profile/assessments/${myPending.id}`,
          entityType: "assessment_assignment",
          entityId: myPending.id,
          dedupeKey: `assessment_due_self:${myPending.id}`,
        });
        if (res.created) createdCount += 1;
      }
    }
  }

  // 4. Kết quả đánh giá đã công bố cho cá nhân CD
  if (user.employeeId) {
    const cycleMap = new Map(db.assessmentCycles.map((c) => [c.id, c]));
    for (const asg of db.assessmentAssignments) {
      if (asg.employeeId !== user.employeeId) continue;
      if (asg.status !== "published") continue;
      const cycle = cycleMap.get(asg.cycleId);
      if (!cycle || cycle.status !== "published") continue;

      const res = createNotificationInDb(db, {
        userId: user.id,
        type: "assessment_published",
        severity: "info",
        title: "Kết quả đánh giá đã công bố",
        message: `Kỳ "${cycle.name}" đã có kết quả chính thức. Vui lòng xem và xác nhận kết quả.`,
        linkUrl: `/my-profile/assessments/${asg.id}`,
        entityType: "assessment_assignment",
        entityId: asg.id,
        dedupeKey: `assessment_published:${asg.id}`,
      });
      if (res.created) createdCount += 1;
    }
  }

  // 5. Phạt chọn hình thức "Khác" chưa bổ sung xử lý chính thức
  if (hasAdminPortal && hasPermission(user, "ops_records:write")) {
    for (const penalty of db.penaltyRecords) {
      if (penalty.isVoided) continue;
      if (penalty.penaltyMode !== "custom") continue;
      if ((penalty.supplements?.length ?? 0) > 0) continue;
      const emp = empMap.get(penalty.employeeId);
      if (!emp) continue;
      const inOpsNotifyScope = isSupervisorOnlyOps
        ? isInPrimaryTeamScope(user, emp, userPrimaryTeamId)
        : canWriteOpsForEmployee(user, emp);
      if (!inOpsNotifyScope) continue;

      const cdPrefix = emp.cdCode ? `[CD ${emp.cdCode}] ` : "";
      const res = createNotificationInDb(db, {
        userId: user.id,
        type: "penalty_supplement_needed",
        severity: "warning",
        title: "Phạt cần bổ sung xử lý",
        message: `${cdPrefix}${emp.fullName} (ngày ${formatDateVi(penalty.incidentDate)}): "${penalty.violationContent}" đang ở trạng thái chờ bổ sung xử lý.`,
        linkUrl: "/admin/ops",
        entityType: "penalty_record",
        entityId: penalty.id,
        dedupeKey: `penalty_supplement:${penalty.id}`,
      });
      if (res.created) createdCount += 1;
    }
  }

  const unreadCount = db.notifications.filter(
    (n) => n.userId === user.id && !n.isRead
  ).length;

  return { createdCount, unreadCount };
}

export function syncDynamicNotificationsForUser(user: SessionUser): {
  createdCount: number;
  unreadCount: number;
} {
  const db = loadSandboxDb();
  const res = syncDynamicNotificationsInDb(db, user);
  if (res.createdCount > 0) {
    saveSandboxDb(db);
  }
  return res;
}

export function listNotificationsForUser(
  user: SessionUser,
  options?: { unreadOnly?: boolean; limit?: number }
): NotificationListResult {
  const db = loadSandboxDb();
  const list = Array.isArray(db.notifications) ? db.notifications : [];
  const own = list
    .filter((n) => n.userId === user.id)
    .sort((a, b) => compareIsoDesc(a.createdAt, b.createdAt));

  const unreadCount = own.filter((n) => !n.isRead).length;
  const filtered = options?.unreadOnly ? own.filter((n) => !n.isRead) : own;
  const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100);

  return {
    items: clone(filtered.slice(0, limit)),
    unreadCount,
  };
}

export function markNotificationReadForUser(
  user: SessionUser,
  notificationId: string
): AppNotification {
  const db = loadSandboxDb();
  const list = Array.isArray(db.notifications) ? db.notifications : [];
  const target = list.find(
    (n) => n.id === notificationId && n.userId === user.id
  );
  if (!target) {
    throw new Error("NOT_FOUND");
  }
  if (!target.isRead) {
    target.isRead = true;
    target.readAt = new Date().toISOString();
    saveSandboxDb(db);
  }
  return clone(target);
}

export function markAllNotificationsReadForUser(user: SessionUser): {
  updatedCount: number;
} {
  const db = loadSandboxDb();
  const list = Array.isArray(db.notifications) ? db.notifications : [];
  const now = new Date().toISOString();
  let updatedCount = 0;
  for (const n of list) {
    if (n.userId === user.id && !n.isRead) {
      n.isRead = true;
      n.readAt = now;
      updatedCount += 1;
    }
  }
  if (updatedCount > 0) {
    saveSandboxDb(db);
  }
  return { updatedCount };
}
