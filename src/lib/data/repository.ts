import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { validatePasswordStrength } from "@/lib/auth/password-policy";
import {
  PENALTY_STATUS_META,
  normalizePenaltyStatus,
} from "@/lib/ops/penalty-status";
import {
  canAssignRole,
  canCreateEmployee,
  canEditEmployee,
  canEditPii,
  canManageSupportRoleForTarget,
  canManageSupportTeam,
  canManageTargetAccount,
  canManageUserAccounts,
  canManageUserRoles,
  canReadOpsForEmployee,
  canViewEmployee,
  canViewPii,
  canViewTotalScore,
  canVoidOpsRecord,
  canWriteOpsForEmployee,
  getPermissionScope,
  getPrimaryRole,
  hasPermission,
  resolveUserPrimaryTeamId,
  sanitizePrivateDetailsForUser,
} from "@/lib/rbac/permissions";
import {
  calculateExperienceYears,
  compareIsoDesc,
  formatMonthLabelVi,
  getCdNameSearchRank,
  getCurrentMonthKey,
  getMonthDateRange,
  getTodayIsoLocal,
  isValidIsoCalendarDate,
  normalizeCdCode,
  normalizeVietnamese,
  sortCdCodeAsc,
} from "@/lib/utils";
import type {
  AttendanceMark,
  AttendanceMarkType,
  AttendanceMarkView,
  AuditLogEntry,
  CaddieGrade,
  ContractType,
  Employee,
  EmployeeHistoryEvent,
  EmployeeOpsQuickSnapshot,
  EmployeeViewModel,
  EmploymentStatus,
  HistoryEventType,
  LanguageSkill,
  OnboardingChecklistItem,
  OpsAlertThresholds,
  OpsCaddieSummary,
  OpsMonthlyTrendPoint,
  OpsStatisticsResult,
  OpsTeamBreakdown,
  PenaltyMode,
  PenaltyRecord,
  PenaltyRecordView,
  PenaltyStatus,
  PenaltySupplement,
  Position,
  ProfileChangeRequest,
  ProfileChangeRequestStatus,
  ProfileChangeRequestView,
  ProfileSelfUpdatePayload,
  PublicCaddieCard,
  ReportingLine,
  RoleCode,
  SessionUser,
  Team,
  UserAccount,
} from "@/types/domain";
import { createNotificationInDb } from "@/lib/notifications/repository";
import { isFeeAuditAction, type AuditLogCategory } from "@/lib/audit/categories";
import { appendSystemAlertNotification } from "@/lib/notifications/system-alerts";
import { getTodayIsoVietnam } from "@/lib/fees/period";
import { getContractExpiryStatus } from "@/lib/hr/ops-insights";
import type {
  PenaltyListFilterParams,
  PenaltyListResult,
  PenaltyStatusCounts,
} from "./repository-types";
import {
  DEFAULT_ALERT_THRESHOLDS,
  DEMO_PASSWORD,
  generateSandboxDatabase,
  SANDBOX_SCHEMA_VERSION,
  type SandboxDatabase,
} from "./seed-200";
import { writeJsonWithRotatingBackup } from "./sandbox-backup";

const STORE_DIR = path.join(process.cwd(), ".edp-sandbox-data");
const STORE_FILE = path.join(STORE_DIR, "store.json");

const globalStore = globalThis as unknown as {
  __edpSandboxDb?: SandboxDatabase;
};

const dbSnapshotStorage = new AsyncLocalStorage<SandboxDatabase>();

export function createEmptySandboxDatabase(): SandboxDatabase {
  return {
    version: SANDBOX_SCHEMA_VERSION,
    departments: [],
    teams: [],
    positions: [],
    users: [],
    employees: [],
    privateDetails: [],
    reportingLines: [],
    history: [],
    penaltyRecords: [],
    attendanceMarks: [],
    feeEntries: [],
    feePeriods: [],
    alertThresholds: { ...DEFAULT_ALERT_THRESHOLDS },
    auditLogs: [],
    competencyFrameworks: [],
    assessmentCycles: [],
    assessmentAssignments: [],
    assessmentResponses: [],
    assessmentEvidence: [],
    calibrationRecords: [],
    assessmentApprovals: [],
    assessmentAppeals: [],
    cycleUnlockLogs: [],
    idpPlans: [],
    idpGoals: [],
    idpProgressLogs: [],
    trainingCourses: [],
    courseEnrollments: [],
    trainingSessions: [],
    trainingSessionReports: [],
    onboardingChecklists: [],
    potentialAssessments: [],
    nineBoxPlacements: [],
    nineBoxAuditLogs: [],
    successionPlans: [],
    notifications: [],
    profileChangeRequests: [],
    announcements: [],
  };
}

export function runWithDbSnapshot<T>(snapshot: SandboxDatabase, fn: () => T): T {
  return dbSnapshotStorage.run(snapshot, fn);
}

function loadDb(): SandboxDatabase {
  const scoped = dbSnapshotStorage.getStore();
  if (scoped) {
    return scoped;
  }
  if (
    globalStore.__edpSandboxDb &&
    globalStore.__edpSandboxDb.version === SANDBOX_SCHEMA_VERSION
  ) {
    return globalStore.__edpSandboxDb;
  }
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw) as SandboxDatabase;
      if (
        parsed &&
        parsed.version === SANDBOX_SCHEMA_VERSION &&
        Array.isArray(parsed.employees) &&
        parsed.employees.length > 0 &&
        Array.isArray(parsed.penaltyRecords) &&
        Array.isArray(parsed.attendanceMarks) &&
        Array.isArray(parsed.competencyFrameworks) &&
        Array.isArray(parsed.assessmentCycles) &&
        Array.isArray(parsed.assessmentAssignments) &&
        Array.isArray(parsed.idpPlans) &&
        Array.isArray(parsed.idpGoals) &&
        Array.isArray(parsed.trainingCourses) &&
        Array.isArray(parsed.onboardingChecklists) &&
        Array.isArray(parsed.potentialAssessments) &&
        Array.isArray(parsed.nineBoxPlacements) &&
        Array.isArray(parsed.successionPlans) &&
        Array.isArray(parsed.notifications) &&
        Array.isArray(parsed.profileChangeRequests)
      ) {
        if (!Array.isArray(parsed.feeEntries)) parsed.feeEntries = [];
        if (!Array.isArray(parsed.feePeriods)) parsed.feePeriods = [];
        if (!Array.isArray(parsed.trainingSessions)) parsed.trainingSessions = [];
        if (!Array.isArray(parsed.trainingSessionReports)) {
          parsed.trainingSessionReports = [];
        }
        globalStore.__edpSandboxDb = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback to clean v3 seed if corrupted or older schema version
  }
  const fresh = generateSandboxDatabase();
  saveDb(fresh);
  return fresh;
}

function saveDb(db: SandboxDatabase): void {
  if (dbSnapshotStorage.getStore()) {
    return;
  }
  globalStore.__edpSandboxDb = db;
  try {
    writeJsonWithRotatingBackup(STORE_FILE, JSON.stringify(db, null, 2));
  } catch {
    // In read-only environments, keep in memory
  }
}

export { loadDb as loadSandboxDb, saveDb as saveSandboxDb };

export function resetSandboxDatabase(actor: SessionUser): void {
  if (!hasPermission(actor, "users:manage")) {
    throw new Error("FORBIDDEN");
  }
  const fresh = generateSandboxDatabase();
  fresh.auditLogs.unshift({
    id: crypto.randomUUID(),
    actorUserId: actor.id,
    actorEmailSnapshot: actor.email,
    actorRoleSnapshot: actor.roles.join(","),
    action: "RESET_SANDBOX_DATA",
    entityType: "system",
    entityId: "sandbox",
    oldData: null,
    newData: { totalCaddies: 200, schemaVersion: SANDBOX_SCHEMA_VERSION },
    reason:
      "Khôi phục dữ liệu mẫu v3.0 (GOM Trần Thị Miên, CD Master Nguyễn Hoài Nam, 200 CD & dữ liệu Phạt/Nghỉ/Đổi ca)",
    createdAt: new Date().toISOString(),
  });
  saveDb(fresh);
}

export function appendAuditLog(params: {
  actor: SessionUser | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  reason?: string | null;
}): AuditLogEntry {
  const db = loadDb();
  const entry: AuditLogEntry = {
    id: crypto.randomUUID(),
    actorUserId: params.actor?.id ?? null,
    actorEmailSnapshot: params.actor?.email ?? "system",
    actorRoleSnapshot: params.actor?.roles.join(",") ?? "system",
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId ?? null,
    oldData: params.oldData ?? null,
    newData: params.newData ?? null,
    reason: params.reason ?? null,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
  saveDb(db);
  return entry;
}

// =============================================================================
// Auth Helpers (Hỗ trợ đăng nhập bằng Mã số CD hoặc Email)
// =============================================================================
export function getSandboxUserById(id: string): UserAccount | null {
  const db = loadDb();
  return db.users.find((u) => u.id === id) ?? null;
}

export function getSandboxEmployeeCdCode(employeeId: string | null): string | null {
  if (!employeeId) return null;
  const db = loadDb();
  const emp = db.employees.find((e) => e.id === employeeId);
  return emp?.cdCode ?? null;
}

export function getSandboxEmployeeTeamId(employeeId: string | null): string | null {
  if (!employeeId) return null;
  const db = loadDb();
  const emp = db.employees.find((e) => e.id === employeeId);
  return emp?.teamId ?? null;
}

export function listDemoAccountsForLogin() {
  const db = loadDb();
  return db.users
    .filter((u) => u.isActive)
    .map((u) => {
      const emp = u.employeeId
        ? db.employees.find((e) => e.id === u.employeeId)
        : null;
      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        roles: u.roles,
        scopedTeamIds: u.scopedTeamIds,
        cdCode: emp?.cdCode ?? null,
      };
    });
}

export function authenticateSandboxUser(
  identifier: string,
  password: string
): UserAccount | null {
  const db = loadDb();
  const trimmed = identifier.trim();
  const lowered = trimmed.toLowerCase();

  let user: UserAccount | undefined;

  if (trimmed.includes("@")) {
    user = db.users.find((u) => u.email.toLowerCase() === lowered && u.isActive);
  } else {
    // Cho phép đăng nhập bằng Mã số CD (VD: "01", "1", "CD01", "03", "78", "212") hoặc mã NV
    const normCd = normalizeCdCode(trimmed);
    const matchedEmp = db.employees.find(
      (e) =>
        e.employmentStatus !== "resigned" &&
        ((normCd && e.cdCode === normCd) ||
          e.employeeCode.toLowerCase() === lowered)
    );
    if (matchedEmp) {
      user = db.users.find(
        (u) =>
          u.isActive &&
          (u.employeeId === matchedEmp.id || u.id === matchedEmp.userId)
      );
    }
  }

  if (!user) return null;
  const expected = user.passwordPlainDemo || DEMO_PASSWORD;
  if (password !== expected) return null;

  user.lastLoginAt = new Date().toISOString();
  saveDb(db);
  return user;
}

// =============================================================================
// Reference Metadata
// =============================================================================
export function getOrgMetadata(): {
  teams: Team[];
  positions: Position[];
  careerPathPositions: Position[];
} {
  const db = loadDb();
  const sortedPositions = [...db.positions].sort(
    (a, b) => a.levelOrder - b.levelOrder
  );
  return {
    teams: [...db.teams],
    positions: sortedPositions,
    // Lộ trình thăng tiến & quy hoạch cán bộ nguồn chỉ dừng đến Caddie Master (không có GOM)
    careerPathPositions: sortedPositions.filter((p) => p.isInCareerPath),
  };
}

// =============================================================================
// Portal 3 (Phase 7 — Tạm hoãn): Public Safe View (ZERO PII, ZERO internal score)
// =============================================================================
export function listPublicCaddies(): PublicCaddieCard[] {
  const db = loadDb();
  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const posMap = new Map(db.positions.map((p) => [p.id, p]));

  return db.employees
    .filter(
      (e) =>
        (e.employmentStatus === "active" || e.employmentStatus === "probation") &&
        Boolean(e.cdCode)
    )
    .sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode))
    .map((e) => {
      const team = e.teamId ? teamMap.get(e.teamId) : null;
      const pos = posMap.get(e.positionId);
      return {
        id: e.id,
        cdCode: e.cdCode as string,
        fullName: e.fullName,
        fullNameNormalized: e.fullNameNormalized,
        avatarUrl: e.avatarUrl,
        experienceYears: calculateExperienceYears(e.hireDate),
        teamCode: team?.code ?? null,
        teamName: team?.name ?? null,
        positionName: pos?.name ?? "CD",
        caddieGrade: e.caddieGrade,
        languages: e.languages,
        personalityTags: e.personalityTags,
        publicSkillStars: e.publicSkillStars,
      };
    });
}

// =============================================================================
// Internal Employee Projections with Strict RBAC + Current Month Ops Snapshot
// =============================================================================
function buildQuickOpsMapForMonth(
  db: SandboxDatabase,
  monthKey: string
): Map<string, EmployeeOpsQuickSnapshot> {
  const { fromDate, toDate } = getMonthDateRange(monthKey);
  const thresholds = db.alertThresholds || DEFAULT_ALERT_THRESHOLDS;
  const map = new Map<string, EmployeeOpsQuickSnapshot>();

  const ensure = (empId: string) => {
    let cur = map.get(empId);
    if (!cur) {
      cur = {
        penaltyCount: 0,
        totalPenaltyDays: 0,
        leaveCount: 0,
        shiftSwapCount: 0,
        swapSupportCount: 0,
        hasAlert: false,
      };
      map.set(empId, cur);
    }
    return cur;
  };

  for (const p of db.penaltyRecords) {
    if (p.isVoided) continue;
    if (p.incidentDate < fromDate || p.incidentDate > toDate) continue;
    const item = ensure(p.employeeId);
    const supplementDays = (p.supplements || []).reduce(
      (acc, s) => acc + (s.additionalPenaltyDays || 0),
      0
    );
    item.penaltyCount += 1;
    item.totalPenaltyDays = Number(
      (item.totalPenaltyDays + p.penaltyDays + supplementDays).toFixed(1)
    );
  }

  for (const m of db.attendanceMarks) {
    if (m.isVoided) continue;
    if (m.markDate < fromDate || m.markDate > toDate) continue;
    const item = ensure(m.employeeId);
    if (m.markType === "leave") {
      item.leaveCount += 1;
    } else if (m.markType === "shift_swap") {
      item.shiftSwapCount += 1;
      if (m.swapPartnerEmployeeId) {
        const partner = ensure(m.swapPartnerEmployeeId);
        partner.swapSupportCount += 1;
      }
    }
  }

  for (const item of map.values()) {
    item.hasAlert =
      item.penaltyCount >= thresholds.penaltyCountPerMonth ||
      item.totalPenaltyDays >= thresholds.penaltyDaysPerMonth ||
      item.leaveCount >= thresholds.leaveCountPerMonth ||
      item.shiftSwapCount >= thresholds.shiftSwapCountPerMonth;
  }

  return map;
}

