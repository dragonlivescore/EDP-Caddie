export type RoleCode =
  | "system_admin"
  | "caddy_manager"
  | "caddy_supervisor"
  | "caddy_trainer"
  | "caddy_assistant"
  | "hr"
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
  | "qr:verify"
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
export type CareerTrack = "specialist" | "training" | "management";

export type RelationshipType =
  | "direct_supervisor"
  | "assigned_trainer"
  | "caddie_master"
  | "team_coordinator";

export type HistoryEventType =
  | "hire"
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
  description?: string;
}

export interface Employee {
  id: string;
  userId: string | null;
  employeeCode: string;
  bibNumber: string | null;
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
  /** Public 1.0 - 5.0 stars synced from approved EDP cycle; null = chưa có kỳ đánh giá */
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
  /** Demo sandbox password hash (never exposed to client) */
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

export interface EmployeeViewModel extends Omit<Employee, "publicSkillRating"> {
  teamCode: string | null;
  teamName: string | null;
  positionCode: string;
  positionName: string;
  directManagerId: string | null;
  directManagerName: string | null;
  experienceYears: number;
  /** Visible ONLY to Caddie Master, Tổ trưởng (own team), and Self (published) per [Q8] */
  edpTotalScore: number | null;
  canViewTotalScore: boolean;
  canViewPii: boolean;
  canEdit: boolean;
  privateDetails: Partial<EmployeePrivateDetails> | null;
}

export interface PublicCaddieCard {
  id: string;
  bibNumber: string;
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
