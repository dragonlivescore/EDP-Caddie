export type RoleCode =
  | "gom"
  | "caddy_master"
  | "caddy_supervisor"
  | "caddy_assistant"
  | "caddy_trainer"
  | "system_admin"
  | "caddy_employee";

export type PermissionCode =
  | "admin_portal:access"
  | "employees:read"
  | "employees:write"
  | "employees:import_export"
  | "employee_pii:read"
  | "employee_pii:write"
  | "employee_history:read"
  | "employee_history:write"
  | "ops_records:read"
  | "ops_records:write"
  | "ops_records:void"
  | "assessment_total_score:read"
  | "talent_9box:read"
  | "users:manage"
  | "audit_logs:read";

export type ScopeType = "all" | "assigned_scope" | "self";

export type ContractType = "full_time" | "part_time";
export type CaddieGrade = "A" | "B" | "C";
export type EmploymentStatus = "active" | "probation" | "on_leave" | "resigned";
export type TeamType =
  | "caddie_squad"
  | "trainer_squad"
  | "assistant_squad"
  | "management";
export type CareerTrack = "specialist" | "training" | "management" | "executive";

export type RelationshipType =
  | "direct_supervisor"
  | "assigned_trainer"
  | "caddie_master"
  | "gom"
  | "team_coordinator";

export type HistoryEventType =
  | "hire"
  | "cd_code_change"
  | "position_change"
  | "grade_change"
  | "team_change"
  | "contract_change"
  | "manager_change"
  | "achievement"
  | "training_completed"
  | "assessment_completed"
  | "status_change"
  | "recognition";

export interface LanguageSkill {
  code: string;
  label: string;
  level: string;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  description?: string;
}

export interface Team {
  id: string;
  departmentId: string;
  code: string;
  name: string;
  teamType: TeamType;
  leadEmployeeId: string | null;
}

export interface Position {
  id: string;
  code: string;
  name: string;
  track: CareerTrack;
  levelOrder: number;
  isKeySuccessionRole: boolean;
  /** Trần Career Path & Cán bộ nguồn chỉ đến Caddie Master (GOM = false) */
  isInCareerPath: boolean;
  description?: string;
}