function toViewModel(
  db: SandboxDatabase,
  user: SessionUser,
  emp: Employee,
  opsMap?: Map<string, EmployeeOpsQuickSnapshot>
): EmployeeViewModel {
  const team = emp.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  const pos = db.positions.find((p) => p.id === emp.positionId);
  const primaryLine = db.reportingLines.find(
    (rl) => rl.employeeId === emp.id && rl.isPrimary && !rl.effectiveTo
  );
  const manager = primaryLine
    ? db.employees.find((m) => m.id === primaryLine.managerEmployeeId)
    : null;

  const allowScore = canViewTotalScore(user, emp);
  const allowPii = canViewPii(user, emp);
  const rawPii = db.privateDetails.find((p) => p.employeeId === emp.id) ?? null;

  const { publicSkillRating, ...rest } = emp;
  const quickOps =
    opsMap && canReadOpsForEmployee(user, emp)
      ? opsMap.get(emp.id) ?? {
          penaltyCount: 0,
          totalPenaltyDays: 0,
          leaveCount: 0,
          shiftSwapCount: 0,
          swapSupportCount: 0,
          hasAlert: false,
        }
      : undefined;

  return {
    ...rest,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    positionCode: pos?.code ?? "CADDIE_C",
    positionName: pos?.name ?? "CD",
    directManagerId: manager?.id ?? null,
    directManagerCdCode: manager?.cdCode ?? null,
    directManagerName: manager?.fullName ?? null,
    experienceYears: calculateExperienceYears(emp.hireDate),
    edpTotalScore: allowScore ? publicSkillRating : null,
    canViewTotalScore: allowScore,
    canViewPii: allowPii,
    canEdit: canEditEmployee(user, emp),
    canRecordOps: canWriteOpsForEmployee(user, emp),
    privateDetails: sanitizePrivateDetailsForUser(user, emp, rawPii),
    currentMonthOps: quickOps,
  };
}

export interface EmployeeFilterParams {
  search?: string;
  teamId?: string;
  contractType?: ContractType | "all";
  caddieGrade?: CaddieGrade | "all";
  status?: EmploymentStatus | "all";
  onlyCaddies?: boolean;
}

export function listEmployeesForUser(
  user: SessionUser,
  filters: EmployeeFilterParams = {}
): EmployeeViewModel[] {
  const db = loadDb();
  const rawSearch = filters.search?.trim() || "";
  const opsMap = buildQuickOpsMapForMonth(db, getCurrentMonthKey());

  const matched: Array<{ emp: Employee; rank: number }> = [];
  for (const emp of db.employees) {
    if (!canViewEmployee(user, emp)) continue;
    if (filters.onlyCaddies && !emp.cdCode) continue;
    if (filters.teamId && filters.teamId !== "all" && emp.teamId !== filters.teamId) {
      continue;
    }
    if (
      filters.contractType &&
      filters.contractType !== "all" &&
      emp.contractType !== filters.contractType
    ) {
      continue;
    }
    if (
      filters.caddieGrade &&
      filters.caddieGrade !== "all" &&
      emp.caddieGrade !== filters.caddieGrade
    ) {
      continue;
    }
    if (
      filters.status &&
      filters.status !== "all" &&
      emp.employmentStatus !== filters.status
    ) {
      continue;
    }
    const rank = rawSearch
      ? getCdNameSearchRank(
          { cdCode: emp.cdCode, fullNameNormalized: emp.fullNameNormalized },
          rawSearch
        )
      : 0;
    if (rank === null) continue;
    matched.push({ emp, rank });
  }

  matched.sort((a, b) => {
    if (rawSearch && a.rank !== b.rank) {
      return a.rank - b.rank;
    }
    const cdCmp = sortCdCodeAsc(a.emp.cdCode, b.emp.cdCode);
    if (cdCmp !== 0) return cdCmp;
    return a.emp.fullName.localeCompare(b.emp.fullName, "vi");
  });

  return matched.map(({ emp }) => toViewModel(db, user, emp, opsMap));
}

export function getEmployeeDetailForUser(
  user: SessionUser,
  employeeId: string
): {
  employee: EmployeeViewModel;
  history: EmployeeHistoryEvent[];
  reportingLines: Array<ReportingLine & { managerName: string; managerCode: string }>;
  directReportsCount: number;
} | null {
  const db = loadDb();
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) return null;
  if (!canViewEmployee(user, emp)) return null;

  const history = db.history
    .filter((h) => h.employeeId === emp.id)
    .sort((a, b) => compareIsoDesc(a.eventDate, b.eventDate) || compareIsoDesc(a.createdAt, b.createdAt));

  const lines = db.reportingLines
    .filter((rl) => rl.employeeId === emp.id && !rl.effectiveTo)
    .map((rl) => {
      const mgr = db.employees.find((m) => m.id === rl.managerEmployeeId);
      return {
        ...rl,
        managerName: mgr?.fullName ?? "Chưa phân công",
        managerCode: mgr?.cdCode ? `CD ${mgr.cdCode}` : mgr?.employeeCode ?? "",
      };
    });

  const directReportsCount = db.reportingLines.filter(
    (rl) => rl.managerEmployeeId === emp.id && !rl.effectiveTo
  ).length;

  const opsMap = buildQuickOpsMapForMonth(db, getCurrentMonthKey());

  return {
    employee: toViewModel(db, user, emp, opsMap),
    history,
    reportingLines: lines,
    directReportsCount,
  };
}

export interface UpsertEmployeeInput {
  employeeCode?: string;
  cdCode?: string | null;
  fullName: string;
  avatarUrl?: string | null;
  hireDate: string;
  teamId: string | null;
  positionId: string;
  contractType: ContractType;
  contractEndDate?: string | null;
  contractLabel?: string | null;
  caddieGrade: CaddieGrade | null;
  employmentStatus: EmploymentStatus;
  educationLevel?: string | null;
  languages?: LanguageSkill[];
  personalityTags?: string[];
  isPublicListed?: boolean;
  privateDetails?: {
    dateOfBirth?: string | null;
    gender?: string | null;
    phone?: string | null;
    personalEmail?: string | null;
    nationalIdMasked?: string | null;
    address?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    adminNotes?: string | null;
  };
}

export function createEmployeeForUser(
  user: SessionUser,
  input: UpsertEmployeeInput
): EmployeeViewModel {
  if (!canCreateEmployee(user)) {
    throw new Error("Bạn không có quyền tạo mới hồ sơ nhân sự.");
  }
  const db = loadDb();
  const normCd = normalizeCdCode(input.cdCode);
  const rawEmpCode = input.employeeCode?.trim().toUpperCase();
  const code =
    rawEmpCode ||
    (normCd ? `CD${normCd}` : `NV${Date.now().toString().slice(-5)}`);

  if (db.employees.some((e) => e.employeeCode.toUpperCase() === code)) {
    throw new Error(`Mã nhân viên ${code} đã tồn tại trong hệ thống.`);
  }
  // Chỉ kiểm tra trùng Mã số CD trong nhóm CHƯA nghỉ việc để hỗ trợ tái sử dụng mã số an toàn
  if (
    normCd &&
    input.employmentStatus !== "resigned" &&
    db.employees.some(
      (e) => e.employmentStatus !== "resigned" && e.cdCode === normCd
    )
  ) {
    throw new Error(
      `Mã số CD ${normCd} đang được gán cho một CD khác còn làm việc.`
    );
  }

  const now = new Date().toISOString();
  const newId = crypto.randomUUID();
  const deptId = db.departments[0]?.id || "dept-caddie-ops";

  const emp: Employee = {
    id: newId,
    userId: null,
    employeeCode: code,
    cdCode: normCd,
    fullName: input.fullName.trim(),
    fullNameNormalized: normalizeVietnamese(input.fullName),
    avatarUrl: input.avatarUrl ?? null,
    hireDate: input.hireDate,
    departmentId: deptId,
    teamId: input.teamId,
    positionId: input.positionId,
    contractType: input.contractType,
    contractEndDate: input.contractEndDate || null,
    contractLabel: input.contractLabel?.trim() || null,
    caddieGrade: input.caddieGrade,
    employmentStatus: input.employmentStatus,
    educationLevel: input.educationLevel?.trim() || null,
    languages: input.languages?.length
      ? input.languages
      : [{ code: "vi", label: "Tiếng Việt", level: "Bản ngữ" }],
    personalityTags: input.personalityTags || [],
    certificatesSummary: [],
    publicSkillRating: null,
    publicSkillStars: null,
    isPublicListed: input.isPublicListed ?? false,
    createdAt: now,
    updatedAt: now,
  };

  db.employees.push(emp);

  db.privateDetails.push({
    employeeId: newId,
    dateOfBirth: input.privateDetails?.dateOfBirth || null,
    gender: input.privateDetails?.gender || null,
    phone: input.privateDetails?.phone || null,
    personalEmail: input.privateDetails?.personalEmail || null,
    nationalIdMasked: input.privateDetails?.nationalIdMasked || null,
    address: input.privateDetails?.address || null,
    emergencyContactName: input.privateDetails?.emergencyContactName || null,
    emergencyContactPhone: input.privateDetails?.emergencyContactPhone || null,
    adminNotes: input.privateDetails?.adminNotes || null,
    updatedBy: user.id,
    updatedAt: now,
  });

  if (emp.teamId) {
    const team = db.teams.find((t) => t.id === emp.teamId);
    if (team?.leadEmployeeId && team.leadEmployeeId !== emp.id) {
      db.reportingLines.push({
        id: crypto.randomUUID(),
        employeeId: emp.id,
        managerEmployeeId: team.leadEmployeeId,
        relationshipType: "direct_supervisor",
        isPrimary: true,
        effectiveFrom: emp.hireDate,
        effectiveTo: null,
      });
    }
  }

  db.history.unshift({
    id: crypto.randomUUID(),
    employeeId: emp.id,
    eventType: "hire",
    eventDate: emp.hireDate,
    title: "Tạo mới hồ sơ nhân sự CD",
    description: `Tiếp nhận ${emp.cdCode ? `Mã số CD ${emp.cdCode} — ` : ""}${emp.fullName} (${emp.contractType === "full_time" ? "Full-time" : "Part-time"})`,
    oldValue: null,
    newValue: {
      cdCode: emp.cdCode,
      teamId: emp.teamId,
      positionId: emp.positionId,
      caddieGrade: emp.caddieGrade,
      contractType: emp.contractType,
    },
    recordedBy: user.id,
    recordedByName: user.fullName,
    createdAt: now,
  });

  saveDb(db);

  appendAuditLog({
    actor: user,
    action: "CREATE_EMPLOYEE",
    entityType: "employee",
    entityId: emp.id,
    oldData: null,
    newData: {
      cdCode: emp.cdCode,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      teamId: emp.teamId,
    },
    reason: "Tạo mới hồ sơ nhân sự CD",
  });

  if (emp.cdCode || emp.employmentStatus === "probation") {
    ensureDefaultOnboardingItemsInDb(db, emp, user, now);
    saveDb(db);
  }

  return toViewModel(db, user, emp);
}

export function ensureDefaultOnboardingItemsInDb(
  db: SandboxDatabase,
  emp: Employee,
  actor: SessionUser,
  now = new Date().toISOString()
): OnboardingChecklistItem[] {
  const dueBase = new Date(`${emp.hireDate}T00:00:00.000Z`);
  const plusDays = (days: number) =>
    new Date(dueBase.getTime() + days * 86400000).toISOString().slice(0, 10);

  const templates: Array<{
    itemKey: string;
    title: string;
    category: OnboardingChecklistItem["category"];
    linkedCourseId: string | null;
    linkedMilestone: OnboardingChecklistItem["linkedMilestone"];
    dueDays: number;
    completed: boolean;
    note: string | null;
  }> = [
    {
      itemKey: "cd_code",
      title: `Đăng ký & cấp phát Mã số CD (${emp.cdCode ?? "Chờ cấp"})`,
      category: "cd_code",
      linkedCourseId: null,
      linkedMilestone: "M1_ORIENTATION",
      dueDays: 3,
      completed: Boolean(emp.cdCode),
      note: emp.cdCode ? `Đã cấp Mã số CD ${emp.cdCode}` : null,
    },
    {
      itemKey: "uniform",
      title: "Cấp phát đồng phục, thẻ tên & bộ dụng cụ cơ bản",
      category: "uniform",
      linkedCourseId: null,
      linkedMilestone: "M1_ORIENTATION",
      dueDays: 5,
      completed: false,
      note: null,
    },
    {
      itemKey: "safety",
      title: "Hoàn thành khóa Hội nhập & An toàn xe điện",
      category: "safety",
      linkedCourseId: "crs-m3-cart",
      linkedMilestone: "M3_CART_SAFETY",
      dueDays: 14,
      completed: false,
      note: null,
    },
    {
      itemKey: "mentor",
      title: "Gán Trainer / CD Hạng A kèm cặp thực địa",
      category: "mentor",
      linkedCourseId: null,
      linkedMilestone: "M2_GOLF_BASICS",
      dueDays: 7,
      completed: false,
      note: null,
    },
    {
      itemKey: "assessment_30d",
      title: "Đánh giá nhập môn 30 ngày & Thực địa 18 hố",
      category: "assessment_30d",
      linkedCourseId: "crs-m4-field",
      linkedMilestone: "M4_FIELD_PRACTICE",
      dueDays: 30,
      completed: false,
      note: null,
    },
  ];

  const created: OnboardingChecklistItem[] = [];
  for (const tpl of templates) {
    if (
      db.onboardingChecklists.some(
        (existing) =>
          existing.employeeId === emp.id && existing.itemKey === tpl.itemKey
      )
    ) {
      continue;
    }
    const item: OnboardingChecklistItem = {
      id: crypto.randomUUID(),
      employeeId: emp.id,
      itemKey: tpl.itemKey,
      title: tpl.title,
      category: tpl.category,
      linkedCourseId: tpl.linkedCourseId,
      linkedMilestone: tpl.linkedMilestone,
      dueDate: plusDays(tpl.dueDays),
      status: tpl.completed ? "completed" : "pending",
      completedBy: tpl.completed ? actor.id : null,
      completedByName: tpl.completed ? actor.fullName : null,
      completedAt: tpl.completed ? now : null,
      note: tpl.note,
      createdAt: now,
      updatedAt: now,
    };
    db.onboardingChecklists.push(item);
    created.push(item);
  }
  return created;
}

