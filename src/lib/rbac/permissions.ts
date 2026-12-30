import { isWithinSelfVoidWindow } from "@/lib/fees/period";
import type {
  Employee,
  EmployeePrivateDetails,
  PermissionCode,
  RoleCode,
  ScopeType,
  SessionUser,
} from "@/types/domain";

export interface RoleMetadata {
  code: RoleCode;
  label: string;
  shortLabel: string;
  defaultPath: string;
  badgeColor: string;
  scopeNote: string;
  canSeeTotalScoreNote: string;
}

export const ROLE_META: Record<RoleCode, RoleMetadata> = {
  gom: {
    code: "gom",
    label: "Golf Operation Manager (GOM)",
    shortLabel: "GOM",
    defaultPath: "/admin",
    badgeColor: "bg-[#7c2d12] text-amber-100",
    scopeNote: "Điều hành & phê duyệt cấp bộ phận",
    canSeeTotalScoreNote: "Toàn bộ phận Caddie",
  },
  caddy_master: {
    code: "caddy_master",
    label: "Caddie Master",
    shortLabel: "CD Master",
    defaultPath: "/admin",
    badgeColor: "bg-emerald-900 text-amber-200",
    scopeNote: "Quản trị toàn bộ phận Caddie",
    canSeeTotalScoreNote: "Toàn bộ phận Caddie",
  },
  caddy_supervisor: {
    code: "caddy_supervisor",
    label: "Tổ trưởng",
    shortLabel: "Tổ trưởng",
    defaultPath: "/admin",
    badgeColor: "bg-emerald-700 text-white",
    scopeNote: "Quản lý & đánh giá Tổ phụ trách",
    canSeeTotalScoreNote: "Phạm vi Tổ phụ trách",
  },
  caddy_assistant: {
    code: "caddy_assistant",
    label: "Caddie Assistant",
    shortLabel: "Assistant",
    defaultPath: "/admin",
    badgeColor: "bg-amber-700 text-white",
    scopeNote: "Hỗ trợ điều phối & ghi nhận vận hành",
    canSeeTotalScoreNote: "Toàn bộ phận Caddie",
  },
  caddy_trainer: {
    code: "caddy_trainer",
    label: "Caddie Trainer",
    shortLabel: "Trainer",
    defaultPath: "/admin",
    badgeColor: "bg-teal-700 text-white",
    scopeNote: "Đào tạo & đánh giá chuyên môn",
    canSeeTotalScoreNote: "Toàn bộ phận Caddie",
  },
  department_secretary: {
    code: "department_secretary",
    label: "Thư ký Bộ phận",
    shortLabel: "Thư ký",
    defaultPath: "/admin",
    badgeColor: "bg-sky-800 text-white",
    scopeNote: "Xem & xuất báo cáo toàn bộ phận (chỉ đọc)",
    canSeeTotalScoreNote: "Chỉ đọc toàn bộ phận",
  },
  system_admin: {
    code: "system_admin",
    label: "System Admin",
    shortLabel: "Admin",
    defaultPath: "/admin",
    badgeColor: "bg-slate-900 text-white",
    scopeNote: "Quản trị tài khoản & hệ thống",
    canSeeTotalScoreNote: "Quản trị kỹ thuật",
  },
  caddy_employee: {
    code: "caddy_employee",
    label: "Caddie (CD)",
    shortLabel: "CD",
    defaultPath: "/my-profile",
    badgeColor: "bg-stone-700 text-white",
    scopeNote: "Hồ sơ & phát triển cá nhân",
    canSeeTotalScoreNote: "Phạm vi cá nhân",
  },
};

export const ROLE_PRIORITY: RoleCode[] = [
  "gom",
  "caddy_master",
  "system_admin",
  "caddy_supervisor",
  "caddy_assistant",
  "caddy_trainer",
  "department_secretary",
  "caddy_employee",
];

export const ALL_ROLE_CODES: RoleCode[] = [
  "gom",
  "caddy_master",
  "caddy_supervisor",
  "caddy_assistant",
  "caddy_trainer",
  "department_secretary",
  "system_admin",
  "caddy_employee",
];

type RolePermissionMap = Partial<Record<PermissionCode, ScopeType>>;

