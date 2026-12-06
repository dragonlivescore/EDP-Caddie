import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  canEditEmployee,
  canEditPii,
  canViewEmployee,
  canViewPii,
  canViewTotalScore,
  hasPermission,
  sanitizePrivateDetailsForUser,
} from "@/lib/rbac/permissions";
import {
  calculateExperienceYears,
  normalizeVietnamese,
  sortBibAsc,
} from "@/lib/utils";
import type {
  AuditLogEntry,
  CaddieGrade,
  ContractType,
  Employee,
  EmployeeHistoryEvent,
  EmployeePrivateDetails,
  EmployeeViewModel,
  EmploymentStatus,
  HistoryEventType,
  LanguageSkill,
  Position,
  PublicCaddieCard,
  ReportingLine,
  RoleCode,
  SessionUser,
  Team,
  UserAccount,
} from "@/types/domain";
import {
  DEMO_PASSWORD,
  generateSandboxDatabase,
  type SandboxDatabase,
} from "./seed-200";

const STORE_DIR = path.join(process.cwd(), ".edp-sandbox-data");
const STORE_FILE = path.join(STORE_DIR, "store.json");

const globalStore = globalThis as unknown as {
  __edpSandboxDb?: SandboxDatabase;
};

function loadDb(): SandboxDatabase {
  if (globalStore.__edpSandboxDb) {
    return globalStore.__edpSandboxDb;
  }
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw) as SandboxDatabase;
      if (parsed && Array.isArray(parsed.employees) && parsed.employees.length > 0) {
        globalStore.__edpSandboxDb = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback to clean seed if corrupted
  }
  const fresh = generateSandboxDatabase();
  saveDb(fresh);
  return fresh;
}

function saveDb(db: SandboxDatabase): void {
  globalStore.__edpSandboxDb = db;
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    fs.writeFileSync(STORE_FILE, JSON.stringify(db, null, 2), "utf8");
  } catch {
    // In read-only environments, keep in memory
  }
}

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
    newData: { totalCaddies: 200 },
    reason: "Khôi phục dữ liệu mẫu 200 Caddy về trạng thái ban đầu",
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
// Auth Helpers (Local Sandbox)
// =============================================================================
export function getSandboxUserById(id: string): UserAccount | null {
  const db = loadDb();
  return db.users.find((u) => u.id === id) ?? null;
}

export function listDemoAccountsForLogin() {
  const db = loadDb();
  return db.users
    .filter((u) => u.isActive)
    .map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      roles: u.roles,
      scopedTeamIds: u.scopedTeamIds,
    }));
}

export function authenticateSandboxUser(
  email: string,
  password: string
): UserAccount | null {
  const db = loadDb();
  const normalized = email.trim().toLowerCase();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === normalized && u.isActive
  );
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
export function getOrgMetadata(): { teams: Team[]; positions: Position[] } {
  const db = loadDb();
  return {
    teams: [...db.teams],
    positions: [...db.positions].sort((a, b) => a.levelOrder - b.levelOrder),
  };
}

// =============================================================================
// Portal 1: Public Safe Caddies (ZERO PII, ZERO internal total score)
// =============================================================================
export function listPublicCaddies(): PublicCaddieCard[] {
  const db = loadDb();
  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const posMap = new Map(db.positions.map((p) => [p.id, p]));

  return db.employees
    .filter(
      (e) =>
        (e.employmentStatus === "active" || e.employmentStatus === "probation") &&
        e.isPublicListed &&
        Boolean(e.bibNumber)
    )
    .sort((a, b) => sortBibAsc(a.bibNumber, b.bibNumber))
    .map((e) => {
      const team = e.teamId ? teamMap.get(e.teamId) : null;
      const pos = posMap.get(e.positionId);
      return {
        id: e.id,
        bibNumber: e.bibNumber as string,
        fullName: e.fullName,
        fullNameNormalized: e.fullNameNormalized,
        avatarUrl: e.avatarUrl,
        experienceYears: calculateExperienceYears(e.hireDate),
        teamCode: team?.code ?? null,
        teamName: team?.name ?? null,
        positionName: pos?.name ?? "Caddie",
        caddieGrade: e.caddieGrade,
        languages: e.languages,
        personalityTags: e.personalityTags,
        publicSkillStars: e.publicSkillStars,
      };
    });
}