export interface Employee {
  id: string;
  userId: string | null;
  employeeCode: string;
  /** Mã số CD chuẩn hóa: 1 số thêm 0 (03), 2 số (78), 3 số (212). Tách biệt UUID để tái sử dụng an toàn. */
  cdCode: string | null;
  fullName: string;
  fullNameNormalized: string;
  avatarUrl: string | null;
  hireDate: string; // YYYY-MM-DD
  departmentId: string;
  teamId: string | null;
  positionId: string;
  contractType: ContractType;
  caddieGrade: CaddieGrade | null;
  employmentStatus: EmploymentStatus;
  educationLevel: string | null;
  languages: LanguageSkill[];
  personalityTags: string[];
  certificatesSummary: string[];
  /** Official approved EDP total score (1.00 - 5.00), subject to [Q8] RBAC */
  publicSkillRating: number | null;
  /** Public 1.0 - 5.0 stars synced from approved EDP cycle (Phase 7) */
  publicSkillStars: number | null;
  isPublicListed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeePrivateDetails {
  employeeId: string;
  dateOfBirth: string | null;
  gender: string | null;
  phone: string | null;
  personalEmail: string | null;
  nationalIdMasked: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  adminNotes: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

export interface ReportingLine {
  id: string;
  employeeId: string;
  managerEmployeeId: string;
  relationshipType: RelationshipType;
  isPrimary: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface EmployeeHistoryEvent {
  id: string;
  employeeId: string;
  eventType: HistoryEventType;
  eventDate: string;
  title: string;
  description: string | null;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  recordedBy: string | null;
  recordedByName: string | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  actorEmailSnapshot: string;
  actorRoleSnapshot: string;
  action: string;
  entityType: string;
  entityId: string | null;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  roles: RoleCode[];
  scopedTeamIds: string[];
  employeeId: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  /** Demo sandbox password (never exposed to client) */
  passwordPlainDemo?: string;
}

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  roles: RoleCode[];
  primaryRole: RoleCode;
  scopedTeamIds: string[];
  employeeId: string | null;
  mode: "supabase" | "sandbox";
}

// =============================================================================
// Phase 2: Phạt (Vi phạm theo số ngày), Đánh dấu Xin nghỉ & Xin đổi ca
// =============================================================================
export type AttendanceMarkType = "leave" | "shift_swap";

export interface PenaltyRecord {
  id: string;
  employeeId: string;
  cdCodeSnapshot: string | null;
  incidentDate: string; // YYYY-MM-DD (Ngày mắc lỗi)
  violationContent: string; // Nội dung lỗi
  penaltyDays: number; // Số ngày bị phạt (VD: 0.5, 1, 2, 3, 5; 0 nếu nhắc nhở)
  notes: string | null;
  recordedBy: string | null;
  recordedByName: string;
  recordedByRole: RoleCode | "system";
  isVoided: boolean;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceMark {
  id: string;
  employeeId: string;
  cdCodeSnapshot: string | null;
  markType: AttendanceMarkType; // "leave" (Xin nghỉ) | "shift_swap" (Xin đổi ca)
  markDate: string; // YYYY-MM-DD
  /** Tùy chọn khi shift_swap: CD đổi cùng (thống kê riêng là "Hỗ trợ đổi ca") */
  swapPartnerEmployeeId: string | null;
  swapPartnerCdCodeSnapshot: string | null;
  note: string | null;
  recordedBy: string | null;
  recordedByName: string;
  recordedByRole: RoleCode | "system";
  isVoided: boolean;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  createdAt: string;
}

export interface PenaltyRecordView extends PenaltyRecord {
  employeeName: string;
  employeeCdCode: string | null;
  teamCode: string | null;
  teamName: string | null;
  canVoid: boolean;
}

export interface AttendanceMarkView extends AttendanceMark {
  employeeName: string;
  employeeCdCode: string | null;
  teamCode: string | null;
  teamName: string | null;
  swapPartnerName: string | null;
  swapPartnerCdCode: string | null;
  canVoid: boolean;
}

export interface OpsAlertThresholds {
  penaltyCountPerMonth: number;
  penaltyDaysPerMonth: number;
  leaveCountPerMonth: number;
  shiftSwapCountPerMonth: number;
}

export interface OpsCaddieSummary {
  employeeId: string;
  cdCode: string | null;
  employeeCode: string;
  fullName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
  caddieGrade: CaddieGrade | null;
  employmentStatus: EmploymentStatus;
  penaltyCount: number;
  totalPenaltyDays: number;
  leaveCount: number;
  shiftSwapCount: number;
  swapSupportCount: number;
  alerts: string[];
  hasAlert: boolean;
}

export interface OpsTeamBreakdown {
  teamId: string;
  teamCode: string;
  teamName: string;
  caddieCount: number;
  penaltyCount: number;
  totalPenaltyDays: number;
  leaveCount: number;
  shiftSwapCount: number;
  swapSupportCount: number;
  alertCaddieCount: number;
}

export interface OpsMonthlyTrendPoint {
  month: string; // YYYY-MM
  label: string; // T12/2026
  penaltyCount: number;
  totalPenaltyDays: number;
  leaveCount: number;
  shiftSwapCount: number;
}

export interface OpsStatisticsResult {
  fromDate: string;
  toDate: string;
  thresholds: OpsAlertThresholds;
  totals: {
    caddiesInScope: number;
    caddiesWithActivity: number;
    caddiesWithAlert: number;
    penaltyCount: number;
    totalPenaltyDays: number;
    leaveCount: number;
    shiftSwapCount: number;
    swapSupportCount: number;
  };
  byCaddie: OpsCaddieSummary[];
  byTeam: OpsTeamBreakdown[];
  monthlyTrend: OpsMonthlyTrendPoint[];
  penalties: PenaltyRecordView[];
  attendanceMarks: AttendanceMarkView[];
}

export interface EmployeeOpsQuickSnapshot {
  penaltyCount: number;
  totalPenaltyDays: number;
  leaveCount: number;
  shiftSwapCount: number;
  swapSupportCount: number;
  hasAlert: boolean;
}

export interface EmployeeViewModel extends Omit<Employee, "publicSkillRating"> {
  teamCode: string | null;
  teamName: string | null;
  positionCode: string;
  positionName: string;
  directManagerId: string | null;
  directManagerName: string | null;
  experienceYears: number;
  /** Visible ONLY to GOM, Caddie Master, Tổ trưởng (own team), and Self (published) per [Q8] */
  edpTotalScore: number | null;
  canViewTotalScore: boolean;
  canViewPii: boolean;
  canEdit: boolean;
  canRecordOps: boolean;
  privateDetails: Partial<EmployeePrivateDetails> | null;
  /** Thống kê nhanh tháng hiện tại (Phạt / Nghỉ / Đổi ca) */
  currentMonthOps?: EmployeeOpsQuickSnapshot;
}

export interface PublicCaddieCard {
  id: string;
  cdCode: string;
  fullName: string;
  fullNameNormalized: string;
  avatarUrl: string | null;
  experienceYears: number;
  teamCode: string | null;
  teamName: string | null;
  positionName: string;
  caddieGrade: CaddieGrade | null;
  languages: LanguageSkill[];
  personalityTags: string[];
  publicSkillStars: number | null;
}