/**
 * Mirrors supabase/migrations/0001_auth_rbac_audit.sql & 0003_ops_penalties_attendance.sql 1-to-1.
 * - Vai trò HR độc lập đã hợp nhất vào Caddie Master (toàn bộ phận) và Tổ trưởng (cấp tổ).
 * - Bổ sung GOM (Trần Thị Miên) là vai trò cao nhất.
 * - Tổ trưởng & Assistant (cùng CD Master, GOM, Admin) đánh dấu trực tiếp Phạt / Xin nghỉ / Xin đổi ca (không duyệt đơn).
 */
export const ROLE_PERMISSIONS: Record<RoleCode, RolePermissionMap> = {
  gom: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employees:write": "all",
    "employees:import_export": "all",
    "employee_pii:read": "all",
    "employee_pii:write": "all",
    "employee_history:read": "all",
    "employee_history:write": "all",
    "ops_records:read": "all",
    "ops_records:write": "all",
    "ops_records:void": "all",
    "fee_records:read": "all",
    "fee_records:sign_self": "self",
    "fee_records:sign_any": "all",
    "fee_records:void": "all",
    "fee_periods:manage": "all",
    "assessment_total_score:read": "all",
    "talent_9box:read": "all",
    "users:manage": "all",
    "audit_logs:read": "all",
    "frameworks:read": "all",
    "frameworks:write": "all",
    "assessments:read": "all",
    "assessments:manage": "all",
    "assessments:evaluate": "all",
    "assessments:calibrate": "all",
    "assessments:approve_final": "all",
    "assessments:unlock": "all",
  },
  caddy_master: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employees:write": "all",
    "employees:import_export": "all",
    "employee_pii:read": "all",
    "employee_pii:write": "all",
    "employee_history:read": "all",
    "employee_history:write": "all",
    "ops_records:read": "all",
    "ops_records:write": "all",
    "ops_records:void": "all",
    "fee_records:read": "all",
    "fee_records:sign_self": "self",
    "fee_records:sign_any": "all",
    "fee_records:void": "all",
    "fee_periods:manage": "all",
    "assessment_total_score:read": "all",
    "talent_9box:read": "all",
    "users:manage": "all",
    "users:manage_accounts": "all",
    "audit_logs:read": "all",
    "frameworks:read": "all",
    "frameworks:write": "all",
    "assessments:read": "all",
    "assessments:manage": "all",
    "assessments:evaluate": "all",
    "assessments:calibrate": "all",
    "assessments:approve_final": "all",
    "assessments:unlock": "all",
  },
  caddy_supervisor: {
    "admin_portal:access": "assigned_scope",
    "employees:read": "assigned_scope",
    "employees:write": "assigned_scope",
    "employee_history:read": "assigned_scope",
    "employee_history:write": "assigned_scope",
    "ops_records:read": "assigned_scope",
    "ops_records:write": "assigned_scope",
    "ops_records:void": "assigned_scope",
    "fee_records:read": "assigned_scope",
    "fee_records:sign_self": "self",
    "fee_records:sign_any": "assigned_scope",
    "fee_records:void": "assigned_scope",
    "assessment_total_score:read": "assigned_scope",
    "frameworks:read": "all",
    "assessments:read": "assigned_scope",
    "assessments:evaluate": "assigned_scope",
  },
  caddy_assistant: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employee_history:read": "all",
    "ops_records:read": "all",
    "ops_records:write": "all",
    "ops_records:void": "all",
    "fee_records:read": "self",
    "fee_records:sign_self": "self",
    "assessment_total_score:read": "all",
    "frameworks:read": "all",
    "assessments:read": "all",
  },
  caddy_trainer: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employee_history:read": "all",
    "ops_records:read": "all",
    "fee_records:read": "all",
    "fee_records:sign_self": "self",
    "assessment_total_score:read": "all",
    "frameworks:read": "all",
    "assessments:read": "all",
    "assessments:evaluate": "all",
  },
  department_secretary: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employee_pii:read": "all",
    "employee_history:read": "all",
    "ops_records:read": "all",
    "fee_records:read": "all",
    "assessment_total_score:read": "all",
    "frameworks:read": "all",
    "assessments:read": "all",
  },
  system_admin: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employees:write": "all",
    "employees:import_export": "all",
    "employee_pii:read": "all",
    "employee_pii:write": "all",
    "employee_history:read": "all",
    "employee_history:write": "all",
    "ops_records:read": "all",
    "ops_records:write": "all",
    "ops_records:void": "all",
    "fee_records:read": "all",
    "fee_records:sign_self": "self",
    "fee_records:sign_any": "all",
    "fee_records:void": "all",
    "fee_periods:manage": "all",
    "assessment_total_score:read": "all",
    "users:manage": "all",
    "users:manage_accounts": "all",
    "audit_logs:read": "all",
    "frameworks:read": "all",
    "frameworks:write": "all",
    "assessments:read": "all",
    "assessments:manage": "all",
  },
  caddy_employee: {
    "employees:read": "self",
    "employee_history:read": "self",
    "ops_records:read": "self",
    "fee_records:read": "self",
    "fee_records:sign_self": "self",
    "assessment_total_score:read": "self",
    "frameworks:read": "all",
    "assessments:read": "self",
  },
};