// =============================================================================
// Internal Employee Projections with Strict RBAC + [Q8] Enforcement
// =============================================================================
function toViewModel(
  db: SandboxDatabase,
  user: SessionUser,
  emp: Employee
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

  return {
    ...rest,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    positionCode: pos?.code ?? "CADDIE_C",
    positionName: pos?.name ?? "Caddie",
    directManagerId: manager?.id ?? null,
    directManagerName: manager?.fullName ?? null,
    experienceYears: calculateExperienceYears(emp.hireDate),
    edpTotalScore: allowScore ? publicSkillRating : null,
    canViewTotalScore: allowScore,
    canViewPii: allowPii,
    canEdit: canEditEmployee(user, emp),
    privateDetails: sanitizePrivateDetailsForUser(user, emp, rawPii),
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
  const q = filters.search ? normalizeVietnamese(filters.search) : "";

  return db.employees
    .filter((emp) => canViewEmployee(user, emp))
    .filter((emp) => {
      if (filters.onlyCaddies && !emp.bibNumber) return false;
      if (filters.teamId && filters.teamId !== "all" && emp.teamId !== filters.teamId) {
        return false;
      }
      if (
        filters.contractType &&
        filters.contractType !== "all" &&
        emp.contractType !== filters.contractType
      ) {
        return false;
      }
      if (
        filters.caddieGrade &&
        filters.caddieGrade !== "all" &&
        emp.caddieGrade !== filters.caddieGrade
      ) {
        return false;
      }
      if (
        filters.status &&
        filters.status !== "all" &&
        emp.employmentStatus !== filters.status
      ) {
        return false;
      }
      if (q) {
        const hay = `${emp.employeeCode} ${emp.bibNumber || ""} ${emp.fullNameNormalized}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const bibCmp = sortBibAsc(a.bibNumber, b.bibNumber);
      if (bibCmp !== 0) return bibCmp;
      return a.employeeCode.localeCompare(b.employeeCode);
    })
    .map((emp) => toViewModel(db, user, emp));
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
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate) || b.createdAt.localeCompare(a.createdAt));

  const lines = db.reportingLines
    .filter((rl) => rl.employeeId === emp.id && !rl.effectiveTo)
    .map((rl) => {
      const mgr = db.employees.find((m) => m.id === rl.managerEmployeeId);
      return {
        ...rl,
        managerName: mgr?.fullName ?? "Chưa phân công",
        managerCode: mgr?.employeeCode ?? "",
      };
    });

  const directReportsCount = db.reportingLines.filter(
    (rl) => rl.managerEmployeeId === emp.id && !rl.effectiveTo
  ).length;

  return {
    employee: toViewModel(db, user, emp),
    history,
    reportingLines: lines,
    directReportsCount,
  };
}

export interface UpsertEmployeeInput {
  employeeCode: string;
  bibNumber?: string | null;
  fullName: string;
  hireDate: string;
  teamId: string | null;
  positionId: string;
  contractType: ContractType;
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
  if (!hasPermission(user, "employees:write") || user.primaryRole === "caddy_supervisor") {
    throw new Error("Bạn không có quyền tạo mới hồ sơ nhân sự.");
  }
  const db = loadDb();
  const code = input.employeeCode.trim().toUpperCase();
  const bib = input.bibNumber?.trim() || null;

  if (db.employees.some((e) => e.employeeCode.toUpperCase() === code)) {
    throw new Error(`Mã nhân viên ${code} đã tồn tại trong hệ thống.`);
  }
  if (bib && db.employees.some((e) => e.bibNumber === bib)) {
    throw new Error(`Số áo #${bib} đã được gán cho nhân viên khác.`);
  }

  const now = new Date().toISOString();
  const newId = crypto.randomUUID();
  const deptId = db.departments[0]?.id || "dept-caddie-ops";

  const emp: Employee = {
    id: newId,
    userId: null,
    employeeCode: code,
    bibNumber: bib,
    fullName: input.fullName.trim(),
    fullNameNormalized: normalizeVietnamese(input.fullName),
    avatarUrl: null,
    hireDate: input.hireDate,
    departmentId: deptId,
    teamId: input.teamId,
    positionId: input.positionId,
    contractType: input.contractType,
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
    isPublicListed: input.isPublicListed ?? Boolean(bib),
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

  // Auto-link reporting_lines to Tổ trưởng of selected team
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
    title: "Tạo mới hồ sơ nhân sự",
    description: `Tiếp nhận ${emp.fullName} (${emp.employeeCode}) — ${emp.contractType === "full_time" ? "Full-time" : "Part-time"}`,
    oldValue: null,
    newValue: {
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
    newData: { employeeCode: emp.employeeCode, bibNumber: emp.bibNumber, fullName: emp.fullName, teamId: emp.teamId },
    reason: "Tạo mới hồ sơ nhân sự",
  });

  return toViewModel(db, user, emp);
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
    throw new Error("Bạn không có quyền chỉnh sửa hồ sơ này (hoặc vi phạm nguyên tắc không tự sửa hồ sơ bản thân).");
  }

  const nextCode = input.employeeCode ? input.employeeCode.trim().toUpperCase() : emp.employeeCode;
  const nextBib = input.bibNumber !== undefined ? input.bibNumber?.trim() || null : emp.bibNumber;

  if (
    nextCode !== emp.employeeCode &&
    db.employees.some((e) => e.id !== emp.id && e.employeeCode.toUpperCase() === nextCode)
  ) {
    throw new Error(`Mã nhân viên ${nextCode} đã tồn tại.`);
  }
  if (
    nextBib &&
    nextBib !== emp.bibNumber &&
    db.employees.some((e) => e.id !== emp.id && e.bibNumber === nextBib)
  ) {
    throw new Error(`Số áo #${nextBib} đã thuộc về nhân viên khác.`);
  }

  const beforeSnapshot = {
    employeeCode: emp.employeeCode,
    bibNumber: emp.bibNumber,
    fullName: emp.fullName,
    teamId: emp.teamId,
    positionId: emp.positionId,
    caddieGrade: emp.caddieGrade,
    contractType: emp.contractType,
    employmentStatus: emp.employmentStatus,
  };

  const now = new Date().toISOString();
  const today = now.slice(0, 10);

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

    // Close old primary supervisor line & open new line (no overwrite!)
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
      `Thay đổi hạng Caddie: ${emp.caddieGrade ?? "—"} → ${input.caddieGrade ?? "—"}`,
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
  emp.bibNumber = nextBib;
  if (input.fullName !== undefined) {
    emp.fullName = input.fullName.trim();
    emp.fullNameNormalized = normalizeVietnamese(emp.fullName);
  }
  if (input.hireDate !== undefined) emp.hireDate = input.hireDate;
  if (input.educationLevel !== undefined) emp.educationLevel = input.educationLevel;
  if (input.languages !== undefined) emp.languages = input.languages;
  if (input.personalityTags !== undefined) emp.personalityTags = input.personalityTags;
  if (input.isPublicListed !== undefined) emp.isPublicListed = input.isPublicListed;
  emp.updatedAt = now;

  // Update PII ONLY if caller has employee_pii:write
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
      bibNumber: emp.bibNumber,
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
    newData: { employeeId: emp.id, eventType: event.eventType, title: event.title },
    reason: payload.description || null,
  });

  return event;
}