export function updateEmployeeForUser(
  user: SessionUser,
  employeeId: string,
  input: Partial<UpsertEmployeeInput>,
  changeReason?: string
): EmployeeViewModel {
  const db = loadDb();
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ nhân viên.");
  if (!canEditEmployee(user, emp)) {
    throw new Error(
      "Bạn không có quyền chỉnh sửa hồ sơ này (hoặc vi phạm nguyên tắc không tự sửa hồ sơ bản thân)."
    );
  }

  const isFullHrAdmin = user.roles.some(
    (r) => r === "system_admin" || r === "gom" || r === "caddy_master"
  );
  if (!isFullHrAdmin) {
    const blockedFields: string[] = [];
    if (
      input.employeeCode !== undefined &&
      input.employeeCode.trim().toUpperCase() !== emp.employeeCode
    ) {
      blockedFields.push("Mã nhân viên");
    }
    if (
      input.cdCode !== undefined &&
      normalizeCdCode(input.cdCode) !== emp.cdCode
    ) {
      blockedFields.push("Mã số CD");
    }
    if (input.teamId !== undefined && input.teamId !== emp.teamId) {
      blockedFields.push("Tổ / Đội");
    }
    if (input.positionId !== undefined && input.positionId !== emp.positionId) {
      blockedFields.push("Vị trí / Chức danh");
    }
    if (
      input.caddieGrade !== undefined &&
      input.caddieGrade !== emp.caddieGrade
    ) {
      blockedFields.push("Hạng Caddie");
    }
    if (
      input.contractType !== undefined &&
      input.contractType !== emp.contractType
    ) {
      blockedFields.push("Loại hợp đồng");
    }
    if (
      (input.contractEndDate !== undefined &&
        (input.contractEndDate || null) !== (emp.contractEndDate ?? null)) ||
      (input.contractLabel !== undefined &&
        (input.contractLabel?.trim() || null) !== (emp.contractLabel ?? null))
    ) {
      blockedFields.push("Thông tin hợp đồng");
    }
    if (
      input.employmentStatus !== undefined &&
      input.employmentStatus !== emp.employmentStatus
    ) {
      blockedFields.push("Trạng thái làm việc");
    }
    if (input.hireDate !== undefined && input.hireDate !== emp.hireDate) {
      blockedFields.push("Ngày vào làm");
    }
    if (
      input.isPublicListed !== undefined &&
      input.isPublicListed !== emp.isPublicListed
    ) {
      blockedFields.push("Hiển thị công khai");
    }
    if (input.privateDetails && Object.keys(input.privateDetails).length > 0) {
      blockedFields.push("Thông tin cá nhân (PII)");
    }
    if (blockedFields.length > 0) {
      throw new Error(
        `FORBIDDEN: Bạn không có quyền thay đổi các trường quản trị: ${blockedFields.join(", ")}.`
      );
    }
  }

  if (input.avatarUrl !== undefined && input.avatarUrl !== null) {
    const trimmedAvatar = input.avatarUrl.trim();
    const isValidHttps =
      trimmedAvatar.startsWith("https://") &&
      (() => {
        try {
          new URL(trimmedAvatar);
          return true;
        } catch {
          return false;
        }
      })();
    const isValidSandboxDataImage = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(
      trimmedAvatar
    );
    const isValidLocalAvatarUrl =
      /^\/api\/avatars\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)(\?v=[0-9]+)?$/.test(
        trimmedAvatar
      );
    if (
      trimmedAvatar &&
      !isValidHttps &&
      !isValidSandboxDataImage &&
      !isValidLocalAvatarUrl
    ) {
      throw new Error(
        "Đường dẫn ảnh chân dung không hợp lệ (chỉ chấp nhận HTTPS, đường dẫn /api/avatars hợp lệ hoặc ảnh JPG/PNG/WebP hợp lệ)."
      );
    }
  }

  const nextCode = input.employeeCode
    ? input.employeeCode.trim().toUpperCase()
    : emp.employeeCode;
  const nextCdCode =
    input.cdCode !== undefined ? normalizeCdCode(input.cdCode) : emp.cdCode;
  const nextStatus = input.employmentStatus ?? emp.employmentStatus;

  if (
    nextCode !== emp.employeeCode &&
    db.employees.some(
      (e) => e.id !== emp.id && e.employeeCode.toUpperCase() === nextCode
    )
  ) {
    throw new Error(`Mã nhân viên ${nextCode} đã tồn tại.`);
  }
  if (
    nextCdCode &&
    nextStatus !== "resigned" &&
    db.employees.some(
      (e) =>
        e.id !== emp.id &&
        e.employmentStatus !== "resigned" &&
        e.cdCode === nextCdCode
    )
  ) {
    throw new Error(
      `Mã số CD ${nextCdCode} đang thuộc về một nhân viên khác còn làm việc.`
    );
  }

  const beforeSnapshot = {
    employeeCode: emp.employeeCode,
    cdCode: emp.cdCode,
    fullName: emp.fullName,
    teamId: emp.teamId,
    positionId: emp.positionId,
    caddieGrade: emp.caddieGrade,
    contractType: emp.contractType,
    employmentStatus: emp.employmentStatus,
  };

  const now = new Date().toISOString();
  const today = getTodayIsoLocal();

  const pushHistory = (
    eventType: HistoryEventType,
    title: string,
    oldVal: Record<string, unknown>,
    newVal: Record<string, unknown>
  ) => {
    db.history.unshift({
      id: crypto.randomUUID(),
      employeeId: emp.id,
      eventType,
      eventDate: today,
      title,
      description: changeReason || null,
      oldValue: oldVal,
      newValue: newVal,
      recordedBy: user.id,
      recordedByName: user.fullName,
      createdAt: now,
    });
  };

  if (nextCdCode !== emp.cdCode) {
    pushHistory(
      "cd_code_change",
      `Thay đổi Mã số CD: ${emp.cdCode ?? "Trống"} → ${nextCdCode ?? "Trống"}`,
      { cdCode: emp.cdCode },
      { cdCode: nextCdCode }
    );
  }

  if (input.teamId !== undefined && input.teamId !== emp.teamId) {
    const oldTeam = db.teams.find((t) => t.id === emp.teamId)?.name || "Chưa gán";
    const newTeam = db.teams.find((t) => t.id === input.teamId)?.name || "Chưa gán";
    pushHistory(
      "team_change",
      `Điều chuyển tổ: ${oldTeam} → ${newTeam}`,
      { teamId: emp.teamId, teamName: oldTeam },
      { teamId: input.teamId, teamName: newTeam }
    );
    emp.teamId = input.teamId;

    db.reportingLines.forEach((rl) => {
      if (rl.employeeId === emp.id && rl.isPrimary && !rl.effectiveTo) {
        rl.effectiveTo = today;
      }
    });
    const newTeamObj = db.teams.find((t) => t.id === input.teamId);
    if (newTeamObj?.leadEmployeeId && newTeamObj.leadEmployeeId !== emp.id) {
      db.reportingLines.push({
        id: crypto.randomUUID(),
        employeeId: emp.id,
        managerEmployeeId: newTeamObj.leadEmployeeId,
        relationshipType: "direct_supervisor",
        isPrimary: true,
        effectiveFrom: today,
        effectiveTo: null,
      });
    }
  }

  if (input.positionId !== undefined && input.positionId !== emp.positionId) {
    const oldPos = db.positions.find((p) => p.id === emp.positionId)?.name || emp.positionId;
    const newPos = db.positions.find((p) => p.id === input.positionId)?.name || input.positionId;
    pushHistory(
      "position_change",
      `Thay đổi vị trí: ${oldPos} → ${newPos}`,
      { positionId: emp.positionId, positionName: oldPos },
      { positionId: input.positionId, positionName: newPos }
    );
    emp.positionId = input.positionId;
  }

  if (input.caddieGrade !== undefined && input.caddieGrade !== emp.caddieGrade) {
    pushHistory(
      "grade_change",
      `Thay đổi hạng CD: ${emp.caddieGrade ?? "—"} → ${input.caddieGrade ?? "—"}`,
      { caddieGrade: emp.caddieGrade },
      { caddieGrade: input.caddieGrade }
    );
    emp.caddieGrade = input.caddieGrade;
  }

  if (input.contractType !== undefined && input.contractType !== emp.contractType) {
    pushHistory(
      "contract_change",
      `Chuyển hình thức: ${emp.contractType === "full_time" ? "Full-time" : "Part-time"} → ${input.contractType === "full_time" ? "Full-time" : "Part-time"}`,
      { contractType: emp.contractType },
      { contractType: input.contractType }
    );
    emp.contractType = input.contractType;
  }

  const nextContractEnd =
    input.contractEndDate !== undefined
      ? input.contractEndDate || null
      : emp.contractEndDate ?? null;
  const nextContractLabel =
    input.contractLabel !== undefined
      ? input.contractLabel?.trim() || null
      : emp.contractLabel ?? null;
  if (
    (input.contractEndDate !== undefined && nextContractEnd !== (emp.contractEndDate ?? null)) ||
    (input.contractLabel !== undefined && nextContractLabel !== (emp.contractLabel ?? null))
  ) {
    pushHistory(
      "contract_change",
      `Cập nhật hợp đồng: ${nextContractLabel || "Hợp đồng"}${nextContractEnd ? ` (hết hạn ${nextContractEnd})` : ""}`,
      {
        contractLabel: emp.contractLabel ?? null,
        contractEndDate: emp.contractEndDate ?? null,
      },
      {
        contractLabel: nextContractLabel,
        contractEndDate: nextContractEnd,
      }
    );
    emp.contractEndDate = nextContractEnd;
    emp.contractLabel = nextContractLabel;
  }

  if (input.employmentStatus !== undefined && input.employmentStatus !== emp.employmentStatus) {
    pushHistory(
      "status_change",
      `Cập nhật trạng thái: ${emp.employmentStatus} → ${input.employmentStatus}`,
      { employmentStatus: emp.employmentStatus },
      { employmentStatus: input.employmentStatus }
    );
    emp.employmentStatus = input.employmentStatus;
  }

  emp.employeeCode = nextCode;
  emp.cdCode = nextCdCode;
  if (input.fullName !== undefined) {
    emp.fullName = input.fullName.trim();
    emp.fullNameNormalized = normalizeVietnamese(emp.fullName);
  }
  if (input.avatarUrl !== undefined) emp.avatarUrl = input.avatarUrl;
  if (input.hireDate !== undefined) emp.hireDate = input.hireDate;
  if (input.educationLevel !== undefined) emp.educationLevel = input.educationLevel;
  if (input.languages !== undefined) emp.languages = input.languages;
  if (input.personalityTags !== undefined) emp.personalityTags = input.personalityTags;
  if (input.isPublicListed !== undefined) emp.isPublicListed = input.isPublicListed;
  emp.updatedAt = now;

  if (input.privateDetails && canEditPii(user)) {
    let pii = db.privateDetails.find((p) => p.employeeId === emp.id);
    if (!pii) {
      pii = {
        employeeId: emp.id,
        dateOfBirth: null,
        gender: null,
        phone: null,
        personalEmail: null,
        nationalIdMasked: null,
        address: null,
        emergencyContactName: null,
        emergencyContactPhone: null,
        adminNotes: null,
        updatedBy: user.id,
        updatedAt: now,
      };
      db.privateDetails.push(pii);
    }
    Object.assign(pii, input.privateDetails, { updatedBy: user.id, updatedAt: now });
  }

  saveDb(db);

  appendAuditLog({
    actor: user,
    action: "UPDATE_EMPLOYEE",
    entityType: "employee",
    entityId: emp.id,
    oldData: beforeSnapshot,
    newData: {
      employeeCode: emp.employeeCode,
      cdCode: emp.cdCode,
      fullName: emp.fullName,
      teamId: emp.teamId,
      positionId: emp.positionId,
      caddieGrade: emp.caddieGrade,
      contractType: emp.contractType,
      employmentStatus: emp.employmentStatus,
    },
    reason: changeReason || "Cập nhật thông tin hồ sơ nhân sự",
  });

  return toViewModel(db, user, emp);
}

export function addEmployeeHistoryEventForUser(
  user: SessionUser,
  employeeId: string,
  payload: {
    eventType: HistoryEventType;
    eventDate: string;
    title: string;
    description?: string;
  }
): EmployeeHistoryEvent {
  const db = loadDb();
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ nhân sự.");
  if (!hasPermission(user, "employee_history:write") || !canViewEmployee(user, emp)) {
    throw new Error("Bạn không có quyền ghi nhận sự kiện lịch sử cho nhân viên này.");
  }

  const event: EmployeeHistoryEvent = {
    id: crypto.randomUUID(),
    employeeId: emp.id,
    eventType: payload.eventType,
    eventDate: payload.eventDate,
    title: payload.title.trim(),
    description: payload.description?.trim() || null,
    oldValue: null,
    newValue: null,
    recordedBy: user.id,
    recordedByName: user.fullName,
    createdAt: new Date().toISOString(),
  };

  db.history.unshift(event);
  saveDb(db);

  appendAuditLog({
    actor: user,
    action: "ADD_EMPLOYEE_HISTORY",
    entityType: "employee_history",
    entityId: event.id,
    oldData: null,
    newData: { employeeId: emp.id, cdCode: emp.cdCode, eventType: event.eventType, title: event.title },
    reason: payload.description || null,
  });

  return event;
}

// =============================================================================
// Phase 2: Ghi nhận Phạt, Đánh dấu Xin nghỉ & Xin đổi ca + Thống kê Thời gian
// =============================================================================
function getEffectivePenaltyDays(record: PenaltyRecord): number {
  const extra = (record.supplements || []).reduce(
    (sum, s) => sum + (Number(s.additionalPenaltyDays) || 0),
    0
  );
  return Number((record.penaltyDays + extra).toFixed(1));
}