export function getPrimaryRole(roles: RoleCode[]): RoleCode {
  for (const r of ROLE_PRIORITY) {
    if (roles.includes(r)) return r;
  }
  return "caddy_employee";
}

export function getPermissionScope(
  user: Pick<SessionUser, "roles"> | null,
  permission: PermissionCode
): ScopeType | null {
  if (!user) return null;
  let best: ScopeType | null = null;
  for (const role of user.roles) {
    const scope = ROLE_PERMISSIONS[role]?.[permission];
    if (!scope) continue;
    if (scope === "all") return "all";
    if (scope === "assigned_scope") best = "assigned_scope";
    else if (scope === "self" && !best) best = "self";
  }
  return best;
}

export function hasPermission(
  user: Pick<SessionUser, "roles"> | null,
  permission: PermissionCode
): boolean {
  return getPermissionScope(user, permission) !== null;
}

export function canAccessAdminPortal(
  user: Pick<SessionUser, "roles"> | null
): boolean {
  return hasPermission(user, "admin_portal:access");
}

/**
 * Xem danh sách tài khoản & phân quyền vai trò / phạm vi tổ (GOM, CD Master, System Admin).
 */
export function canManageUserRoles(
  user: Pick<SessionUser, "roles"> | null
): boolean {
  return hasPermission(user, "users:manage");
}

/**
 * Bổ nhiệm / gỡ quyền Team Hỗ trợ (caddy_assistant):
 * Dành cho GOM, CD Master, System Admin và Tổ trưởng (trong phạm vi tổ phụ trách).
 */
export function canManageSupportTeam(
  user: Pick<SessionUser, "roles"> | null
): boolean {
  if (!user) return false;
  return canManageUserRoles(user) || user.roles.includes("caddy_supervisor");
}

const SUPERVISOR_PROTECTED_TARGET_ROLES: RoleCode[] = [
  "system_admin",
  "gom",
  "caddy_master",
  "caddy_supervisor",
];

/**
 * Kiểm tra Tổ trưởng có được phép bổ nhiệm/gỡ vai trò Team Hỗ trợ (caddy_assistant)
 * cho tài khoản đích hay không (không tự thao tác bản thân, không đụng tài khoản quản lý cấp tổ trở lên,
 * và nhân sự phải thuộc phạm vi tổ phụ trách).
 */
export function canManageSupportRoleForTarget(
  actor: Pick<SessionUser, "id" | "roles" | "scopedTeamIds" | "employeeId"> | null,
  targetUser: { id: string; roles: RoleCode[]; employeeId?: string | null },
  targetEmployee: Pick<Employee, "id" | "teamId"> | null | undefined
): boolean {
  if (!actor) return false;
  if (canManageUserRoles(actor)) {
    if (
      targetUser.roles.includes("system_admin") &&
      !actor.roles.includes("system_admin")
    ) {
      return false;
    }
    return true;
  }
  if (!actor.roles.includes("caddy_supervisor")) return false;
  if (actor.id === targetUser.id) return false;
  if (
    targetUser.roles.some((r) => SUPERVISOR_PROTECTED_TARGET_ROLES.includes(r))
  ) {
    return false;
  }
  if (!targetEmployee) return false;
  return isInUserTeamScope(actor, targetEmployee);
}