// =============================================================================
// Bulk Excel Import
// =============================================================================
export interface ValidatedExcelEmployeeRow {
  rowNumber: number;
  employeeCode: string;
  bibNumber: string | null;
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
      (e) => e.employeeCode.toUpperCase() === row.employeeCode.toUpperCase()
    );
    if (existing) {
      if (mode === "insert_only") {
        throw new Error(`Dòng ${row.rowNumber}: Mã nhân viên ${row.employeeCode} đã tồn tại.`);
      }
      updateEmployeeForUser(
        user,
        existing.id,
        {
          bibNumber: row.bibNumber,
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
        bibNumber: row.bibNumber,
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
    reason: `Import Excel danh sách nhân sự (${inserted} thêm mới, ${updated} cập nhật)`,
  });

  return { inserted, updated };
}

// =============================================================================
// User & Role Management + Audit Logs
// =============================================================================
export function listUsersForAdmin(user: SessionUser): Omit<UserAccount, "passwordPlainDemo">[] {
  if (!hasPermission(user, "users:manage") && !hasPermission(user, "audit_logs:read")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadDb();
  return db.users.map(({ passwordPlainDemo: _pw, ...safe }) => {
    void _pw;
    return safe;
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
  if (!hasPermission(actor, "users:manage")) {
    throw new Error("Chỉ System Admin mới có quyền cập nhật phân quyền người dùng.");
  }
  const db = loadDb();
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) throw new Error("Không tìm thấy tài khoản.");

  const oldSnap = {
    roles: [...target.roles],
    scopedTeamIds: [...target.scopedTeamIds],
    isActive: target.isActive,
  };

  if (payload.roles && payload.roles.length > 0) target.roles = payload.roles;
  if (payload.scopedTeamIds !== undefined) target.scopedTeamIds = payload.scopedTeamIds;
  if (payload.isActive !== undefined) target.isActive = payload.isActive;

  saveDb(db);

  appendAuditLog({
    actor,
    action: "UPDATE_USER_RBAC",
    entityType: "user",
    entityId: target.id,
    oldData: oldSnap,
    newData: {
      roles: target.roles,
      scopedTeamIds: target.scopedTeamIds,
      isActive: target.isActive,
    },
    reason: reason || "Cập nhật vai trò / phạm vi tài khoản",
  });

  const { passwordPlainDemo: _pw, ...safe } = target;
  void _pw;
  return safe;
}

export function listAuditLogsForUser(
  user: SessionUser,
  filters?: { action?: string; search?: string; limit?: number }
): AuditLogEntry[] {
  if (!hasPermission(user, "audit_logs:read")) {
    throw new Error("FORBIDDEN");
  }
  const db = loadDb();
  const q = filters?.search ? normalizeVietnamese(filters.search) : "";
  return db.auditLogs
    .filter((log) => {
      if (filters?.action && filters.action !== "all" && log.action !== filters.action) {
        return false;
      }
      if (q) {
        const hay = normalizeVietnamese(
          `${log.actorEmailSnapshot} ${log.action} ${log.entityType} ${log.entityId || ""} ${log.reason || ""}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice(0, filters?.limit ?? 200);
}

export function getAdminDashboardStats(user: SessionUser) {
  const employees = listEmployeesForUser(user, { onlyCaddies: false });
  const caddies = employees.filter((e) => Boolean(e.bibNumber));
  const activeCaddies = caddies.filter((e) => e.employmentStatus === "active").length;
  const probationCaddies = caddies.filter((e) => e.employmentStatus === "probation").length;
  const fullTime = caddies.filter((e) => e.contractType === "full_time").length;
  const partTime = caddies.filter((e) => e.contractType === "part_time").length;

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
    return {
      code,
      name: `Tổ ${code.slice(1)}`,
      total: members.length,
      gradeA: members.filter((m) => m.caddieGrade === "A").length,
      gradeB: members.filter((m) => m.caddieGrade === "B").length,
      gradeC: members.filter((m) => m.caddieGrade === "C").length,
      fullTime: members.filter((m) => m.contractType === "full_time").length,
      partTime: members.filter((m) => m.contractType === "part_time").length,
      avgScore,
    };
  });

  const byGrade = (["A", "B", "C"] as CaddieGrade[]).map((g) => ({
    grade: g,
    count: caddies.filter((c) => c.caddieGrade === g).length,
  }));

  const db = loadDb();
  return {
    totalVisibleEmployees: employees.length,
    totalVisibleCaddies: caddies.length,
    activeCaddies,
    probationCaddies,
    fullTime,
    partTime,
    byTeam,
    byGrade,
    recentAuditCount: hasPermission(user, "audit_logs:read") ? db.auditLogs.length : null,
  };
}

export function getRawEmployeesSnapshotForValidation(): Employee[] {
  return loadDb().employees;
}