function toPenaltyView(
  db: SandboxDatabase,
  user: SessionUser,
  record: PenaltyRecord
): PenaltyRecordView {
  const emp = db.employees.find((e) => e.id === record.employeeId);
  const team = emp?.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  return {
    ...record,
    penaltyMode: record.penaltyMode ?? "days",
    customHandling: record.customHandling ?? null,
    violationStatus: normalizePenaltyStatus(record.violationStatus),
    supplements: record.supplements ?? [],
    effectivePenaltyDays: getEffectivePenaltyDays(record),
    employeeName: emp?.fullName ?? "Không xác định",
    employeeCdCode: emp?.cdCode ?? record.cdCodeSnapshot,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    canVoid:
      !record.isVoided &&
      Boolean(emp && canVoidOpsRecord(user, record, emp)),
    canSupplement:
      !record.isVoided &&
      Boolean(emp && canWriteOpsForEmployee(user, emp)),
  };
}

function toAttendanceMarkView(
  db: SandboxDatabase,
  user: SessionUser,
  mark: AttendanceMark
): AttendanceMarkView {
  const emp = db.employees.find((e) => e.id === mark.employeeId);
  const team = emp?.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;
  const partner = mark.swapPartnerEmployeeId
    ? db.employees.find((e) => e.id === mark.swapPartnerEmployeeId)
    : null;
  return {
    ...mark,
    employeeName: emp?.fullName ?? "Không xác định",
    employeeCdCode: emp?.cdCode ?? mark.cdCodeSnapshot,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    swapPartnerName: partner?.fullName ?? null,
    swapPartnerCdCode: partner?.cdCode ?? mark.swapPartnerCdCodeSnapshot,
    canVoid:
      !mark.isVoided &&
      Boolean(emp && canVoidOpsRecord(user, mark, emp)),
  };
}

export function recordPenaltyForUser(
  user: SessionUser,
  input: {
    employeeId: string;
    incidentDate: string;
    violationContent: string;
    penaltyMode?: PenaltyMode;
    penaltyDays?: number;
    customHandling?: string | null;
    violationStatus?: PenaltyStatus;
    notes?: string | null;
    clientRequestId?: string | null;
  }
): PenaltyRecordView {
  const db = loadDb();
  const emp = db.employees.find((e) => e.id === input.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ CD.");
  if (!canWriteOpsForEmployee(user, emp)) {
    throw new Error(
      "Bạn không có quyền ghi nhận phạt cho CD này (chỉ Tổ trưởng đúng tổ, Caddie Assistant, CD Master hoặc GOM)."
    );
  }

  const normalizedClientRequestId = input.clientRequestId?.trim() || null;
  if (normalizedClientRequestId) {
    const existing = db.penaltyRecords.find(
      (p) =>
        p.clientRequestId === normalizedClientRequestId &&
        p.employeeId === emp.id
    );
    if (existing) {
      return toPenaltyView(db, user, existing);
    }
  }

  const content = input.violationContent.trim();
  if (content.length < 3) {
    throw new Error("Nội dung lỗi tối thiểu 3 ký tự.");
  }

  const penaltyMode: PenaltyMode = input.penaltyMode === "custom" ? "custom" : "days";
  const customHandling = input.customHandling?.trim() || null;
  const rawDays = Number(input.penaltyDays ?? 0);

  if (penaltyMode === "custom" && (!customHandling || customHandling.length < 3)) {
    throw new Error("Vui lòng nhập hình thức xử lý phạt thủ công (tối thiểu 3 ký tự).");
  }
  if (!Number.isFinite(rawDays) || rawDays < 0 || rawDays > 365) {
    throw new Error("Số ngày bị phạt không hợp lệ (từ 0 đến 365 ngày).");
  }

  const now = new Date().toISOString();
  const record: PenaltyRecord = {
    id: crypto.randomUUID(),
    employeeId: emp.id,
    cdCodeSnapshot: emp.cdCode,
    incidentDate: input.incidentDate,
    violationContent: content,
    penaltyMode,
    penaltyDays: Math.round(rawDays * 10) / 10,
    customHandling,
    violationStatus: normalizePenaltyStatus(input.violationStatus),
    supplements: [],
    notes: input.notes?.trim() || null,
    recordedBy: user.id,
    recordedByName: (user.fullName || user.email || "Hệ thống").trim().slice(0, 150),
    recordedByRole: user.primaryRole,
    isVoided: false,
    voidReason: null,
    voidedBy: null,
    voidedAt: null,
    clientRequestId: normalizedClientRequestId,
    createdAt: now,
    updatedAt: now,
  };

  db.penaltyRecords.unshift(record);
  if (emp.userId && emp.userId !== user.id) {
    const handlingText =
      penaltyMode === "custom"
        ? `Xử lý: ${customHandling}`
        : `Phạt ${record.penaltyDays} ngày`;
    appendSystemAlertNotification(db, {
      recipientUserId: emp.userId,
      actorUserId: user.id,
      severity: "urgent",
      title: "Thông báo ghi nhận vi phạm / phạt",
      message: `Ngày ${record.incidentDate} · ${handlingText}. Nội dung: ${record.violationContent}`,
      linkUrl: "/my-profile?tab=ops",
      entityType: "penalty_record",
      entityId: record.id,
      dedupeKey: `penalty-new:${record.id}`,
    });
  }
  saveDb(db);

  appendAuditLog({
    actor: user,
    action: "RECORD_PENALTY",
    entityType: "penalty_record",
    entityId: record.id,
    oldData: null,
    newData: {
      employeeId: emp.id,
      cdCode: emp.cdCode,
      employeeName: emp.fullName,
      incidentDate: record.incidentDate,
      violationContent: record.violationContent,
      penaltyMode: record.penaltyMode,
      penaltyDays: record.penaltyDays,
      customHandling: record.customHandling,
      violationStatus: record.violationStatus,
    },
    reason:
      penaltyMode === "custom"
        ? `Ghi nhận phạt CD ${emp.cdCode ?? emp.employeeCode} (Khác: ${customHandling}): ${record.violationContent}`
        : `Ghi nhận phạt CD ${emp.cdCode ?? emp.employeeCode} (${record.penaltyDays} ngày): ${record.violationContent}`,
  });

  return toPenaltyView(db, user, record);
}

export function updatePenaltyStatusForUser(
  user: SessionUser,
  penaltyId: string,
  violationStatus: PenaltyStatus
): PenaltyRecordView {
  const db = loadDb();
  const record = db.penaltyRecords.find((p) => p.id === penaltyId);
  if (!record) throw new Error("Không tìm thấy phiếu phạt.");
  if (record.isVoided) {
    throw new Error("Không thể cập nhật trạng thái cho phiếu phạt đã hủy.");
  }
  const emp = db.employees.find((e) => e.id === record.employeeId);
  if (!emp || !canWriteOpsForEmployee(user, emp)) {
    throw new Error("Bạn không có quyền cập nhật trạng thái phiếu phạt này.");
  }

  const nextStatus = normalizePenaltyStatus(violationStatus);
  const prevStatus = normalizePenaltyStatus(record.violationStatus);
  if (prevStatus === nextStatus) {
    return toPenaltyView(db, user, record);
  }

  const now = new Date().toISOString();
  record.violationStatus = nextStatus;
  record.updatedAt = now;
  saveDb(db);

  appendAuditLog({
    actor: user,
    action: "UPDATE_PENALTY_STATUS",
    entityType: "penalty_record",
    entityId: record.id,
    oldData: { violationStatus: prevStatus },
    newData: { violationStatus: nextStatus },
    reason: `Đổi trạng thái lỗi CD ${emp.cdCode ?? emp.employeeCode}: ${PENALTY_STATUS_META[prevStatus].label} → ${PENALTY_STATUS_META[nextStatus].label}`,
  });

  return toPenaltyView(db, user, record);
}

export function listPenaltiesForUser(
  user: SessionUser,
  filters: PenaltyListFilterParams = {}
): PenaltyListResult {
  const db = loadDb();

  let fromDate: string | null = null;
  let toDate: string | null = null;

  if (filters.fromDate && filters.toDate) {
    fromDate =
      filters.fromDate <= filters.toDate ? filters.fromDate : filters.toDate;
    toDate =
      filters.fromDate <= filters.toDate ? filters.toDate : filters.fromDate;
  } else if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    const range = getMonthDateRange(filters.month);
    fromDate = range.fromDate;
    toDate = range.toDate;
  } else {
    fromDate = filters.fromDate || null;
    toDate = filters.toDate || null;
  }

  const empById = new Map(db.employees.map((e) => [e.id, e]));
  const rawSearch = filters.search?.trim() || "";
  const statusFilter = filters.status && filters.status !== "all" ? filters.status : "all";

  const scopedBeforeStatus: Array<{ view: PenaltyRecordView; rank: number }> = [];
  for (const p of db.penaltyRecords) {
    if (!filters.includeVoided && p.isVoided) continue;
    const emp = empById.get(p.employeeId);
    if (!emp || !canReadOpsForEmployee(user, emp)) continue;
    if (filters.employeeId && p.employeeId !== filters.employeeId) continue;
    if (
      filters.teamId &&
      filters.teamId !== "all" &&
      emp.teamId !== filters.teamId
    ) {
      continue;
    }
    if (fromDate && p.incidentDate < fromDate) continue;
    if (toDate && p.incidentDate > toDate) continue;

    let rank = 0;
    if (rawSearch) {
      const r1 = getCdNameSearchRank(
        {
          cdCode: emp.cdCode || p.cdCodeSnapshot,
          fullNameNormalized: emp.fullNameNormalized,
          extraText: `${p.violationContent} ${p.customHandling || ""} ${p.notes || ""}`,
        },
        rawSearch
      );
      const r2 =
        p.cdCodeSnapshot && p.cdCodeSnapshot !== emp.cdCode
          ? getCdNameSearchRank({ cdCode: p.cdCodeSnapshot }, rawSearch)
          : null;
      const best =
        r1 !== null && r2 !== null ? Math.min(r1, r2) : r1 ?? r2;
      if (best === null) continue;
      rank = best;
    }

    scopedBeforeStatus.push({ view: toPenaltyView(db, user, p), rank });
  }

  const statusCounts: PenaltyStatusCounts = {
    all: 0,
    pending: 0,
    resolved: 0,
    report_submitted: 0,
    report_missing: 0,
  };
  for (const { view: item } of scopedBeforeStatus) {
    if (item.isVoided) continue;
    const st = normalizePenaltyStatus(item.violationStatus);
    statusCounts.all += 1;
    statusCounts[st] += 1;
  }

  const items = scopedBeforeStatus
    .filter(({ view: item }) => {
      if (statusFilter === "all") return true;
      if (item.isVoided) return false;
      return normalizePenaltyStatus(item.violationStatus) === statusFilter;
    })
    .sort((a, b) => {
      if (rawSearch && a.rank !== b.rank) return a.rank - b.rank;
      return (
        compareIsoDesc(a.view.incidentDate, b.view.incidentDate) ||
        compareIsoDesc(a.view.createdAt, b.view.createdAt)
      );
    })
    .map(({ view }) => view);

  const totalPenaltyDays = Number(
    items
      .filter((item) => !item.isVoided)
      .reduce((sum, item) => sum + item.effectivePenaltyDays, 0)
      .toFixed(1)
  );

  return {
    items,
    total: items.length,
    totalPenaltyDays,
    statusCounts,
    fromDate,
    toDate,
  };
}

export function addPenaltySupplementForUser(
  user: SessionUser,
  penaltyId: string,
  input: {
    supplementMode: PenaltyMode;
    additionalPenaltyDays?: number;
    customHandling?: string | null;
    reason: string;
  }
): PenaltyRecordView {
  const db = loadDb();
  const record = db.penaltyRecords.find((p) => p.id === penaltyId);
  if (!record) throw new Error("Không tìm thấy phiếu phạt.");
  if (record.isVoided) {
    throw new Error("Không thể bổ sung xử lý vào phiếu phạt đã hủy.");
  }
  const emp = db.employees.find((e) => e.id === record.employeeId);
  if (!emp || !canWriteOpsForEmployee(user, emp)) {
    throw new Error("Bạn không có quyền bổ sung xử lý cho phiếu phạt này.");
  }

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 10) {
    throw new Error("Vui lòng nhập lý do bổ sung xử lý phạt (tối thiểu 10 ký tự).");
  }

  const mode: PenaltyMode = input.supplementMode === "custom" ? "custom" : "days";
  const customHandling = input.customHandling?.trim() || null;
  const extraDays = Number(input.additionalPenaltyDays ?? 0);

  if (mode === "custom" && (!customHandling || customHandling.length < 3)) {
    throw new Error("Vui lòng nhập nội dung xử lý bổ sung (tối thiểu 3 ký tự).");
  }
  if (Number.isNaN(extraDays) || extraDays < 0 || extraDays > 365) {
    throw new Error("Số ngày phạt bổ sung không hợp lệ (0–365).");
  }
  if (mode === "days" && extraDays <= 0) {
    throw new Error("Số ngày phạt bổ sung phải lớn hơn 0 (hoặc chọn Khác để nhập thủ công).");
  }

  const now = new Date().toISOString();
  const supplement: PenaltySupplement = {
    id: crypto.randomUUID(),
    penaltyId: record.id,
    supplementMode: mode,
    additionalPenaltyDays: Math.round(extraDays * 10) / 10,
    customHandling,
    reason: cleanReason,
    recordedBy: user.id,
    recordedByName: user.fullName,
    recordedByRole: user.primaryRole,
    createdAt: now,
  };

  if (!Array.isArray(record.supplements)) record.supplements = [];
  record.supplements.push(supplement);
  record.updatedAt = now;
  if (emp.userId && emp.userId !== user.id) {
    const extraText =
      mode === "custom"
        ? `Xử lý bổ sung: ${customHandling}`
        : `Bổ sung ${supplement.additionalPenaltyDays} ngày phạt`;
    appendSystemAlertNotification(db, {
      recipientUserId: emp.userId,
      actorUserId: user.id,
      severity: "warning",
      title: "Cập nhật xử lý bổ sung phiếu phạt",
      message: `${extraText}. Lý do: ${cleanReason}`,
      linkUrl: "/my-profile?tab=ops",
      entityType: "penalty_record",
      entityId: record.id,
      dedupeKey: `penalty-supp:${supplement.id}`,
    });
  }
  saveDb(db);

  appendAuditLog({
    actor: user,
    action: "ADD_PENALTY_SUPPLEMENT",
    entityType: "penalty_record",
    entityId: record.id,
    oldData: { effectivePenaltyDays: getEffectivePenaltyDays(record) - supplement.additionalPenaltyDays },
    newData: {
      supplement,
      effectivePenaltyDays: getEffectivePenaltyDays(record),
    },
    reason: cleanReason,
  });

  return toPenaltyView(db, user, record);
}