/**
 * Tạo/sửa thông tin tài khoản, khóa/mở khóa, reset mật khẩu, nhập/xuất Excel, kiểm tra đồng bộ.
 * CHỈ dành cho System Admin và Caddie Master (KHÔNG cấp cho GOM).
 */
export function canManageUserAccounts(
  user: Pick<SessionUser, "roles"> | null
): boolean {
  return hasPermission(user, "users:manage_accounts");
}

/**
 * Chỉ System Admin được gán hoặc gỡ vai trò system_admin.
 * Chỉ người có quyền users:manage_accounts (System Admin, Caddie Master) mới được gán hoặc gỡ
 * các vai trò mang quyền quản lý tài khoản (như caddy_master), ngăn GOM tự nâng quyền.
 * Tổ trưởng (caddy_supervisor) được phép gán hoặc gỡ vai trò Team Hỗ trợ (caddy_assistant) cho nhân sự thuộc tổ phụ trách.
 */
export function canAssignRole(
  actor: Pick<SessionUser, "roles"> | null,
  roleCode: RoleCode
): boolean {
  if (!actor) return false;
  if (!canManageUserRoles(actor)) {
    return roleCode === "caddy_assistant" && actor.roles.includes("caddy_supervisor");
  }
  if (roleCode === "system_admin") {
    return actor.roles.includes("system_admin");
  }
  if (ROLE_PERMISSIONS[roleCode]?.["users:manage_accounts"]) {
    return canManageUserAccounts(actor);
  }
  return true;
}

/**
 * Kiểm tra quyền thực hiện tác vụ vòng đời tài khoản (sửa thông tin, khóa/mở khóa, reset MK) lên mục tiêu.
 * Nếu tài khoản đích có vai trò system_admin thì chỉ system_admin mới được thao tác.
 */
export function canManageTargetAccount(
  actor: Pick<SessionUser, "roles"> | null,
  targetRoles: RoleCode[]
): boolean {
  if (!actor || !canManageUserAccounts(actor)) return false;
  if (targetRoles.includes("system_admin")) {
    return actor.roles.includes("system_admin");
  }
  return true;
}

export function resolveUserPrimaryTeamId(
  user: Pick<SessionUser, "primaryTeamId" | "scopedTeamIds">,
  employeeTeamIdFallback?: string | null
): string | null {
  if (user.primaryTeamId !== undefined && user.primaryTeamId !== null) {
    return user.primaryTeamId;
  }
  if (employeeTeamIdFallback !== undefined && employeeTeamIdFallback !== null) {
    return employeeTeamIdFallback;
  }
  if (user.primaryTeamId === undefined && user.scopedTeamIds.length === 1) {
    return user.scopedTeamIds[0];
  }
  return null;
}

export function isInPrimaryTeamScope(
  user: Pick<SessionUser, "primaryTeamId" | "scopedTeamIds" | "employeeId">,
  employee: Pick<Employee, "id" | "teamId">,
  userEmployeeTeamId?: string | null
): boolean {
  const primaryTeamId = resolveUserPrimaryTeamId(user, userEmployeeTeamId);
  return Boolean(employee.teamId && primaryTeamId && employee.teamId === primaryTeamId);
}

export function canEvaluateEmployeeAsSupervisor(
  user: Pick<SessionUser, "roles" | "primaryTeamId" | "scopedTeamIds" | "employeeId">,
  employee: Pick<Employee, "id" | "teamId">,
  userEmployeeTeamId?: string | null
): boolean {
  if (!user.roles.includes("caddy_supervisor")) return false;
  if (user.employeeId && user.employeeId === employee.id) return false;
  return isInPrimaryTeamScope(user, employee, userEmployeeTeamId);
}

export function isInUserTeamScope(
  user: Pick<SessionUser, "scopedTeamIds" | "employeeId">,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (employee.teamId && user.scopedTeamIds.includes(employee.teamId)) {
    return true;
  }
  return false;
}

export function canViewEmployee(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  if (user.employeeId && user.employeeId === employee.id) return true;

  const scope = getPermissionScope(user, "employees:read");
  if (scope === "all") return true;
  if (scope === "assigned_scope") return isInUserTeamScope(user, employee);
  return false;
}

