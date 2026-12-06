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
  system_admin: {
    code: "system_admin",
    label: "System Admin",
    shortLabel: "Admin",
    defaultPath: "/admin",
    badgeColor: "bg-slate-900 text-white",
    scopeNote: "Toàn bộ hệ thống, tài khoản, phân quyền & Audit Log",
    canSeeTotalScoreNote: "Quản trị kỹ thuật (không mặc định xem điểm/9-Box nghiệp vụ)",
  },
  caddy_manager: {
    code: "caddy_manager",
    label: "Caddie Master",
    shortLabel: "Caddie Master",
    defaultPath: "/admin",
    badgeColor: "bg-emerald-900 text-amber-200",
    scopeNote: "Trưởng bộ phận — Toàn quyền 200 Caddy, 4 Tổ, 9-Box & Talent Pool",
    canSeeTotalScoreNote: "Được xem toàn bộ điểm tổng của 200 Caddy",
  },
  caddy_supervisor: {
    code: "caddy_supervisor",
    label: "Tổ trưởng",
    shortLabel: "Tổ trưởng",
    defaultPath: "/admin",
    badgeColor: "bg-emerald-700 text-white",
    scopeNote: "Phạm vi riêng Tổ được phân công (Tổ 1 / 2 / 3 / 4)",
    canSeeTotalScoreNote: "Chỉ được xem điểm tổng của Tổ mình phụ trách",
  },
  caddy_trainer: {
    code: "caddy_trainer",
    label: "Caddie Trainer",
    shortLabel: "Trainer",
    defaultPath: "/admin",
    badgeColor: "bg-teal-700 text-white",
    scopeNote: "Đội đào tạo — Nghiệp vụ chuyên môn & khóa đào tạo",
    canSeeTotalScoreNote: "KHÔNG được xem điểm tổng hay Talent Pool ([Q8])",
  },
  caddy_assistant: {
    code: "caddy_assistant",
    label: "Caddie Assistant",
    shortLabel: "Assistant",
    defaultPath: "/admin",
    badgeColor: "bg-amber-700 text-white",
    scopeNote: "Đội hỗ trợ vận hành — Hồ sơ cơ bản & hỗ trợ duyệt QR",
    canSeeTotalScoreNote: "KHÔNG được xem điểm tổng, PII hay Talent Pool ([Q8])",
  },
  hr: {
    code: "hr",
    label: "HR / Nhân sự",
    shortLabel: "HR",
    defaultPath: "/admin",
    badgeColor: "bg-indigo-700 text-white",
    scopeNote: "Quản lý hồ sơ 200 nhân sự, PII, Excel & Quá trình công tác",
    canSeeTotalScoreNote: "Quản lý hồ sơ nhân sự (điểm tổng/9-Box giới hạn theo [Q8])",
  },
  caddy_employee: {
    code: "caddy_employee",
    label: "Caddy Employee",
    shortLabel: "Caddy",
    defaultPath: "/my-profile",
    badgeColor: "bg-stone-700 text-white",
    scopeNote: "Chỉ xem hồ sơ EDP & kết quả công bố của chính mình",
    canSeeTotalScoreNote: "Chỉ xem kết quả đã công bố của riêng mình tại /my-profile",
  },
};

export const ROLE_PRIORITY: RoleCode[] = [
  "system_admin",
  "caddy_manager",
  "hr",
  "caddy_supervisor",
  "caddy_trainer",
  "caddy_assistant",
  "caddy_employee",
];

type RolePermissionMap = Partial<Record<PermissionCode, ScopeType>>;

/**
 * Mirrors supabase/migrations/0001_auth_rbac_audit.sql 1-to-1.
 * Enforces [Q8]: ONLY Caddie Master (all), Tổ trưởng (own team), and Self (published)
 * can view total assessment scores. Caddie Trainer & Caddie Assistant are explicitly blocked.
 */
export const ROLE_PERMISSIONS: Record<RoleCode, RolePermissionMap> = {
  system_admin: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employees:write": "all",
    "employees:import_export": "all",
    "employee_pii:read": "all",
    "employee_pii:write": "all",
    "employee_history:read": "all",
    "employee_history:write": "all",
    "qr:verify": "all",
    "users:manage": "all",
    "audit_logs:read": "all",
  },
  caddy_manager: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employees:write": "all",
    "employees:import_export": "all",
    "employee_pii:read": "all",
    "employee_pii:write": "all",
    "employee_history:read": "all",
    "employee_history:write": "all",
    "qr:verify": "all",
    "assessment_total_score:read": "all",
    "talent_9box:read": "all",
    "audit_logs:read": "all",
  },
  caddy_supervisor: {
    "admin_portal:access": "assigned_scope",
    "employees:read": "assigned_scope",
    "employees:write": "assigned_scope",
    "employee_history:read": "assigned_scope",
    "employee_history:write": "assigned_scope",
    "qr:verify": "assigned_scope",
    "assessment_total_score:read": "assigned_scope",
  },
  caddy_trainer: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employee_history:read": "all",
  },
  caddy_assistant: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employee_history:read": "all",
    "qr:verify": "all",
  },
  hr: {
    "admin_portal:access": "all",
    "employees:read": "all",
    "employees:write": "all",
    "employees:import_export": "all",
    "employee_pii:read": "all",
    "employee_pii:write": "all",
    "employee_history:read": "all",
    "employee_history:write": "all",
  },
  caddy_employee: {
    "employees:read": "self",
    "employee_history:read": "self",
    "assessment_total_score:read": "self",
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
    // Segregation of Duties (SoD): Tổ trưởng cannot edit their own HR record
    if (user.employeeId && user.employeeId === employee.id) return false;
    return isInUserTeamScope(user, employee);
  }
  return false;
}

export function canViewPii(
  user: SessionUser | null,
  employee: Pick<Employee, "id">
): boolean {
  if (!user) return false;
  const scope = getPermissionScope(user, "employee_pii:read");
  if (scope === "all") return true;
  // Self can see own basic contact info (excluding adminNotes)
  return Boolean(user.employeeId && user.employeeId === employee.id);
}

export function canEditPii(user: SessionUser | null): boolean {
  return getPermissionScope(user, "employee_pii:write") === "all";
}

/**
 * Strictly enforces confirmed [Q8]:
 * - Caddie Master (caddy_manager): ALL 200 Caddies
 * - Tổ trưởng (caddy_supervisor): ONLY Caddies in their assigned Tổ (T1–T4)
 * - Caddy Employee: ONLY own published score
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
    // Self sees personal profile info EXCEPT internal adminNotes
    const { adminNotes: _hidden, ...selfSafe } = details;
    void _hidden;
    return selfSafe;
  }
  return null;
}