export function recordAttendanceMarkForUser(
  user: SessionUser,
  input: {
    employeeId: string;
    markType: AttendanceMarkType;
    markDate: string;
    swapPartnerEmployeeId?: string | null;
    note?: string | null;
    clientRequestId?: string | null;
  }
): AttendanceMarkView {
  const db = loadDb();
  const emp = db.employees.find((e) => e.id === input.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ CD.");
  if (!canWriteOpsForEmployee(user, emp)) {
    throw new Error(
      "Bạn không có quyền đánh dấu xin nghỉ / đổi ca cho CD này."
    );
  }

  const normalizedClientRequestId = input.clientRequestId?.trim() || null;
  if (normalizedClientRequestId) {
    const existing = db.attendanceMarks.find(
      (m) =>
        m.clientRequestId === normalizedClientRequestId &&
        m.employeeId === emp.id
    );
    if (existing) {
      return toAttendanceMarkView(db, user, existing);
    }
  }

  let partnerEmp: Employee | null = null;
  if (input.markType === "shift_swap" && input.swapPartnerEmployeeId) {
    if (input.swapPartnerEmployeeId === emp.id) {
      throw new Error("CD đổi ca cùng không được trùng với chính CD xin đổi ca.");
    }
    partnerEmp =
      db.employees.find((e) => e.id === input.swapPartnerEmployeeId) ?? null;
    if (!partnerEmp) {
      throw new Error("Không tìm thấy CD đổi ca cùng.");
    }
  }

  const now = new Date().toISOString();
  const mark: AttendanceMark = {
    id: crypto.randomUUID(),
    employeeId: emp.id,
    cdCodeSnapshot: emp.cdCode,
    markType: input.markType,
    markDate: input.markDate,
    swapPartnerEmployeeId:
      input.markType === "shift_swap" ? partnerEmp?.id ?? null : null,
    swapPartnerCdCodeSnapshot:
      input.markType === "shift_swap" ? partnerEmp?.cdCode ?? null : null,
    note: input.note?.trim() || null,
    recordedBy: user.id,
    recordedByName: user.fullName,
    recordedByRole: user.primaryRole,
    isVoided: false,
    voidReason: null,
    voidedBy: null,
    voidedAt: null,
    clientRequestId: normalizedClientRequestId,
    createdAt: now,
  };

  db.attendanceMarks.unshift(mark);
  saveDb(db);

  const auditAction =
    input.markType === "leave"
      ? "MARK_LEAVE"
      : input.markType === "shift_swap"
        ? "MARK_SHIFT_SWAP"
        : input.markType === "caddie_change_guest"
          ? "MARK_CADDIE_CHANGE_GUEST"
          : "MARK_CADDIE_CHANGE_SELF";

  const auditReason =
    input.markType === "leave"
      ? `Đánh dấu xin nghỉ CD ${emp.cdCode ?? emp.employeeCode} ngày ${mark.markDate}`
      : input.markType === "shift_swap"
        ? `Đánh dấu xin đổi ca CD ${emp.cdCode ?? emp.employeeCode}${partnerEmp?.cdCode ? ` ↔ CD ${partnerEmp.cdCode}` : ""} ngày ${mark.markDate}`
        : input.markType === "caddie_change_guest"
          ? `Đánh dấu bị khách đổi CD ${emp.cdCode ?? emp.employeeCode} ngày ${mark.markDate}`
          : `Đánh dấu xin đổi CD khi phục vụ khách — CD ${emp.cdCode ?? emp.employeeCode} ngày ${mark.markDate}`;

  appendAuditLog({
    actor: user,
    action: auditAction,
    entityType: "attendance_mark",
    entityId: mark.id,
    oldData: null,
    newData: {
      employeeId: emp.id,
      cdCode: emp.cdCode,
      employeeName: emp.fullName,
      markType: mark.markType,
      markDate: mark.markDate,
      swapPartnerCdCode: partnerEmp?.cdCode ?? null,
      note: mark.note,
    },
    reason: auditReason,
  });

  return toAttendanceMarkView(db, user, mark);
}

export function voidOpsRecordForUser(
  user: SessionUser,
  input: {
    kind: "penalty" | "attendance";
    recordId: string;
    reason: string;
  }
): void {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new Error("Vui lòng nhập lý do hủy bản ghi (tối thiểu 3 ký tự).");
  }

  const db = loadDb();
  const now = new Date().toISOString();

  if (input.kind === "penalty") {
    const rec = db.penaltyRecords.find((p) => p.id === input.recordId);
    if (!rec) throw new Error("Không tìm thấy bản ghi phạt.");
    if (rec.isVoided) throw new Error("Bản ghi này đã được hủy trước đó.");
    const emp = db.employees.find((e) => e.id === rec.employeeId);
    if (!emp || !canVoidOpsRecord(user, rec, emp)) {
      throw new Error("Bạn không có quyền hủy bản ghi phạt này.");
    }
    rec.isVoided = true;
    rec.voidReason = reason;
    rec.voidedBy = user.id;
    rec.voidedAt = now;
    rec.updatedAt = now;
    saveDb(db);

    appendAuditLog({
      actor: user,
      action: "VOID_PENALTY",
      entityType: "penalty_record",
      entityId: rec.id,
      oldData: {
        cdCode: rec.cdCodeSnapshot,
        incidentDate: rec.incidentDate,
        penaltyDays: rec.penaltyDays,
        violationContent: rec.violationContent,
      },
      newData: { isVoided: true, voidReason: reason },
      reason,
    });
    return;
  }

  const mark = db.attendanceMarks.find((m) => m.id === input.recordId);
  if (!mark) throw new Error("Không tìm thấy bản ghi đánh dấu.");
  if (mark.isVoided) throw new Error("Bản ghi này đã được hủy trước đó.");
  const emp = db.employees.find((e) => e.id === mark.employeeId);
  if (!emp || !canVoidOpsRecord(user, mark, emp)) {
    throw new Error("Bạn không có quyền hủy đánh dấu này.");
  }
  mark.isVoided = true;
  mark.voidReason = reason;
  mark.voidedBy = user.id;
  mark.voidedAt = now;
  saveDb(db);

  appendAuditLog({
    actor: user,
    action: "VOID_ATTENDANCE_MARK",
    entityType: "attendance_mark",
    entityId: mark.id,
    oldData: {
      cdCode: mark.cdCodeSnapshot,
      markType: mark.markType,
      markDate: mark.markDate,
    },
    newData: { isVoided: true, voidReason: reason },
    reason,
  });
}