export function canEditEmployee(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  const scope = getPermissionScope(user, "employees:write");
  if (scope === "all") return true;
  if (scope === "assigned_scope") {
    // Segregation of Duties (SoD): Tổ trưởng không tự sửa hồ sơ chính mình
    if (user.employeeId && user.employeeId === employee.id) return false;
    return isInUserTeamScope(user, employee);
  }
  return false;
}

export function canCreateEmployee(user: SessionUser | null): boolean {
  return getPermissionScope(user, "employees:write") === "all";
}

export function canViewPii(
  user: SessionUser | null,
  employee: Pick<Employee, "id">
): boolean {
  if (!user) return false;
  const scope = getPermissionScope(user, "employee_pii:read");
  if (scope === "all") return true;
  return Boolean(user.employeeId && user.employeeId === employee.id);
}

export function canEditPii(user: SessionUser | null): boolean {
  return getPermissionScope(user, "employee_pii:write") === "all";
}

export function canReadOpsForEmployee(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  if (user.employeeId && user.employeeId === employee.id) return true;
  const scope = getPermissionScope(user, "ops_records:read");
  if (scope === "all") return true;
  if (scope === "assigned_scope") return isInUserTeamScope(user, employee);
  return false;
}

export function canWriteOpsForEmployee(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  const scope = getPermissionScope(user, "ops_records:write");
  if (!scope) return false;
  if (scope === "all") return true;
  if (scope === "assigned_scope") {
    return isInUserTeamScope(user, employee);
  }
  return false;
}

export function canVoidOpsRecord(
  user: SessionUser | null,
  record: { employeeId: string; recordedBy: string | null },
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  if (
    user.roles.includes("gom") ||
    user.roles.includes("caddy_master") ||
    user.roles.includes("system_admin")
  ) {
    return true;
  }
  const scope = getPermissionScope(user, "ops_records:void");
  if (!scope) return false;
  if (user.roles.includes("caddy_supervisor")) {
    return isInUserTeamScope(user, employee);
  }
  if (user.roles.includes("caddy_assistant")) {
    return record.recordedBy === user.id;
  }
  return false;
}

// =============================================================================
// Module Ký fee Permissions (3-layer RBAC)
// =============================================================================
export function canReadFeesForEmployee(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  if (user.employeeId && user.employeeId === employee.id) return true;
  const scope = getPermissionScope(user, "fee_records:read");
  if (scope === "all") return true;
  if (scope === "assigned_scope") return isInUserTeamScope(user, employee);
  return false;
}

/**
 * Thư ký Bộ phận (`department_secretary`) KHÔNG có quyền tự ký fee
 * (chỉ khi bỏ role thư ký mới có quyền tự ký như CD bình thường).
 */
export function canSignSelfFee(user: SessionUser | null): boolean {
  if (!user || !user.employeeId) return false;
  if (
    user.roles.includes("department_secretary") &&
    !user.roles.some((r) =>
      [
        "gom",
        "caddy_master",
        "system_admin",
        "caddy_supervisor",
        "caddy_assistant",
        "caddy_trainer",
      ].includes(r)
    )
  ) {
    return false;
  }
  return hasPermission(user, "fee_records:sign_self");
}

export function canSignAnyFeeForEmployee(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  const scope = getPermissionScope(user, "fee_records:sign_any");
  if (!scope) return false;
  if (scope === "all") return true;
  if (scope === "assigned_scope") return isInUserTeamScope(user, employee);
  return false;
}

/**
 * Caddie tự sửa / hủy nhầm lượt ký fee của chính mình trong vòng 15 phút sau khi ký.
 * - Không áp dụng cho vai trò Thư ký Bộ phận thuần (chỉ xem/xuất Excel).
 * - Không áp dụng cho lượt do Tổ trưởng / Assistant / CD Master ký hộ.
 */
