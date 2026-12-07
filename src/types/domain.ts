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
  | "audit_logs:read"
  | "frameworks:read"
  | "frameworks:write"
  | "assessments:read"
  | "assessments:manage"
  | "assessments:evaluate"
  | "assessments:calibrate"
  | "assessments:approve_final"
  | "assessments:unlock";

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
export type PenaltyMode = "days" | "custom";

export interface PenaltySupplement {
  id: string;
  penaltyId: string;
  supplementMode: PenaltyMode;
  additionalPenaltyDays: number;
  customHandling: string | null;
  reason: string;
  recordedBy: string | null;
  recordedByName: string;
  recordedByRole: RoleCode | "system";
  createdAt: string;
}

export interface PenaltyRecord {
  id: string;
  employeeId: string;
  cdCodeSnapshot: string | null;
  incidentDate: string; // YYYY-MM-DD (Ngày mắc lỗi)
  violationContent: string; // Nội dung lỗi
  penaltyMode: PenaltyMode;
  penaltyDays: number; // Số ngày bị phạt (VD: 0.5, 1, 2, 3, 5; 0 nếu nhắc nhở hoặc xử lý Khác)
  customHandling: string | null; // Hình thức xử lý thủ công khi chọn "Khác"
  supplements: PenaltySupplement[]; // Bổ sung xử lý phạt (có lý do, không ghi đè)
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
  effectivePenaltyDays: number;
  canVoid: boolean;
  canSupplement: boolean;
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

// =============================================================================
// Phase 3: Khung năng lực & Quy trình Đánh giá 11 bước (EDP Core)
// =============================================================================
export interface BehaviorIndicator {
  level: 1 | 2 | 3 | 4 | 5;
  levelLabel: string;
  behaviorDescription: string;
}

export type TrainingMilestoneCode =
  | "M1_ORIENTATION"
  | "M2_GOLF_BASICS"
  | "M3_CART_SAFETY"
  | "M4_FIELD_PRACTICE";

export interface MilestoneUnlockEvent {
  milestone: TrainingMilestoneCode;
  unlockedAt: string;
  unlockedBy: string | null;
  unlockedByName: string;
  note: string | null;
}

export type AssessmentCycleType = "periodic" | "new_caddie_onboarding";

export interface CompetencyCriterion {
  id: string;
  groupId: string;
  code: string;
  name: string;
  description: string;
  weightInGroup: number;
  displayOrder: number;
  isRequired: boolean;
  allowNa: boolean;
  evaluatedByTrainer: boolean;
  trainingMilestone?: TrainingMilestoneCode | null;
  behaviorIndicators: BehaviorIndicator[];
}

export interface CompetencyGroup {
  id: string;
  frameworkId: string;
  code: "A" | "B" | "C" | "D" | "E" | string;
  name: string;
  description: string;
  weightPercent: number;
  displayOrder: number;
  opsReferenceEnabled: boolean;
  /** Nếu rỗng/null -> áp dụng cho tất cả; nếu có giá trị -> chỉ áp dụng cho teamType tương ứng (VD: assistant_squad, trainer_squad) */
  applicableTeamTypes?: TeamType[] | null;
  criteria: CompetencyCriterion[];
}

export interface CompetencyFramework {
  id: string;
  code: string;
  name: string;
  versionLabel: string;
  description: string;
  isActive: boolean;
  isLocked: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  groups: CompetencyGroup[];
}

export type AssessmentPeriodType = "quarterly" | "semi_annual" | "annual";

export type AssessmentCycleStatus =
  | "draft"
  | "open"
  | "self_review"
  | "manager_review"
  | "calibration"
  | "pending_gom_approval"
  | "published"
  | "locked";

export type AssessmentAssignmentStatus =
  | "not_started"
  | "self_in_progress"
  | "self_submitted"
  | "manager_in_progress"
  | "manager_submitted"
  | "revision_requested"
  | "calibrated"
  | "published"
  | "acknowledged"
  | "appealed";

export type AssessmentResponderType = "self" | "manager" | "trainer";

export type AssessmentEvidenceType =
  | "observation"
  | "ops_record"
  | "training_record"
  | "incident_report"
  | "peer_note";

export interface AssessmentCycle {
  id: string;
  code: string;
  name: string;
  cycleType: AssessmentCycleType;
  periodType: AssessmentPeriodType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  selfReviewDeadline: string | null;
  managerReviewDeadline: string | null;
  frameworkId: string;
  status: AssessmentCycleStatus;
  penaltyDeductionMode: "reference_only" | "formula_active";
  createdBy: string | null;
  publishedBy: string | null;
  publishedAt: string | null;
  lockedBy: string | null;
  lockedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GroupScoreBreakdown {
  groupId: string;
  groupCode: string;
  groupName: string;
  weightPercent: number;
  selfScore: number | null;
  managerScore: number | null;
  trainerScore: number | null;
  scoredCriteriaCount: number;
  naCriteriaCount: number;
  totalCriteriaCount: number;
}

export interface ScoringSummary {
  totalScore: number | null;
  groups: Array<{
    groupId: string;
    groupCode: string;
    groupName: string;
    weightPercent: number;
    score: number | null;
    scoredCriteriaCount: number;
    naCriteriaCount: number;
    totalCriteriaCount: number;
  }>;
  answeredCount: number;
  naCount: number;
  totalCriteriaCount: number;
}

export interface OpsReferenceSnapshot {
  fromDate: string;
  toDate: string;
  penaltyCount: number;
  totalPenaltyDays: number;
  leaveCount: number;
  shiftSwapCount: number;
  swapSupportCount: number;
  hasAlert: boolean;
  alerts: string[];
  recentPenalties: Array<{
    id: string;
    incidentDate: string;
    violationContent: string;
    penaltyMode: PenaltyMode;
    penaltyDays: number;
    effectivePenaltyDays: number;
    customHandling: string | null;
    supplementsCount: number;
  }>;
}

export interface AssessmentAssignment {
  id: string;
  cycleId: string;
  employeeId: string;
  evaluatorEmployeeId: string | null;
  trainerEmployeeId: string | null;
  evaluatorRoleType: "direct_supervisor" | "gom" | "caddie_master";
  status: AssessmentAssignmentStatus;
  selfTotalScore: number | null;
  managerTotalScore: number | null;
  calibratedTotalScore: number | null;
  finalTotalScore: number | null;
  groupScoresJson: GroupScoreBreakdown[];
  opsSnapshotJson: OpsReferenceSnapshot | null;
  unlockedMilestones: TrainingMilestoneCode[];
  milestoneHistory: MilestoneUnlockEvent[];
  revisionNote: string | null;
  selfSubmittedAt: string | null;
  managerSubmittedAt: string | null;
  acknowledgedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssessmentResponse {
  id: string;
  assignmentId: string;
  criteriaId: string;
  responderType: AssessmentResponderType;
  responderUserId: string | null;
  score: 1 | 2 | 3 | 4 | 5 | null;
  isNa: boolean;
  comment: string;
  updatedAt: string;
}

export interface AssessmentEvidence {
  id: string;
  assignmentId: string;
  criteriaId: string;
  responderType: AssessmentResponderType;
  evidenceType: AssessmentEvidenceType;
  title: string;
  description: string | null;
  referenceUrl: string | null;
  recordedBy: string | null;
  recordedByName: string;
  createdAt: string;
}

export interface CalibrationRecord {
  id: string;
  assignmentId: string;
  previousScore: number | null;
  calibratedScore: number;
  rationale: string;
  calibratedBy: string | null;
  calibratedByName: string;
  createdAt: string;
}

export interface AssessmentApproval {
  id: string;
  cycleId: string;
  approvalStep:
    | "cd_master_review"
    | "calibration_confirm"
    | "gom_final_approve"
    | "cycle_lock";
  decision: "approved" | "returned";
  note: string | null;
  approvedBy: string | null;
  approvedByName: string;
  approvedByRole: RoleCode | "system";
  createdAt: string;
}

export interface AssessmentAppeal {
  id: string;
  assignmentId: string;
  employeeId: string;
  reason: string;
  status: "pending" | "accepted" | "rejected";
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface CycleUnlockLog {
  id: string;
  cycleId: string;
  reason: string;
  unlockedBy: string | null;
  unlockedByName: string;
  unlockedByRole: RoleCode | "system";
  createdAt: string;
}

export interface AssessmentCycleView extends AssessmentCycle {
  frameworkName: string;
  frameworkVersion: string;
  totalAssignments: number;
  selfSubmittedCount: number;
  managerSubmittedCount: number;
  calibratedCount: number;
  publishedOrAcknowledgedCount: number;
  largeDiscrepancyCount: number;
  pendingAppealsCount: number;
  approvals: AssessmentApproval[];
  unlockLogs: CycleUnlockLog[];
}

export interface AssessmentAssignmentListItem {
  id: string;
  cycleId: string;
  employeeId: string;
  cdCode: string | null;
  employeeCode: string;
  employeeName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
  teamType: TeamType | null;
  positionCode: string;
  positionName: string;
  caddieGrade: CaddieGrade | null;
  showStarBadge: boolean;
  unlockedMilestones: TrainingMilestoneCode[];
  evaluatorEmployeeId: string | null;
  evaluatorName: string | null;
  evaluatorRoleType: "direct_supervisor" | "gom" | "caddie_master";
  trainerEmployeeId: string | null;
  trainerName: string | null;
  status: AssessmentAssignmentStatus;
  selfTotalScore: number | null;
  managerTotalScore: number | null;
  calibratedTotalScore: number | null;
  finalTotalScore: number | null;
  discrepancyGap: number;
  isLargeDiscrepancy: boolean;
  canViewTotalScore: boolean;
  opsQuick: {
    penaltyCount: number;
    totalPenaltyDays: number;
    leaveCount: number;
    shiftSwapCount: number;
  };
  revisionNote: string | null;
  pendingAppealCount: number;
  selfSubmittedAt: string | null;
  managerSubmittedAt: string | null;
  acknowledgedAt: string | null;
}

export interface AssessmentAssignmentDetail {
  assignment: AssessmentAssignmentListItem;
  cycle: AssessmentCycle;
  framework: CompetencyFramework;
  groupScores: GroupScoreBreakdown[];
  opsSnapshot: OpsReferenceSnapshot;
  selfResponses: AssessmentResponse[];
  managerResponses: AssessmentResponse[];
  trainerResponses: AssessmentResponse[];
  evidence: AssessmentEvidence[];
  calibrationRecords: CalibrationRecord[];
  appeals: AssessmentAppeal[];
  permissions: {
    canEditSelf: boolean;
    canEditManager: boolean;
    canEditTrainer: boolean;
    canRequestRevision: boolean;
    canCalibrate: boolean;
    canAcknowledgeOrAppeal: boolean;
    canResolveAppeal: boolean;
    canManageMilestones: boolean;
    canSeeManagerScores: boolean;
    canSeeTotalScore: boolean;
  };
}

export interface CalibrationTeamSummary {
  teamId: string;
  teamCode: string;
  teamName: string;
  totalCount: number;
  scoredCount: number;
  calibratedCount: number;
  avgSelfScore: number | null;
  avgManagerScore: number | null;
  avgEffectiveScore: number | null;
  minScore: number | null;
  maxScore: number | null;
  largeDiscrepancyCount: number;
}

export interface CalibrationOverview {
  cycleId: string;
  teams: CalibrationTeamSummary[];
  bandDistribution: Array<{
    bandKey: string;
    label: string;
    count: number;
    percent: number;
  }>;
  flaggedAssignments: AssessmentAssignmentListItem[];
}