function getLastNMonthsEndingAt(endMonthKey: string, count: number): string[] {
  const match = endMonthKey.match(/^(\d{4})-(\d{2})$/);
  const baseYear = match ? Number(match[1]) : new Date().getFullYear();
  const baseMonth = match ? Number(match[2]) : new Date().getMonth() + 1;
  const result: string[] = [];
  for (let offset = count - 1; offset >= 0; offset--) {
    const d = new Date(baseYear, baseMonth - 1 - offset, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    result.push(`${y}-${m}`);
  }
  return result;
}

export interface OpsStatsFilterParams {
  month?: string; // YYYY-MM
  fromDate?: string; // YYYY-MM-DD
  toDate?: string; // YYYY-MM-DD
  teamId?: string;
  employeeId?: string;
  search?: string;
  includeVoided?: boolean;
}

export function getOpsStatisticsForUser(
  user: SessionUser,
  filters: OpsStatsFilterParams = {}
): OpsStatisticsResult {
  const db = loadDb();
  const thresholds: OpsAlertThresholds =
    db.alertThresholds || DEFAULT_ALERT_THRESHOLDS;

  let fromDate: string;
  let toDate: string;

  const hasValidRange = Boolean(
    filters.fromDate &&
      filters.toDate &&
      isValidIsoCalendarDate(filters.fromDate) &&
      isValidIsoCalendarDate(filters.toDate)
  );
  if (hasValidRange && filters.fromDate && filters.toDate) {
    fromDate = filters.fromDate <= filters.toDate ? filters.fromDate : filters.toDate;
    toDate = filters.fromDate <= filters.toDate ? filters.toDate : filters.fromDate;
  } else {
    const range = getMonthDateRange(filters.month || getCurrentMonthKey());
    fromDate = range.fromDate;
    toDate = range.toDate;
  }

  // Tính hệ số số tháng để cảnh báo ngưỡng mềm vẫn hợp lý khi xem quý / năm
  const startMs = new Date(`${fromDate}T00:00:00Z`).getTime();
  const endMs = new Date(`${toDate}T00:00:00Z`).getTime();
  const daysSpan = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  const monthsScale = daysSpan <= 35 ? 1 : Math.max(1, Math.round(daysSpan / 30));

  const rawSearch = filters.search?.trim() || "";

  const matchedCaddies: Array<{ emp: Employee; rank: number }> = [];
  for (const emp of db.employees) {
    if (!canReadOpsForEmployee(user, emp)) continue;
    if (filters.employeeId) {
      if (emp.id !== filters.employeeId) continue;
      matchedCaddies.push({ emp, rank: 0 });
      continue;
    }
    if (!emp.cdCode) continue;
    if (filters.teamId && filters.teamId !== "all" && emp.teamId !== filters.teamId) {
      continue;
    }
    const rank = rawSearch
      ? getCdNameSearchRank(
          { cdCode: emp.cdCode, fullNameNormalized: emp.fullNameNormalized },
          rawSearch
        )
      : 0;
    if (rank === null) continue;
    matchedCaddies.push({ emp, rank });
  }
  const visibleCaddies = matchedCaddies
    .sort((a, b) => {
      if (rawSearch && a.rank !== b.rank) return a.rank - b.rank;
      return sortCdCodeAsc(a.emp.cdCode, b.emp.cdCode);
    })
    .map(({ emp }) => emp);

  const visibleIds = new Set(visibleCaddies.map((e) => e.id));
  const teamMap = new Map(db.teams.map((t) => [t.id, t]));

  const summaryMap = new Map<string, OpsCaddieSummary>();
  for (const emp of visibleCaddies) {
    const team = emp.teamId ? teamMap.get(emp.teamId) : null;
    summaryMap.set(emp.id, {
      employeeId: emp.id,
      cdCode: emp.cdCode,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      teamId: emp.teamId,
      teamCode: team?.code ?? null,
      teamName: team?.name ?? null,
      caddieGrade: emp.caddieGrade,
      employmentStatus: emp.employmentStatus,
      penaltyCount: 0,
      totalPenaltyDays: 0,
      leaveCount: 0,
      shiftSwapCount: 0,
      swapSupportCount: 0,
      guestRequestedChangeCount: 0,
      selfRequestedChangeCount: 0,
      caddieChangeCount: 0,
      alerts: [],
      hasAlert: false,
    });
  }

  const penaltiesInRange: PenaltyRecordView[] = [];
  for (const p of db.penaltyRecords) {
    if (!visibleIds.has(p.employeeId)) continue;
    if (p.incidentDate < fromDate || p.incidentDate > toDate) continue;
    if (!filters.includeVoided && p.isVoided) continue;

    penaltiesInRange.push(toPenaltyView(db, user, p));

    if (!p.isVoided) {
      const s = summaryMap.get(p.employeeId);
      if (s) {
        s.penaltyCount += 1;
        s.totalPenaltyDays = Number(
          (s.totalPenaltyDays + getEffectivePenaltyDays(p)).toFixed(1)
        );
      }
    }
  }
  penaltiesInRange.sort(
    (a, b) =>
      compareIsoDesc(a.incidentDate, b.incidentDate) ||
      compareIsoDesc(a.createdAt, b.createdAt)
  );

  const marksInRange: AttendanceMarkView[] = [];
  for (const m of db.attendanceMarks) {
    const primaryVisible = visibleIds.has(m.employeeId);
    const partnerVisible = Boolean(
      m.swapPartnerEmployeeId && visibleIds.has(m.swapPartnerEmployeeId)
    );
    if (!primaryVisible && !partnerVisible) continue;
    if (m.markDate < fromDate || m.markDate > toDate) continue;
    if (!filters.includeVoided && m.isVoided) continue;

    if (primaryVisible || (filters.employeeId && partnerVisible)) {
      marksInRange.push(toAttendanceMarkView(db, user, m));
    }

    if (!m.isVoided) {
      if (primaryVisible) {
        const s = summaryMap.get(m.employeeId);
        if (s) {
          if (m.markType === "leave") s.leaveCount += 1;
          else if (m.markType === "shift_swap") s.shiftSwapCount += 1;
          else if (m.markType === "caddie_change_guest") {
            s.guestRequestedChangeCount += 1;
            s.caddieChangeCount += 1;
          } else if (m.markType === "caddie_change_self") {
            s.selfRequestedChangeCount += 1;
            s.caddieChangeCount += 1;
          }
        }
      }
      if (m.markType === "shift_swap" && partnerVisible && m.swapPartnerEmployeeId) {
        const partnerSum = summaryMap.get(m.swapPartnerEmployeeId);
        if (partnerSum) {
          partnerSum.swapSupportCount += 1;
        }
      }
    }
  }
  marksInRange.sort(
    (a, b) =>
      compareIsoDesc(a.markDate, b.markDate) || compareIsoDesc(a.createdAt, b.createdAt)
  );

  // Soft Alert evaluation
  const byCaddie = Array.from(summaryMap.values()).map((s) => {
    const alerts: string[] = [];
    if (s.penaltyCount >= thresholds.penaltyCountPerMonth * monthsScale) {
      alerts.push(`Phạt ${s.penaltyCount} lần`);
    }
    if (s.totalPenaltyDays >= thresholds.penaltyDaysPerMonth * monthsScale) {
      alerts.push(`Phạt ${s.totalPenaltyDays} ngày`);
    }
    if (s.leaveCount >= thresholds.leaveCountPerMonth * monthsScale) {
      alerts.push(`Nghỉ ${s.leaveCount} lần`);
    }
    if (s.shiftSwapCount >= thresholds.shiftSwapCountPerMonth * monthsScale) {
      alerts.push(`Đổi ca ${s.shiftSwapCount} lần`);
    }
    return {
      ...s,
      alerts,
      hasAlert: alerts.length > 0,
    };
  });

  // Team Breakdown (Tổ 1–4)
  const squadTeams = db.teams.filter((t) => t.teamType === "caddie_squad");
  const byTeam: OpsTeamBreakdown[] = squadTeams
    .map((team) => {
      const members = byCaddie.filter((c) => c.teamId === team.id);
      return {
        teamId: team.id,
        teamCode: team.code,
        teamName: team.name,
        caddieCount: members.length,
        penaltyCount: members.reduce((a, c) => a + c.penaltyCount, 0),
        totalPenaltyDays: Number(
          members.reduce((a, c) => a + c.totalPenaltyDays, 0).toFixed(1)
        ),
        leaveCount: members.reduce((a, c) => a + c.leaveCount, 0),
        shiftSwapCount: members.reduce((a, c) => a + c.shiftSwapCount, 0),
        swapSupportCount: members.reduce((a, c) => a + c.swapSupportCount, 0),
        guestRequestedChangeCount: members.reduce(
          (a, c) => a + c.guestRequestedChangeCount,
          0
        ),
        selfRequestedChangeCount: members.reduce(
          (a, c) => a + c.selfRequestedChangeCount,
          0
        ),
        caddieChangeCount: members.reduce((a, c) => a + c.caddieChangeCount, 0),
        alertCaddieCount: members.filter((c) => c.hasAlert).length,
      };
    })
    .filter((t) => t.caddieCount > 0);

  // 6-Month Trend ending at toDate's month (for visible caddies)
  const trendMonths = getLastNMonthsEndingAt(toDate.slice(0, 7), 6);
  const monthlyTrend: OpsMonthlyTrendPoint[] = trendMonths.map((mk) => {
    const r = getMonthDateRange(mk);
    let penaltyCount = 0;
    let totalPenaltyDays = 0;
    let leaveCount = 0;
    let shiftSwapCount = 0;
    let guestRequestedChangeCount = 0;
    let selfRequestedChangeCount = 0;

    for (const p of db.penaltyRecords) {
      if (p.isVoided || !visibleIds.has(p.employeeId)) continue;
      if (p.incidentDate >= r.fromDate && p.incidentDate <= r.toDate) {
        penaltyCount += 1;
        totalPenaltyDays += getEffectivePenaltyDays(p);
      }
    }
    for (const m of db.attendanceMarks) {
      if (m.isVoided || !visibleIds.has(m.employeeId)) continue;
      if (m.markDate >= r.fromDate && m.markDate <= r.toDate) {
        if (m.markType === "leave") leaveCount += 1;
        else if (m.markType === "shift_swap") shiftSwapCount += 1;
        else if (m.markType === "caddie_change_guest") {
          guestRequestedChangeCount += 1;
        } else if (m.markType === "caddie_change_self") {
          selfRequestedChangeCount += 1;
        }
      }
    }

    return {
      month: mk,
      label: formatMonthLabelVi(mk).replace("Tháng ", "T"),
      penaltyCount,
      totalPenaltyDays: Number(totalPenaltyDays.toFixed(1)),
      leaveCount,
      shiftSwapCount,
      guestRequestedChangeCount,
      selfRequestedChangeCount,
      caddieChangeCount: guestRequestedChangeCount + selfRequestedChangeCount,
    };
  });

  const totals = {
    caddiesInScope: byCaddie.length,
    caddiesWithActivity: byCaddie.filter(
      (c) =>
        c.penaltyCount > 0 ||
        c.leaveCount > 0 ||
        c.shiftSwapCount > 0 ||
        c.swapSupportCount > 0 ||
        c.caddieChangeCount > 0
    ).length,
    caddiesWithAlert: byCaddie.filter((c) => c.hasAlert).length,
    penaltyCount: byCaddie.reduce((a, c) => a + c.penaltyCount, 0),
    totalPenaltyDays: Number(
      byCaddie.reduce((a, c) => a + c.totalPenaltyDays, 0).toFixed(1)
    ),
    leaveCount: byCaddie.reduce((a, c) => a + c.leaveCount, 0),
    shiftSwapCount: byCaddie.reduce((a, c) => a + c.shiftSwapCount, 0),
    swapSupportCount: byCaddie.reduce((a, c) => a + c.swapSupportCount, 0),
    guestRequestedChangeCount: byCaddie.reduce(
      (a, c) => a + c.guestRequestedChangeCount,
      0
    ),
    selfRequestedChangeCount: byCaddie.reduce(
      (a, c) => a + c.selfRequestedChangeCount,
      0
    ),
    caddieChangeCount: byCaddie.reduce((a, c) => a + c.caddieChangeCount, 0),
  };

  return {
    fromDate,
    toDate,
    thresholds,
    totals,
    byCaddie,
    byTeam,
    monthlyTrend,
    penalties: penaltiesInRange,
    attendanceMarks: marksInRange,
  };
}

// =============================================================================
// Bulk Excel Import
// =============================================================================
export interface ValidatedExcelEmployeeRow {
  rowNumber: number;
  employeeCode: string;
  cdCode: string | null;
  fullName: string;
  hireDate: string;
  teamId: string | null;
  positionId: string;
  contractType: ContractType;
  caddieGrade: CaddieGrade | null;
  employmentStatus: EmploymentStatus;
  languages: LanguageSkill[];
  personalityTags: string[];
  phone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  isPublicListed: boolean;
}

export function bulkImportEmployeesForUser(
  user: SessionUser,
  rows: ValidatedExcelEmployeeRow[],
  mode: "insert_only" | "upsert"
): { inserted: number; updated: number } {
  if (!hasPermission(user, "employees:import_export")) {
    throw new Error("Bạn không có quyền Import danh sách nhân sự.");
  }

  const db = loadDb();
  let inserted = 0;
  let updated = 0;

  for (const row of rows) {
    const existing = db.employees.find(
      (e) =>
        e.employeeCode.toUpperCase() === row.employeeCode.toUpperCase() ||
        (row.cdCode &&
          e.employmentStatus !== "resigned" &&
          e.cdCode === row.cdCode)
    );
    if (existing) {
      if (mode === "insert_only") {
        throw new Error(
          `Dòng ${row.rowNumber}: Mã số CD ${row.cdCode ?? row.employeeCode} đã tồn tại.`
        );
      }
      updateEmployeeForUser(
        user,
        existing.id,
        {
          cdCode: row.cdCode,
          fullName: row.fullName,
          hireDate: row.hireDate,
          teamId: row.teamId,
          positionId: row.positionId,
          contractType: row.contractType,
          caddieGrade: row.caddieGrade,
          employmentStatus: row.employmentStatus,
          languages: row.languages,
          personalityTags: row.personalityTags,
          isPublicListed: row.isPublicListed,
          privateDetails: {
            phone: row.phone,
            dateOfBirth: row.dateOfBirth,
            gender: row.gender,
          },
        },
        "Cập nhật hàng loạt qua Import Excel"
      );
      updated++;
    } else {
      createEmployeeForUser(user, {
        employeeCode: row.employeeCode,
        cdCode: row.cdCode,
        fullName: row.fullName,
        hireDate: row.hireDate,
        teamId: row.teamId,
        positionId: row.positionId,
        contractType: row.contractType,
        caddieGrade: row.caddieGrade,
        employmentStatus: row.employmentStatus,
        languages: row.languages,
        personalityTags: row.personalityTags,
        isPublicListed: row.isPublicListed,
        privateDetails: {
          phone: row.phone,
          dateOfBirth: row.dateOfBirth,
          gender: row.gender,
        },
      });
      inserted++;
    }
  }

  appendAuditLog({
    actor: user,
    action: "IMPORT_EXCEL_EMPLOYEES",
    entityType: "employee",
    entityId: "bulk",
    oldData: null,
    newData: { mode, inserted, updated, totalRows: rows.length },
    reason: `Import Excel danh sách CD (${inserted} thêm mới, ${updated} cập nhật)`,
  });

  return { inserted, updated };
}

export function bulkSyncHireDatesForUser(
  user: SessionUser,
  updates: Array<{ employeeId: string; hireDate: string }>,
  reason?: string
): { updated: number; unchanged: number } {
  if (!hasPermission(user, "employees:import_export")) {
    throw new Error("Bạn không có quyền cập nhật Ngày vào làm qua Excel.");
  }

  const db = loadDb();
  let updated = 0;
  let unchanged = 0;
  const now = new Date().toISOString();
  const changedDetails: Array<{
    employeeId: string;
    employeeCode: string;
    oldHireDate: string;
    newHireDate: string;
  }> = [];

  for (const item of updates) {
    const emp = db.employees.find((e) => e.id === item.employeeId);
    if (!emp) continue;
    if (emp.hireDate === item.hireDate) {
      unchanged += 1;
      continue;
    }
    const oldHireDate = emp.hireDate;
    emp.hireDate = item.hireDate;
    emp.updatedAt = now;
    changedDetails.push({
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      oldHireDate,
      newHireDate: item.hireDate,
    });
    updated += 1;
  }

  if (updated > 0) {
    saveDb(db);
    appendAuditLog({
      actor: user,
      action: "SYNC_HIRE_DATE_EXCEL",
      entityType: "employee",
      entityId: "bulk",
      oldData: null,
      newData: { updated, unchanged, sample: changedDetails.slice(0, 10) },
      reason:
        reason?.trim() ||
        `Quét Excel cập nhật Ngày vào làm cho ${updated} nhân sự`,
    });
  }

  return { updated, unchanged };
}

export function bulkTransferEmployeesForUser(
  user: SessionUser,
  input: { employeeIds: string[]; targetTeamId: string; reason: string }
): { transferred: number; skipped: number } {
  if (getPermissionScope(user, "employees:write") !== "all") {
    throw new Error("Bạn không có quyền chuyển tổ hàng loạt.");
  }

  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new Error("Vui lòng nhập lý do chuyển tổ tối thiểu 3 ký tự.");
  }

  const db = loadDb();
  const targetTeam = db.teams.find((t) => t.id === input.targetTeamId);
  if (!targetTeam) {
    throw new Error("Tổ / Đội đích không tồn tại.");
  }

  const uniqueIds = Array.from(new Set(input.employeeIds.filter(Boolean)));
  let transferred = 0;
  let skipped = 0;

  for (const empId of uniqueIds) {
    const emp = db.employees.find((e) => e.id === empId);
    if (!emp || emp.teamId === targetTeam.id) {
      skipped += 1;
      continue;
    }
    updateEmployeeForUser(user, empId, { teamId: targetTeam.id }, reason);
    transferred += 1;
  }

  appendAuditLog({
    actor: user,
    action: "BULK_TRANSFER_EMPLOYEES",
    entityType: "employee",
    entityId: "bulk",
    oldData: null,
    newData: {
      targetTeamId: targetTeam.id,
      targetTeamName: targetTeam.name,
      transferred,
      skipped,
      employeeIds: uniqueIds,
    },
    reason,
  });

  return { transferred, skipped };
}

// =============================================================================
// User & Role Management + Audit Logs
// =============================================================================
export function listUsersForAdmin(
  user: SessionUser
): Omit<UserAccount, "passwordPlainDemo">[] {
  const fullAccess =
    hasPermission(user, "users:manage") || hasPermission(user, "audit_logs:read");
  const supportTeamAccess = !fullAccess && canManageSupportTeam(user);
  if (!fullAccess && !supportTeamAccess) {
    throw new Error("FORBIDDEN");
  }
  const db = loadDb();
  const empById = supportTeamAccess
    ? new Map(db.employees.map((e) => [e.id, e]))
    : null;

  return db.users
    .filter((u) => {
      if (fullAccess) return true;
      if (!u.employeeId) return false;
      const emp = empById?.get(u.employeeId);
      return Boolean(emp?.teamId && user.scopedTeamIds.includes(emp.teamId));
    })
    .map(({ passwordPlainDemo: _pw, ...safe }) => {
      void _pw;
      return safe;
    });
}

export function changeSandboxUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): void {
  const db = loadDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user || !user.isActive) {
    throw new Error("FORBIDDEN: Tài khoản không tồn tại hoặc đã bị khóa.");
  }
  const expected = user.passwordPlainDemo || DEMO_PASSWORD;
  if (currentPassword !== expected) {
    throw new Error("Mật khẩu hiện tại không chính xác.");
  }
  if (newPassword === expected) {
    throw new Error("Mật khẩu mới phải khác mật khẩu hiện tại.");
  }
  const strength = validatePasswordStrength(newPassword);
  if (!strength.ok) {
    throw new Error(strength.errors[0]);
  }

  user.passwordPlainDemo = newPassword;
  user.mustChangePassword = false;
  user.passwordChangedAt = new Date().toISOString();
  saveDb(db);

  appendAuditLog({
    actor: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      roles: user.roles,
      primaryRole: getPrimaryRole(user.roles),
      scopedTeamIds: user.scopedTeamIds,
      employeeId: user.employeeId,
      mode: "sandbox",
    },
    action: "CHANGE_PASSWORD",
    entityType: "user",
    entityId: user.id,
    oldData: null,
    newData: { mustChangePassword: false, passwordChangedAt: user.passwordChangedAt },
    reason: "Người dùng tự đổi mật khẩu cá nhân",
  });
}