export function canSelfVoidOwnFeeRecord(
  user: SessionUser | null,
  record: {
    employeeId: string;
    recordedBy: string | null;
    createdAt?: string | null;
  },
  nowMs: number = Date.now()
): boolean {
  if (!user || !canSignSelfFee(user)) return false;
  if (!user.employeeId || record.employeeId !== user.employeeId) return false;
  if (!record.recordedBy || record.recordedBy !== user.id) return false;
  if (!record.createdAt) return false;
  return isWithinSelfVoidWindow(record.createdAt, nowMs);
}

export function canSelfEditOwnFeeRecord(
  user: SessionUser | null,
  record: {
    employeeId: string;
    recordedBy: string | null;
    createdAt?: string | null;
  },
  nowMs: number = Date.now()
): boolean {
  return canSelfVoidOwnFeeRecord(user, record, nowMs);
}

export function canVoidFeeRecord(
  user: SessionUser | null,
  record: {
    employeeId: string;
    recordedBy: string | null;
    createdAt?: string | null;
  },
  employee: Pick<Employee, "id" | "teamId">,
  nowMs: number = Date.now()
): boolean {
  if (!user) return false;
  if (
    user.roles.includes("gom") ||
    user.roles.includes("caddy_master") ||
    user.roles.includes("system_admin")
  ) {
    return true;
  }
  const scope = getPermissionScope(user, "fee_records:void");
  if (scope) {
    if (user.roles.includes("caddy_supervisor")) {
      if (isInUserTeamScope(user, employee)) return true;
    }
  }
  return canSelfVoidOwnFeeRecord(user, record, nowMs);
}

export function canEditFeeRecord(
  user: SessionUser | null,
  record: {
    employeeId: string;
    recordedBy: string | null;
    createdAt?: string | null;
  },
  employee: Pick<Employee, "id" | "teamId">,
  nowMs: number = Date.now()
): boolean {
  return canVoidFeeRecord(user, record, employee, nowMs);
}

export function canManageFeePeriods(user: SessionUser | null): boolean {
  return hasPermission(user, "fee_periods:manage");
}

/**
 * Tab Xếp hạng số fee trong kỳ:
 * Hiện tại chỉ hiển thị cho cấp quản lý từ Tổ trưởng trở lên
 * (Tổ trưởng, Caddie Master, GOM, System Admin).
 * Sau khi họp nếu quyết định công khai toàn bộ phận, chỉ cần mở rộng tại đây.
 */
export function canViewFeeLeaderboard(
  user: Pick<SessionUser, "roles"> | null
): boolean {
  if (!user) return false;
  return user.roles.some(
    (r) =>
      r === "caddy_supervisor" ||
      r === "caddy_master" ||
      r === "gom" ||
      r === "system_admin"
  );
}

export function canManageAnnouncements(user: SessionUser | null): boolean {
  if (!user) return false;
  return user.roles.some(
    (r) => r === "gom" || r === "caddy_master" || r === "system_admin"
  );
}

export function canExportFeeWorkbook(user: SessionUser | null): boolean {
  const scope = getPermissionScope(user, "fee_records:read");
  return scope === "all" || scope === "assigned_scope";
}

/**
 * Strictly enforces [Q8]:
 * - GOM & Caddie Master: ALL 200 CD
 * - Tổ trưởng: ONLY CD in their assigned Tổ (T1–T4)
 * - CD Employee: ONLY own published score
 * - Caddie Trainer & Caddie Assistant: NEVER
 */
export function canViewTotalScore(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  const scope = getPermissionScope(user, "assessment_total_score:read");
  if (!scope) return false;
  if (scope === "all") return true;
  if (scope === "assigned_scope") {
    return (
      isInUserTeamScope(user, employee) ||
      Boolean(user.employeeId && user.employeeId === employee.id)
    );
  }
  if (scope === "self") {
    return Boolean(user.employeeId && user.employeeId === employee.id);
  }
  return false;
}

export function canViewTalent9Box(user: SessionUser | null): boolean {
  return hasPermission(user, "talent_9box:read");
}

export function canManageFrameworks(user: SessionUser | null): boolean {
  return hasPermission(user, "frameworks:write");
}

export function canManageAssessmentCycles(user: SessionUser | null): boolean {
  return hasPermission(user, "assessments:manage");
}

export function canCalibrateAssessments(user: SessionUser | null): boolean {
  return hasPermission(user, "assessments:calibrate");
}