export function updateUserAccountForAdmin(
  actor: SessionUser,
  targetUserId: string,
  payload: {
    roles?: RoleCode[];
    scopedTeamIds?: string[];
    isActive?: boolean;
  },
  reason?: string
): Omit<UserAccount, "passwordPlainDemo"> {
  const changingRoles =
    payload.roles !== undefined || payload.scopedTeamIds !== undefined;
  const changingActive = payload.isActive !== undefined;
  const hasFullRoleAccess = canManageUserRoles(actor);
  const isSupervisorSupportOnly =
    !hasFullRoleAccess && canManageSupportTeam(actor);

  if (changingRoles && !hasFullRoleAccess && !isSupervisorSupportOnly) {
    throw new Error("FORBIDDEN: Bạn không có quyền cập nhật phân quyền người dùng.");
  }
  if (changingActive && !canManageUserAccounts(actor)) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin hoặc Caddie Master mới có quyền khóa/mở khóa tài khoản."
    );
  }
  if (!changingRoles && !changingActive && !hasFullRoleAccess) {
    throw new Error("FORBIDDEN: Bạn không có quyền cập nhật tài khoản người dùng.");
  }

  const db = loadDb();
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) throw new Error("Không tìm thấy tài khoản.");

  // Tổ trưởng (không có users:manage) chỉ được bổ nhiệm / gỡ vai trò Team Hỗ trợ (caddy_assistant)
  // cho nhân sự thuộc phạm vi tổ phụ trách, không sửa scopedTeamIds hay các vai trò khác.
  if (isSupervisorSupportOnly) {
    if (
      payload.scopedTeamIds !== undefined &&
      (payload.scopedTeamIds.length !== target.scopedTeamIds.length ||
        payload.scopedTeamIds.some((id) => !target.scopedTeamIds.includes(id)))
    ) {
      throw new Error(
        "FORBIDDEN: Tổ trưởng không có quyền thay đổi phạm vi tổ phụ trách."
      );
    }
    const targetEmp = target.employeeId
      ? db.employees.find((e) => e.id === target.employeeId) ?? null
      : null;
    if (!canManageSupportRoleForTarget(actor, target, targetEmp)) {
      throw new Error(
        "FORBIDDEN: Tổ trưởng chỉ được bổ nhiệm hoặc gỡ quyền Team Hỗ trợ cho nhân sự thuộc tổ phụ trách."
      );
    }
  }

  // Bảo vệ tài khoản system_admin trước mọi thao tác của role không phải system_admin
  if (target.roles.includes("system_admin") && !actor.roles.includes("system_admin")) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin mới có quyền chỉnh sửa hoặc khóa/mở khóa tài khoản System Admin."
    );
  }

  // Bảo vệ tài khoản system_admin khi khóa/mở khóa
  if (changingActive && !canManageTargetAccount(actor, target.roles)) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin mới có quyền khóa/mở khóa tài khoản System Admin."
    );
  }

  // Chống tự khóa chính mình
  if (changingActive && payload.isActive === false && actor.id === target.id) {
    throw new Error("Không thể tự khóa tài khoản đang đăng nhập của chính mình.");
  }

  // Kiểm tra quyền gán / gỡ từng vai trò thay đổi (ngăn GOM gán system_admin hoặc caddy_master)
  if (payload.roles && payload.roles.length > 0) {
    const nextRoles = Array.from(new Set(payload.roles));
    const oldSet = new Set(target.roles);
    const nextSet = new Set(nextRoles);
    const changedRoles = new Set<RoleCode>();
    for (const r of oldSet) {
      if (!nextSet.has(r)) changedRoles.add(r);
    }
    for (const r of nextSet) {
      if (!oldSet.has(r)) changedRoles.add(r);
    }
    for (const rc of changedRoles) {
      if (!canAssignRole(actor, rc)) {
        throw new Error(
          rc === "system_admin"
            ? "FORBIDDEN: Chỉ System Admin mới có quyền gán hoặc gỡ vai trò System Admin."
            : `FORBIDDEN: Bạn không có quyền gán hoặc gỡ vai trò "${rc}".`
        );
      }
    }
  }

  // Bảo vệ tài khoản System Admin hoạt động cuối cùng
  const targetIsActiveAdmin =
    target.isActive && target.roles.includes("system_admin");
  const wouldRemoveActiveAdmin =
    targetIsActiveAdmin &&
    (payload.isActive === false ||
      (payload.roles !== undefined &&
        !payload.roles.includes("system_admin")));
  if (wouldRemoveActiveAdmin) {
    const otherActiveAdmins = db.users.filter(
      (u) =>
        u.id !== target.id && u.isActive && u.roles.includes("system_admin")
    );
    if (otherActiveAdmins.length === 0) {
      throw new Error(
        "Không thể khóa hoặc gỡ quyền của tài khoản System Admin đang hoạt động cuối cùng."
      );
    }
  }

  const oldSnap = {
    roles: [...target.roles],
    scopedTeamIds: [...target.scopedTeamIds],
    isActive: target.isActive,
  };

  if (payload.roles && payload.roles.length > 0) {
    target.roles = Array.from(new Set(payload.roles));
  }
  if (!target.roles.includes("caddy_supervisor")) {
    target.scopedTeamIds = [];
  } else if (payload.scopedTeamIds !== undefined) {
    const validTeamIds = new Set(db.teams.map((t) => t.id));
    const cleaned = Array.from(
      new Set(payload.scopedTeamIds.map((id) => id.trim()).filter(Boolean))
    );
    for (const tid of cleaned) {
      if (!validTeamIds.has(tid)) {
        throw new Error(`Không tìm thấy tổ phụ trách: ${tid}`);
      }
    }
    target.scopedTeamIds = cleaned;
  }
  if (payload.isActive !== undefined) target.isActive = payload.isActive;

  saveDb(db);

  appendAuditLog({
    actor,
    action: changingActive && !changingRoles
      ? payload.isActive
        ? "UNLOCK_USER_ACCOUNT"
        : "LOCK_USER_ACCOUNT"
      : "UPDATE_USER_RBAC",
    entityType: "user",
    entityId: target.id,
    oldData: oldSnap,
    newData: {
      roles: target.roles,
      scopedTeamIds: target.scopedTeamIds,
      isActive: target.isActive,
    },
    reason: reason || "Cập nhật vai trò / phạm vi / trạng thái tài khoản",
  });

  const { passwordPlainDemo: _pw, ...safe } = target;
  void _pw;
  return safe;
}

export function listAuditLogsForUser(
  user: SessionUser,
  filters?: {
    action?: string;
    search?: string;
    category?: AuditLogCategory;
    limit?: number;
  }
): AuditLogEntry[] {
  if (!hasPermission(user, "audit_logs:read")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadDb();
  const q = filters?.search ? normalizeVietnamese(filters.search) : "";
  const category = filters?.category ?? "all";
  return db.auditLogs
    .filter((log) => {
      if (category === "fees" && !isFeeAuditAction(log.action)) {
        return false;
      }
      if (category === "system" && isFeeAuditAction(log.action)) {
        return false;
      }
      if (filters?.action && filters.action !== "all" && log.action !== filters.action) {
        return false;
      }
      if (q) {
        const metaText = `${log.oldData ? JSON.stringify(log.oldData) : ""} ${log.newData ? JSON.stringify(log.newData) : ""}`;
        const hay = normalizeVietnamese(
          `${log.actorEmailSnapshot} ${log.action} ${log.entityType} ${log.entityId || ""} ${log.reason || ""} ${metaText}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice(0, filters?.limit ?? 200);
}

export function getAdminDashboardStats(user: SessionUser) {
  const employees = listEmployeesForUser(user, { onlyCaddies: false });
  const caddies = employees.filter((e) => Boolean(e.cdCode));
  const activeCaddies = caddies.filter((e) => e.employmentStatus === "active").length;
  const probationCaddies = caddies.filter((e) => e.employmentStatus === "probation").length;
  const fullTime = caddies.filter((e) => e.contractType === "full_time").length;
  const partTime = caddies.filter((e) => e.contractType === "part_time").length;

  const today = getTodayIsoVietnam();
  const currentMonth = today.slice(0, 7);
  const opsStats = getOpsStatisticsForUser(user, { month: currentMonth });
  const opsTeamMap = new Map(opsStats.byTeam.map((t) => [t.teamCode, t]));

  const todayPenalties = opsStats.penalties.filter(
    (p) => !p.isVoided && p.incidentDate === today
  ).length;
  const todayLeaves = opsStats.attendanceMarks.filter(
    (m) => !m.isVoided && m.markType === "leave" && m.markDate === today
  ).length;
  const todaySwaps = opsStats.attendanceMarks.filter(
    (m) => !m.isVoided && m.markType === "shift_swap" && m.markDate === today
  ).length;
  const todayCaddieChanges = opsStats.attendanceMarks.filter(
    (m) =>
      !m.isVoided &&
      (m.markType === "caddie_change_guest" ||
        m.markType === "caddie_change_self") &&
      m.markDate === today
  ).length;

  const db = loadDb();
  const teamIdByCode = new Map(db.teams.map((t) => [t.code, t.id]));

  const byTeam = ["T1", "T2", "T3", "T4"].map((code) => {
    const members = caddies.filter((c) => c.teamCode === code);
    const scored = members.filter((m) => m.edpTotalScore !== null);
    const avgScore =
      scored.length > 0
        ? Number(
            (
              scored.reduce((acc, cur) => acc + (cur.edpTotalScore || 0), 0) /
              scored.length
            ).toFixed(2)
          )
        : null;
    const opsTeam = opsTeamMap.get(code);
    return {
      teamId: teamIdByCode.get(code) ?? null,
      code,
      name: `Tổ ${code.slice(1)}`,
      total: members.length,
      gradeA: members.filter((m) => m.caddieGrade === "A").length,
      gradeB: members.filter((m) => m.caddieGrade === "B").length,
      gradeC: members.filter((m) => m.caddieGrade === "C").length,
      fullTime: members.filter((m) => m.contractType === "full_time").length,
      partTime: members.filter((m) => m.contractType === "part_time").length,
      avgScore,
      penaltyCount: opsTeam?.penaltyCount ?? 0,
      totalPenaltyDays: opsTeam?.totalPenaltyDays ?? 0,
      leaveCount: opsTeam?.leaveCount ?? 0,
      shiftSwapCount: opsTeam?.shiftSwapCount ?? 0,
      caddieChangeCount: opsTeam?.caddieChangeCount ?? 0,
      guestRequestedChangeCount: opsTeam?.guestRequestedChangeCount ?? 0,
      selfRequestedChangeCount: opsTeam?.selfRequestedChangeCount ?? 0,
    };
  });

  const byGrade = (["A", "B", "C"] as CaddieGrade[]).map((g) => ({
    grade: g,
    count: caddies.filter((c) => c.caddieGrade === g).length,
  }));

  const topAlertCaddies = opsStats.byCaddie
    .filter((c) => c.hasAlert)
    .sort(
      (a, b) =>
        b.totalPenaltyDays - a.totalPenaltyDays ||
        b.penaltyCount - a.penaltyCount ||
        b.leaveCount + b.shiftSwapCount - (a.leaveCount + a.shiftSwapCount)
    )
    .slice(0, 6);

  const pendingPenaltySupplementsCount = db.penaltyRecords.filter((p) => {
    if (p.isVoided || p.penaltyMode !== "custom" || (p.supplements?.length ?? 0) > 0) {
      return false;
    }
    const emp = db.employees.find((e) => e.id === p.employeeId);
    return emp ? canViewEmployee(user, emp) : false;
  }).length;

  const todayMonth = Number(today.slice(5, 7));
  const todayDay = Number(today.slice(8, 10));
  const privateMap = new Map(db.privateDetails.map((d) => [d.employeeId, d]));
  let totalWithDob = 0;
  let missingDobCount = 0;
  const birthdayItems: Array<{
    employeeId: string;
    cdCode: string | null;
    employeeCode: string;
    fullName: string;
    teamName: string | null;
    day: number;
    month: number;
    isToday: boolean;
  }> = [];

  for (const emp of employees) {
    const dob = privateMap.get(emp.id)?.dateOfBirth ?? null;
    const match = dob?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) {
      missingDobCount += 1;
      continue;
    }
    totalWithDob += 1;
    const dobMonth = Number(match[2]);
    const dobDay = Number(match[3]);
    if (dobMonth === todayMonth) {
      birthdayItems.push({
        employeeId: emp.id,
        cdCode: emp.cdCode,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        teamName: emp.teamName,
        day: dobDay,
        month: dobMonth,
        isToday: dobDay === todayDay,
      });
    }
  }

  birthdayItems.sort(
    (a, b) =>
      Number(b.isToday) - Number(a.isToday) ||
      a.day - b.day ||
      sortCdCodeAsc(a.cdCode, b.cdCode)
  );

  // Hợp đồng sắp hết hạn / quá hạn (<= 60 ngày) cho nhân sự chưa nghỉ việc
  let expiredCount = 0;
  let expiringSoonCount = 0;
  let upcomingCount = 0;
  let totalWithEndDate = 0;
  const contractReminderItems: Array<{
    employeeId: string;
    cdCode: string | null;
    employeeCode: string;
    fullName: string;
    teamName: string | null;
    contractLabel: string | null;
    contractEndDate: string;
    daysLeft: number;
    status: "expired" | "expiring_soon" | "upcoming";
  }> = [];

  for (const emp of employees) {
    if (emp.employmentStatus === "resigned") continue;
    if (!emp.contractEndDate) continue;
    totalWithEndDate += 1;
    const expiry = getContractExpiryStatus(emp.contractEndDate, today);
    if (
      expiry.status === "expired" ||
      expiry.status === "expiring_soon" ||
      expiry.status === "upcoming"
    ) {
      if (expiry.status === "expired") expiredCount += 1;
      else if (expiry.status === "expiring_soon") expiringSoonCount += 1;
      else upcomingCount += 1;

      contractReminderItems.push({
        employeeId: emp.id,
        cdCode: emp.cdCode,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        teamName: emp.teamName,
        contractLabel: emp.contractLabel ?? null,
        contractEndDate: emp.contractEndDate,
        daysLeft: expiry.daysLeft ?? 0,
        status: expiry.status,
      });
    }
  }

  contractReminderItems.sort(
    (a, b) => a.daysLeft - b.daysLeft || sortCdCodeAsc(a.cdCode, b.cdCode)
  );

  return {
    totalVisibleEmployees: employees.length,
    totalVisibleCaddies: caddies.length,
    activeCaddies,
    probationCaddies,
    fullTime,
    partTime,
    byTeam,
    byGrade,
    opsCurrentMonth: {
      monthKey: currentMonth,
      monthLabel: formatMonthLabelVi(currentMonth),
      ...opsStats.totals,
      todayPenalties,
      todayLeaves,
      todaySwaps,
      todayCaddieChanges,
    },
    opsMonthlyTrend: opsStats.monthlyTrend,
    pendingPenaltySupplementsCount,
    topAlertCaddies,
    birthdaysThisMonth: {
      monthNumber: todayMonth,
      totalWithDob,
      missingDobCount,
      items: birthdayItems,
    },
    contractsExpiring: {
      expiredCount,
      expiringSoonCount,
      upcomingCount,
      totalWithEndDate,
      items: contractReminderItems,
    },
    recentAuditCount: hasPermission(user, "audit_logs:read") ? db.auditLogs.length : null,
  };
}

export function getRawEmployeesSnapshotForValidation(): Employee[] {
  return loadDb().employees;
}

// =============================================================================
// C7: Self-Service Yêu cầu Cập nhật Thông tin Cá nhân
// =============================================================================

export function canReviewProfileChangeRequest(
  user: SessionUser,
  employee: Pick<Employee, "id" | "teamId">,
  requestedBy: string
): boolean {
  if (requestedBy === user.id) return false;
  if (user.employeeId && user.employeeId === employee.id) return false;
  return canEditEmployee(user, employee);
}

function toProfileChangeRequestView(
  db: SandboxDatabase,
  user: SessionUser,
  req: ProfileChangeRequest
): ProfileChangeRequestView {
  const emp = db.employees.find((e) => e.id === req.employeeId) ?? null;
  const team = emp?.teamId
    ? db.teams.find((t) => t.id === emp.teamId) ?? null
    : null;
  const requester = db.users.find((u) => u.id === req.requestedBy) ?? null;
  return {
    ...req,
    cdCode: emp?.cdCode ?? null,
    employeeCode: emp?.employeeCode ?? "",
    employeeName: emp?.fullName ?? "Nhân viên",
    teamId: emp?.teamId ?? null,
    teamName: team?.name ?? null,
    requestedByName: requester?.fullName ?? emp?.fullName ?? "Nhân viên",
    canReview:
      req.status === "pending" &&
      Boolean(emp) &&
      canReviewProfileChangeRequest(
        user,
        emp ?? { id: req.employeeId, teamId: null },
        req.requestedBy
      ),
  };
}

function sanitizeSelfUpdateFields(
  input: ProfileSelfUpdatePayload
): ProfileSelfUpdatePayload {
  const cleaned: ProfileSelfUpdatePayload = {};
  if (input.phone !== undefined) {
    cleaned.phone = input.phone?.trim() || null;
  }
  if (input.personalEmail !== undefined) {
    cleaned.personalEmail = input.personalEmail?.trim() || null;
  }
  if (input.address !== undefined) {
    cleaned.address = input.address?.trim() || null;
  }
  if (input.emergencyContactName !== undefined) {
    cleaned.emergencyContactName = input.emergencyContactName?.trim() || null;
  }
  if (input.emergencyContactPhone !== undefined) {
    cleaned.emergencyContactPhone = input.emergencyContactPhone?.trim() || null;
  }
  if (input.educationLevel !== undefined) {
    cleaned.educationLevel = input.educationLevel?.trim() || null;
  }
  if (input.personalityTags !== undefined) {
    const tags = Array.isArray(input.personalityTags)
      ? input.personalityTags
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 8)
      : [];
    cleaned.personalityTags = tags;
  }
  return cleaned;
}

export function listProfileChangeRequestsForUser(
  user: SessionUser,
  filters?: { status?: ProfileChangeRequestStatus | "all"; employeeId?: string }
): ProfileChangeRequestView[] {
  const db = loadDb();
  const requests = Array.isArray(db.profileChangeRequests)
    ? db.profileChangeRequests
    : [];

  return requests
    .filter((req) => {
      if (filters?.status && filters.status !== "all" && req.status !== filters.status) {
        return false;
      }
      if (filters?.employeeId && req.employeeId !== filters.employeeId) {
        return false;
      }
      if (
        req.requestedBy === user.id ||
        (user.employeeId && req.employeeId === user.employeeId)
      ) {
        return true;
      }
      const emp = db.employees.find((e) => e.id === req.employeeId);
      if (!emp) return false;
      return canEditEmployee(user, emp);
    })
    .sort((a, b) => compareIsoDesc(a.createdAt, b.createdAt))
    .map((req) => toProfileChangeRequestView(db, user, req));
}

export function submitProfileChangeRequestForUser(
  user: SessionUser,
  input: {
    requestedFields: ProfileSelfUpdatePayload;
    note?: string | null;
  }
): ProfileChangeRequestView {
  if (!user.employeeId) {
    throw new Error("Tài khoản chưa liên kết với hồ sơ nhân viên CD.");
  }
  const db = loadDb();
  if (!Array.isArray(db.profileChangeRequests)) {
    db.profileChangeRequests = [];
  }

  const emp = db.employees.find((e) => e.id === user.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ nhân viên của bạn.");

  const pendingForEmp = db.profileChangeRequests.filter(
    (r) => r.employeeId === emp.id && r.status === "pending"
  );
  if (pendingForEmp.length >= 3) {
    throw new Error(
      "Bạn đang có 3 yêu cầu chờ duyệt. Vui lòng đợi quản lý xử lý trước khi gửi thêm."
    );
  }

  const sanitized = sanitizeSelfUpdateFields(input.requestedFields);
  const keys = Object.keys(sanitized) as Array<keyof ProfileSelfUpdatePayload>;
  if (keys.length === 0) {
    throw new Error("Vui lòng nhập ít nhất 1 thông tin cần cập nhật.");
  }

  const pii = db.privateDetails.find((p) => p.employeeId === emp.id) ?? null;
  const previousFields: ProfileSelfUpdatePayload = {};
  const changedFields: ProfileSelfUpdatePayload = {};

  for (const key of keys) {
    if (key === "phone") {
      const prev = pii?.phone ?? null;
      if ((sanitized.phone ?? null) !== prev) {
        previousFields.phone = prev;
        changedFields.phone = sanitized.phone ?? null;
      }
    } else if (key === "personalEmail") {
      const prev = pii?.personalEmail ?? null;
      if ((sanitized.personalEmail ?? null) !== prev) {
        previousFields.personalEmail = prev;
        changedFields.personalEmail = sanitized.personalEmail ?? null;
      }
    } else if (key === "address") {
      const prev = pii?.address ?? null;
      if ((sanitized.address ?? null) !== prev) {
        previousFields.address = prev;
        changedFields.address = sanitized.address ?? null;
      }
    } else if (key === "emergencyContactName") {
      const prev = pii?.emergencyContactName ?? null;
      if ((sanitized.emergencyContactName ?? null) !== prev) {
        previousFields.emergencyContactName = prev;
        changedFields.emergencyContactName = sanitized.emergencyContactName ?? null;
      }
    } else if (key === "emergencyContactPhone") {
      const prev = pii?.emergencyContactPhone ?? null;
      if ((sanitized.emergencyContactPhone ?? null) !== prev) {
        previousFields.emergencyContactPhone = prev;
        changedFields.emergencyContactPhone = sanitized.emergencyContactPhone ?? null;
      }
    } else if (key === "educationLevel") {
      const prev = emp.educationLevel ?? null;
      if ((sanitized.educationLevel ?? null) !== prev) {
        previousFields.educationLevel = prev;
        changedFields.educationLevel = sanitized.educationLevel ?? null;
      }
    } else if (key === "personalityTags") {
      const prev = emp.personalityTags ?? [];
      const next = sanitized.personalityTags ?? [];
      if (JSON.stringify(prev) !== JSON.stringify(next)) {
        previousFields.personalityTags = [...prev];
        changedFields.personalityTags = [...next];
      }
    }
  }

  if (Object.keys(changedFields).length === 0) {
    throw new Error("Không phát hiện thông tin thay đổi so với hồ sơ hiện tại.");
  }

  const now = new Date().toISOString();
  const req: ProfileChangeRequest = {
    id: crypto.randomUUID(),
    employeeId: emp.id,
    requestedBy: user.id,
    requestedFields: changedFields,
    previousFields,
    note: input.note?.trim() || null,
    status: "pending",
    reviewedBy: null,
    reviewedByName: null,
    reviewedAt: null,
    reviewNote: null,
    createdAt: now,
    updatedAt: now,
  };

  db.profileChangeRequests.unshift(req);

  const cdLabel = emp.cdCode ? `CD ${emp.cdCode}` : emp.employeeCode;
  const empTeamById = new Map(db.employees.map((e) => [e.id, e.teamId]));
  for (const recipient of db.users) {
    if (!recipient.isActive || recipient.id === user.id) continue;
    const isTopAdmin =
      recipient.roles.includes("gom") ||
      recipient.roles.includes("caddy_master");
    const recipientPrimaryTeamId = resolveUserPrimaryTeamId(
      recipient,
      recipient.employeeId ? empTeamById.get(recipient.employeeId) ?? null : null
    );
    const isScopedSupervisor =
      recipient.roles.includes("caddy_supervisor") &&
      Boolean(emp.teamId && recipientPrimaryTeamId === emp.teamId) &&
      recipient.employeeId !== emp.id;
    if (!isTopAdmin && !isScopedSupervisor) continue;

    createNotificationInDb(db, {
      userId: recipient.id,
      type: "system_alert",
      severity: "info",
      title: `Yêu cầu cập nhật hồ sơ: ${cdLabel}`,
      message: `${emp.fullName} gửi đề nghị cập nhật thông tin cá nhân cần rà soát.`,
      linkUrl: "/admin/employees",
      entityType: "profile_change_request",
      entityId: req.id,
      dedupeKey: `profile_req_submit:${req.id}:${recipient.id}`,
    });
  }

  saveDb(db);

  appendAuditLog({
    actor: user,
    action: "SUBMIT_PROFILE_CHANGE_REQUEST",
    entityType: "profile_change_request",
    entityId: req.id,
    oldData: previousFields as Record<string, unknown>,
    newData: changedFields as Record<string, unknown>,
    reason: req.note || `${cdLabel} đề nghị cập nhật thông tin cá nhân`,
  });

  return toProfileChangeRequestView(db, user, req);
}

export function reviewProfileChangeRequestForUser(
  user: SessionUser,
  requestId: string,
  input: {
    action: "approve" | "reject";
    reviewNote?: string | null;
  }
): ProfileChangeRequestView {
  const db = loadDb();
  if (!Array.isArray(db.profileChangeRequests)) {
    db.profileChangeRequests = [];
  }

  const req = db.profileChangeRequests.find((r) => r.id === requestId);
  if (!req) {
    throw new Error("Không tìm thấy yêu cầu cập nhật hồ sơ.");
  }
  if (req.status !== "pending") {
    throw new Error("Yêu cầu này đã được xử lý trước đó.");
  }

  const emp = db.employees.find((e) => e.id === req.employeeId);
  if (!emp) {
    throw new Error("Không tìm thấy hồ sơ nhân viên của yêu cầu này.");
  }

  if (!canReviewProfileChangeRequest(user, emp, req.requestedBy)) {
    throw new Error(
      "Bạn không có quyền duyệt yêu cầu này (hoặc vi phạm nguyên tắc không tự duyệt hồ sơ bản thân)."
    );
  }

  const reviewNote = input.reviewNote?.trim() || null;
  if (input.action === "reject" && (!reviewNote || reviewNote.length < 3)) {
    throw new Error("Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự).");
  }

  const now = new Date().toISOString();
  req.status = input.action === "approve" ? "approved" : "rejected";
  req.reviewedBy = user.id;
  req.reviewedByName = user.fullName;
  req.reviewedAt = now;
  req.reviewNote = reviewNote;
  req.updatedAt = now;

  if (input.action === "approve") {
    const f = req.requestedFields;
    const hasPiiChange =
      f.phone !== undefined ||
      f.personalEmail !== undefined ||
      f.address !== undefined ||
      f.emergencyContactName !== undefined ||
      f.emergencyContactPhone !== undefined;

    if (hasPiiChange) {
      let pii = db.privateDetails.find((p) => p.employeeId === emp.id);
      if (!pii) {
        pii = {
          employeeId: emp.id,
          dateOfBirth: null,
          gender: null,
          phone: null,
          personalEmail: null,
          nationalIdMasked: null,
          address: null,
          emergencyContactName: null,
          emergencyContactPhone: null,
          adminNotes: null,
          updatedBy: user.id,
          updatedAt: now,
        };
        db.privateDetails.push(pii);
      }
      if (f.phone !== undefined) pii.phone = f.phone ?? null;
      if (f.personalEmail !== undefined) {
        pii.personalEmail = f.personalEmail ?? null;
      }
      if (f.address !== undefined) pii.address = f.address ?? null;
      if (f.emergencyContactName !== undefined) {
        pii.emergencyContactName = f.emergencyContactName ?? null;
      }
      if (f.emergencyContactPhone !== undefined) {
        pii.emergencyContactPhone = f.emergencyContactPhone ?? null;
      }
      pii.updatedBy = user.id;
      pii.updatedAt = now;
    }

    let empChanged = false;
    if (f.educationLevel !== undefined) {
      emp.educationLevel = f.educationLevel ?? null;
      empChanged = true;
    }
    if (f.personalityTags !== undefined && Array.isArray(f.personalityTags)) {
      emp.personalityTags = [...f.personalityTags];
      empChanged = true;
    }
    if (empChanged) {
      emp.updatedAt = now;
    }
  }

  const cdLabel = emp.cdCode ? `CD ${emp.cdCode}` : emp.employeeCode;
  createNotificationInDb(db, {
    userId: req.requestedBy,
    type: "system_alert",
    severity: input.action === "approve" ? "info" : "warning",
    title:
      input.action === "approve"
        ? "Yêu cầu cập nhật hồ sơ đã được duyệt"
        : "Yêu cầu cập nhật hồ sơ bị từ chối",
    message:
      input.action === "approve"
        ? `${user.fullName} đã phê duyệt cập nhật thông tin cá nhân cho ${cdLabel}.`
        : `${user.fullName} đã từ chối yêu cầu: ${reviewNote ?? "Chưa đạt yêu cầu"}.`,
    linkUrl: "/my-profile",
    entityType: "profile_change_request",
    entityId: req.id,
    dedupeKey: `profile_req_review:${req.id}`,
  });

  saveDb(db);

  appendAuditLog({
    actor: user,
    action:
      input.action === "approve"
        ? "APPROVE_PROFILE_CHANGE_REQUEST"
        : "REJECT_PROFILE_CHANGE_REQUEST",
    entityType: "profile_change_request",
    entityId: req.id,
    oldData: req.previousFields as Record<string, unknown>,
    newData: {
      status: req.status,
      requestedFields: req.requestedFields,
    },
    reason:
      reviewNote ||
      (input.action === "approve"
        ? `Phê duyệt yêu cầu tự cập nhật hồ sơ của ${cdLabel}`
        : `Từ chối yêu cầu tự cập nhật hồ sơ của ${cdLabel}`),
  });

  return toProfileChangeRequestView(db, user, req);
}