export function canApproveFinalAssessment(user: SessionUser | null): boolean {
  return hasPermission(user, "assessments:approve_final");
}

export function canUnlockAssessmentCycle(user: SessionUser | null): boolean {
  return hasPermission(user, "assessments:unlock");
}

/**
 * Đánh giá CD mới (mở khóa tiêu chí theo đào tạo) dành cho role Trainer trở lên:
 * Trainer, Tổ trưởng, CD Master, GOM, System Admin.
 */
export function canManageNewCaddieAssessments(user: SessionUser | null): boolean {
  if (!user) return false;
  return (
    user.roles.includes("caddy_trainer") ||
    user.roles.includes("caddy_supervisor") ||
    user.roles.includes("caddy_master") ||
    user.roles.includes("gom") ||
    user.roles.includes("system_admin")
  );
}

export function canApproveIdp(user: SessionUser | null): boolean {
  if (!user) return false;
  return (
    user.roles.includes("gom") ||
    user.roles.includes("caddy_master") ||
    user.roles.includes("system_admin")
  );
}

export function canManageIdpForEmployee(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  if (!user) return false;
  if (
    user.roles.includes("gom") ||
    user.roles.includes("caddy_master") ||
    user.roles.includes("system_admin") ||
    user.roles.includes("caddy_trainer")
  ) {
    return true;
  }
  if (user.roles.includes("caddy_supervisor")) {
    return Boolean(employee.teamId && user.scopedTeamIds.includes(employee.teamId));
  }
  return false;
}

/**
 * Quản trị Thư viện Chuyên đề chuẩn (`training_courses`):
 * Chỉ GOM, CD Master và System Admin tạo/sửa để chuẩn hóa chương trình & tránh "đẻ khóa".
 */
export function canManageCourses(user: SessionUser | null): boolean {
  if (!user) return false;
  return (
    user.roles.includes("gom") ||
    user.roles.includes("caddy_master") ||
    user.roles.includes("system_admin")
  );
}

/**
 * Mở Buổi / Đợt đào tạo (`training_sessions`) và lập Phiếu Báo cáo đào tạo (`training_session_reports`):
 * Dành cho Trainer, CD Master, GOM và System Admin.
 */
export function canManageTrainingSessions(user: SessionUser | null): boolean {
  if (!user) return false;
  return (
    user.roles.includes("gom") ||
    user.roles.includes("caddy_master") ||
    user.roles.includes("caddy_trainer") ||
    user.roles.includes("system_admin")
  );
}

export function canManageOnboardingForEmployee(
  user: SessionUser | null,
  employee: Pick<Employee, "id" | "teamId">
): boolean {
  return canManageIdpForEmployee(user, employee);
}

/**
 * Trừ Tổ trưởng, CD Master & GOM ra, toàn bộ caddie (A/B/C), Assistant & Trainer đều hiển thị sao & điểm.
 */
export function shouldDisplayCaddieStars(positionCode: string | null | undefined): boolean {
  if (!positionCode) return false;
  return ["CADDIE_C", "CADDIE_B", "CADDIE_A", "CADDIE_ASSISTANT", "CADDIE_TRAINER"].includes(
    positionCode
  );
}

export const NON_CD_POSITION_CODES = ["GOM", "CADDIE_MASTER"] as const;

/**
 * Mọi nhân sự dưới CD Master, System Admin và GOM (bao gồm Tổ trưởng, Đội Hỗ trợ, Đội Trainer và CD A/B/C) đều có Mã số CD.
 */
export function requiresCdCodeForPosition(
  positionCode: string | null | undefined
): boolean {
  if (!positionCode) return false;
  return !["GOM", "CADDIE_MASTER"].includes(positionCode);
}

export function sanitizePrivateDetailsForUser(
  user: SessionUser | null,
  employee: Pick<Employee, "id">,
  details: EmployeePrivateDetails | null
): Partial<EmployeePrivateDetails> | null {
  if (!user || !details) return null;
  if (getPermissionScope(user, "employee_pii:read") === "all") {
    return details;
  }
  if (user.employeeId && user.employeeId === employee.id) {
    const { adminNotes: _hidden, ...selfSafe } = details;
    void _hidden;
    return selfSafe;
  }
  return null;
}
