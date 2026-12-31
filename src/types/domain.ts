export type RoleCode =
  | "gom"
  | "caddy_master"
  | "caddy_supervisor"
  | "caddy_assistant"
  | "caddy_trainer"
  | "department_secretary"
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
  | "fee_records:read"
  | "fee_records:sign_self"
  | "fee_records:sign_any"
  | "fee_records:void"
  | "fee_periods:manage"
  | "assessment_total_score:read"
  | "talent_9box:read"
  | "users:manage"
  | "users:manage_accounts"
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
  contractEndDate?: string | null;
  contractLabel?: string | null;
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
  mustChangePassword?: boolean;
  passwordChangedAt?: string | null;
  passwordResetBy?: string | null;
  passwordResetAt?: string | null;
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
  primaryTeamId?: string | null;
  employeeId: string | null;
  cdCode?: string | null;
  mustChangePassword?: boolean;
  mode: "postgres" | "supabase" | "sandbox";
}

// =============================================================================
// Phase 2: Phạt (Vi phạm theo số ngày), Đánh dấu Xin nghỉ & Xin đổi ca
// =============================================================================
export type AttendanceMarkType =
  | "leave"
  | "shift_swap"
  | "caddie_change_guest"
  | "caddie_change_self";
export type PenaltyMode = "days" | "custom";
export type PenaltyStatus =
  | "pending"
  | "resolved"
  | "report_submitted"
  | "report_missing";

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
  violationStatus: PenaltyStatus; // Trạng thái lỗi vi phạm
  supplements: PenaltySupplement[]; // Bổ sung xử lý phạt (có lý do, không ghi đè)
  notes: string | null;
  recordedBy: string | null;
  recordedByName: string;
  recordedByRole: RoleCode | "system";
  isVoided: boolean;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  clientRequestId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceMark {
  id: string;
  employeeId: string;
  cdCodeSnapshot: string | null;
  markType: AttendanceMarkType; // "leave" | "shift_swap" | "caddie_change_guest" | "caddie_change_self"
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
  clientRequestId?: string | null;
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

// =============================================================================
// Module Ký fee (FEE HÀNG NGÀY, FEE BOOKING, FEE ĐÈN ĐÊM · Chu kỳ 26–25)
// =============================================================================
export type FeeCategory = "daily" | "booking" | "night" | "booking_night";
export type FeeHoles = 9 | 18 | 27 | 36 | 45 | 54 | 63 | 72;
export type FeePeriodStatus = "open" | "locked";

export interface FeeEntry {
  id: string;
  employeeId: string;
  cdCodeSnapshot: string | null;
  feeDate: string; // YYYY-MM-DD
  feeCategory: FeeCategory;
  holes: FeeHoles;
  feeValue: number; // holes / 18 (0.5 -> 4.0)
  note: string | null;
  guestName?: string | null;
  bdcLast4?: string | null;
  cartNumber?: string | null;
  recordedBy: string | null;
  recordedByName: string;
  recordedByRole: RoleCode | "system";
  isVoided: boolean;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  clientRequestId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FeeEntryView extends FeeEntry {
  employeeCode: string;
  employeeName: string;
  employeeCdCode: string | null;
  teamCode: string | null;
  teamName: string | null;
  canVoid: boolean;
  canEdit: boolean;
}

export interface FeePeriodRecord {
  id: string;
  periodCode: string; // YYYY-MM (VD: 2026-12)
  startDate: string; // YYYY-MM-DD (26 tháng trước)
  endDate: string; // YYYY-MM-DD (25 tháng chốt)
  status: FeePeriodStatus;
  lockedBy: string | null;
  lockedByName: string | null;
  lockedAt: string | null;
  unlockReason: string | null;
  updatedAt: string;
}

export interface FeeCaddiePeriodSummary {
  employeeId: string;
  employeeCode: string;
  cdCode: string | null;
  fullName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
  gender: string | null;
  positionCode: string;
  positionName: string;
  contractType: ContractType;
  dailyByDate: Record<string, number>;
  bookingByDate: Record<string, number>;
  nightByDate: Record<string, number>;
  dailyTotal: number;
  bookingTotal: number;
  nightTotal: number;
  grandTotal: number;
  totalHoles: number;
  entryCount: number;
}

export interface FeeDailySummary {
  feeDate: string; // YYYY-MM-DD
  caddieCount: number;
  entryCount: number;
  totalHoles: number;
  dailyFee: number;
  bookingEntries: number;
  bookingFee: number;
  nightEntries: number;
  nightFee: number;
}

export interface FeePersonalRank {
  rank: number;
  totalRanked: number;
}

export interface FeePeriodOverview {
  periodCode: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
  dates: Array<{ iso: string; day: number; isPrevMonth: boolean }>;
  periodRecord: FeePeriodRecord;
  totals: {
    entryCount: number;
    totalHoles: number;
    totalFee: number;
    dailyEntries: number;
    dailyFee: number;
    bookingEntries: number;
    bookingFee: number;
    nightEntries: number;
    nightFee: number;
    todayEntries: number;
  };
  byDate: Record<string, FeeDailySummary>;
  selectedDate: string | null;
  entries: FeeEntryView[];
  byCaddie: FeeCaddiePeriodSummary[];
  myFeeRank?: FeePersonalRank | null;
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
  guestRequestedChangeCount: number;
  selfRequestedChangeCount: number;
  caddieChangeCount: number;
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
  guestRequestedChangeCount: number;
  selfRequestedChangeCount: number;
  caddieChangeCount: number;
  alertCaddieCount: number;
}

export interface OpsMonthlyTrendPoint {
  month: string; // YYYY-MM
  label: string; // T12/2026
  penaltyCount: number;
  totalPenaltyDays: number;
  leaveCount: number;
  shiftSwapCount: number;
  guestRequestedChangeCount: number;
  selfRequestedChangeCount: number;
  caddieChangeCount: number;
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
    guestRequestedChangeCount: number;
    selfRequestedChangeCount: number;
    caddieChangeCount: number;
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
  guestRequestedChangeCount?: number;
  selfRequestedChangeCount?: number;
  caddieChangeCount?: number;
  hasAlert: boolean;
}

export interface EmployeeViewModel extends Omit<Employee, "publicSkillRating"> {
  teamCode: string | null;
  teamName: string | null;
  positionCode: string;
  positionName: string;
  directManagerId: string | null;
  directManagerCdCode?: string | null;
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

export type AssessmentCycleType = "monthly" | "periodic" | "new_caddie_onboarding";

export type FrameworkScoringMode = "criteria_average" | "group_direct";
export type FrameworkScope = "monthly" | "periodic";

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
  /** Nhóm điểm cộng (VD: Khen thưởng +5% ốp thẳng vào tổng điểm, không chia mẫu số 100%) */
  isBonus?: boolean;
  /** Nhóm còn hiệu lực áp dụng (false = ẩn khỏi khung mới nhưng bảo toàn lịch sử cũ) */
  isActive?: boolean;
  /** Nếu rỗng/null -> áp dụng cho tất cả; nếu có giá trị -> chỉ áp dụng cho teamType tương ứng */
  applicableTeamTypes?: TeamType[] | null;
  criteria: CompetencyCriterion[];
}

export interface CompetencyFramework {
  id: string;
  code: string;
  name: string;
  versionLabel: string;
  description: string;
  scoringMode?: FrameworkScoringMode;
  frameworkScope?: FrameworkScope;
  isActive: boolean;
  isLocked: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  groups: CompetencyGroup[];
}

export type AssessmentPeriodType = "monthly" | "quarterly" | "semi_annual" | "annual";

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
  /** Khóa kỳ tháng YYYY-MM (VD: 2026-12 tương ứng 26/11/2026 – 25/12/2026) */
  periodKey?: string | null;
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
  isBonus?: boolean;
  selfScore: number | null;
  managerScore: number | null;
  trainerScore: number | null;
  scoredCriteriaCount: number;
  naCriteriaCount: number;
  totalCriteriaCount: number;
}

export interface ScoringSummary {
  totalScore: number | null;
  baseScore?: number | null;
  bonusPoints?: number;
  bonusAwarded?: boolean;
  percentOfFive?: number | null;
  groups: Array<{
    groupId: string;
    groupCode: string;
    groupName: string;
    weightPercent: number;
    isBonus?: boolean;
    score: number | null;
    scoredCriteriaCount: number;
    naCriteriaCount: number;
    totalCriteriaCount: number;
  }>;
  answeredCount: number;
  naCount: number;
  totalCriteriaCount: number;
}

export interface OpsReferenceAttendanceItem {
  id: string;
  markType: AttendanceMarkType;
  markDate: string;
  reason: string | null;
  swapWithEmployeeName: string | null;
}

export interface OpsReferenceSnapshot {
  fromDate: string;
  toDate: string;
  penaltyCount: number;
  totalPenaltyDays: number;
  leaveCount: number;
  shiftSwapCount: number;
  swapSupportCount: number;
  guestRequestedChangeCount?: number;
  selfRequestedChangeCount?: number;
  caddieChangeCount?: number;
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
  recentAttendanceMarks?: OpsReferenceAttendanceItem[];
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
  bonusAwarded?: boolean;
  bonusNote?: string | null;
  generalComment?: string | null;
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
  contractType: ContractType;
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
    swapSupportCount?: number;
    guestRequestedChangeCount?: number;
    selfRequestedChangeCount?: number;
    caddieChangeCount?: number;
    hasAlert?: boolean;
  };
  bonusAwarded?: boolean;
  bonusNote?: string | null;
  generalComment?: string | null;
  groupScores?: GroupScoreBreakdown[];
  canEditManager?: boolean;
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
  trainingEvidence?: TrainingEvidenceItem[];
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

// =============================================================================
// Phase 4: IDP tự động theo Gap, Mentor Assignment, Đào tạo & Onboarding
// =============================================================================
export type IdpPlanStatus = "draft" | "active" | "completed" | "cancelled";
export type IdpGoalStatus = "draft" | "in_progress" | "completed" | "cancelled";
export type IdpLogActionType =
  | "status_change"
  | "mentor_checkin"
  | "approved"
  | "mentor_assigned";

export interface IdpPlan {
  id: string;
  employeeId: string;
  sourceCycleId: string | null;
  title: string;
  status: IdpPlanStatus;
  thresholdScore: number;
  createdBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdpGoal {
  id: string;
  planId: string;
  employeeId: string;
  criteriaId: string | null;
  criteriaCode: string | null;
  criteriaName: string | null;
  groupCode: string | null;
  currentScore: number | null;
  targetScore: number;
  title: string;
  actionPlan: string;
  mentorEmployeeId: string | null;
  dueDate: string; // YYYY-MM-DD
  status: IdpGoalStatus;
  progressPercent: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdpProgressLog {
  id: string;
  goalId: string;
  actorUserId: string | null;
  actorName: string;
  actorRole: RoleCode | "system";
  actionType: IdpLogActionType;
  previousStatus: IdpGoalStatus | null;
  newStatus: IdpGoalStatus;
  progressPercent: number;
  note: string | null;
  createdAt: string;
}

export interface IdpGoalView extends IdpGoal {
  planTitle: string;
  planStatus: IdpPlanStatus;
  employeeCdCode: string | null;
  employeeCode: string;
  employeeName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
  mentorCdCode: string | null;
  mentorName: string | null;
  isOverdue: boolean;
  daysOverdue: number;
  logs: IdpProgressLog[];
  canEdit: boolean;
  canApprove: boolean;
  canMentorCheckin: boolean;
}

export type TrainingCourseDeliveryMethod = "classroom" | "on_field" | "blended";

export interface TrainingCourseContentItem {
  code: string;
  groupCode: string;
  label: string;
}

export interface TrainingCourse {
  id: string;
  code: string;
  title: string;
  description: string;
  competencyGroupCode: string;
  linkedMilestone: TrainingMilestoneCode | null;
  trainingContentItems: TrainingCourseContentItem[];
  targetAudiences: string[];
  deliveryMethod: TrainingCourseDeliveryMethod;
  durationHours: number;
  passScore: number;
  isMandatoryOnboarding: boolean;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CourseEnrollmentStatus =
  | "enrolled"
  | "in_progress"
  | "completed"
  | "failed";

export interface CourseEnrollment {
  id: string;
  courseId: string;
  employeeId: string;
  status: CourseEnrollmentStatus;
  preTestScore: number | null;
  postTestScore: number | null;
  completedAt: string | null;
  instructorUserId: string | null;
  instructorName: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourseEnrollmentView extends CourseEnrollment {
  courseCode: string;
  courseTitle: string;
  competencyGroupCode: string;
  linkedMilestone: TrainingMilestoneCode | null;
  passScore: number;
  employeeCdCode: string | null;
  employeeName: string;
  teamCode: string | null;
  deltaScore: number | null;
}

export type TrainingSessionStatus = "in_progress" | "completed" | "cancelled";

export type TrainingFollowUpStatus = "passed" | "needs_follow_up" | "failed";

export type TrainingReportStatus = "pending" | "submitted";

export interface TrainingCriterionScoreItem {
  code: string;
  groupCode: string;
  label: string;
  score: 1 | 2 | 3 | 4 | 5 | null;
}

export interface TrainingSession {
  id: string;
  courseId: string | null;
  title: string;
  sessionDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD (đợt nhiều ngày trong tuần)
  deliveryMethod: TrainingCourseDeliveryMethod;
  competencyGroupCode: string;
  linkedMilestone: TrainingMilestoneCode | null;
  contentItems: TrainingCourseContentItem[];
  trainerUserId: string | null;
  trainerName: string;
  status: TrainingSessionStatus;
  summaryNote: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrainingSessionReport {
  id: string;
  sessionId: string;
  employeeId: string;
  reportStatus: TrainingReportStatus;
  criterionScores: TrainingCriterionScoreItem[];
  overallScore: number | null; // 1.00 - 5.00
  followUpStatus: TrainingFollowUpStatus;
  achievedNotes: string;
  improvementNotes: string;
  preTestScore: number | null; // 0 - 100 (tùy chọn)
  postTestScore: number | null; // 0 - 100 (tùy chọn)
  trainerUserId: string | null;
  trainerName: string;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrainingSessionReportView extends TrainingSessionReport {
  sessionTitle: string;
  sessionDate: string;
  sessionEndDate: string | null;
  deliveryMethod: TrainingCourseDeliveryMethod;
  courseId: string | null;
  courseCode: string | null;
  courseTitle: string | null;
  competencyGroupCode: string;
  linkedMilestone: TrainingMilestoneCode | null;
  employeeCdCode: string | null;
  employeeName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
  caddieGrade: CaddieGrade | null;
  deltaScore: number | null;
}

export interface TrainingSessionView extends TrainingSession {
  courseCode: string | null;
  courseTitle: string | null;
  reports: TrainingSessionReportView[];
  totalParticipants: number;
  submittedReportsCount: number;
  pendingReportsCount: number;
  needsFollowUpCount: number;
  averageScore: number | null;
}

export interface CaddieTrainingHandoverSummary {
  employeeId: string;
  cdCode: string | null;
  fullName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
  caddieGrade: CaddieGrade | null;
  latestReport: TrainingSessionReportView;
  totalSessionsCount: number;
  lowScoreCriteria: TrainingCriterionScoreItem[];
}

export type OnboardingCategory =
  | "safety"
  | "uniform"
  | "mentor"
  | "cd_code"
  | "assessment_30d"
  | "course";

export type OnboardingItemStatus = "pending" | "in_progress" | "completed";

export interface OnboardingChecklistItem {
  id: string;
  employeeId: string;
  itemKey: string;
  title: string;
  category: OnboardingCategory;
  linkedCourseId: string | null;
  linkedMilestone: TrainingMilestoneCode | null;
  dueDate: string;
  status: OnboardingItemStatus;
  completedBy: string | null;
  completedByName: string | null;
  completedAt: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingEmployeeSummary {
  employeeId: string;
  cdCode: string | null;
  employeeCode: string;
  fullName: string;
  teamCode: string | null;
  teamName: string | null;
  hireDate: string;
  employmentStatus: EmploymentStatus;
  completedCount: number;
  totalCount: number;
  items: OnboardingChecklistItem[];
}

export interface TrainingEvidenceItem {
  sourceType: "course" | "idp_mentor" | "training_report";
  title: string;
  competencyGroupCode: string | null;
  criteriaId: string | null;
  criteriaCode: string | null;
  summary: string;
  completedAt: string | null;
  preTestScore: number | null;
  postTestScore: number | null;
  overallScore?: number | null;
  achievedNotes?: string | null;
  improvementNotes?: string | null;
  mentorName: string | null;
}

// =============================================================================
// Phase 5: Career Path (trần Caddie Master), 9-Box, Succession & Delta View
// =============================================================================
export type TalentBand = "low" | "medium" | "high";

export type NineBoxCode =
  | "B1"
  | "B2"
  | "B3"
  | "B4"
  | "B5"
  | "B6"
  | "B7"
  | "B8"
  | "B9";

export type PotentialCriterionCode =
  | "POT1"
  | "POT2"
  | "POT3"
  | "POT4"
  | "POT5"
  | "POT6"
  | "POT7"
  | "POT8";

export interface PotentialAssessment {
  id: string;
  employeeId: string;
  cycleId: string | null;
  criteriaScores: Record<PotentialCriterionCode, 1 | 2 | 3 | 4 | 5>;
  potentialScore: number;
  potentialBand: TalentBand;
  notes: string | null;
  assessedBy: string | null;
  assessedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface NineBoxPlacement {
  id: string;
  employeeId: string;
  cycleId: string | null;
  performanceBand: TalentBand;
  potentialBand: TalentBand;
  boxCode: NineBoxCode;
  performanceScore: number | null;
  potentialScore: number;
  isManualOverride: boolean;
  overrideReason: string | null;
  updatedBy: string | null;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface NineBoxAuditLog {
  id: string;
  placementId: string;
  employeeId: string;
  fromBoxCode: NineBoxCode | null;
  toBoxCode: NineBoxCode;
  reason: string;
  actorUserId: string | null;
  actorName: string;
  createdAt: string;
}

export interface AssessmentDeltaView {
  latestCycleId: string | null;
  latestCycleName: string | null;
  latestScore: number | null;
  previousCycleId: string | null;
  previousCycleName: string | null;
  previousScore: number | null;
  delta: number | null;
  direction: "up" | "down" | "flat" | "none";
  groupDeltas: Array<{
    groupCode: string;
    groupName: string;
    latestScore: number | null;
    previousScore: number | null;
    delta: number | null;
    direction: "up" | "down" | "flat" | "none";
  }>;
}

export interface NineBoxCardView extends NineBoxPlacement {
  cdCode: string | null;
  employeeCode: string;
  fullName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
  positionCode: string;
  positionName: string;
  caddieGrade: CaddieGrade | null;
  deltaView: AssessmentDeltaView | null;
}

export type SuccessionTargetPositionCode =
  | "TEAM_LEADER"
  | "CADDIE_SUPERVISOR"
  | "CADDIE_MASTER";

export type SuccessionReadiness =
  | "ready_now"
  | "ready_1_2_years"
  | "developing";

export type SuccessionPlanStatus = "nominated" | "approved" | "rejected";

export interface SuccessionPlan {
  id: string;
  targetPositionCode: SuccessionTargetPositionCode;
  targetTeamId: string | null;
  candidateEmployeeId: string;
  readiness: SuccessionReadiness;
  status: SuccessionPlanStatus;
  notes: string | null;
  nominatedBy: string | null;
  nominatedByName: string;
  approvedBy: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SuccessionPlanView extends SuccessionPlan {
  targetPositionLabel: string;
  targetTeamName: string | null;
  candidateCdCode: string | null;
  candidateEmployeeCode: string;
  candidateName: string;
  candidatePositionName: string;
  candidateGrade: CaddieGrade | null;
  candidateTeamName: string | null;
  candidateEdpScore: number | null;
}

export interface SuccessionSlotOverview {
  slotKey: string;
  targetPositionCode: SuccessionTargetPositionCode;
  targetTeamId: string | null;
  slotLabel: string;
  incumbentName: string | null;
  candidates: SuccessionPlanView[];
  approvedCount: number;
  zeroCandidateAlert: boolean;
}

export interface CareerPathRequirement {
  key: string;
  label: string;
  met: boolean;
  currentText: string;
  requiredText: string;
}

export interface CareerPathStepView {
  stepOrder: number;
  positionCode: string;
  label: string;
  isCurrent: boolean;
  isReached: boolean;
  isNextTarget: boolean;
  requirementsForStep: CareerPathRequirement[];
}

export interface CareerPathProfile {
  employeeId: string;
  cdCode: string | null;
  fullName: string;
  currentPositionCode: string;
  currentPositionName: string;
  caddieGrade: CaddieGrade | null;
  isOutsideLadder: boolean;
  ceilingNote: string;
  tenureMonths: number;
  latestEdpScore: number | null;
  penaltyDaysLast6Months: number;
  completedCourseCodes: string[];
  steps: CareerPathStepView[];
  nextStepRequirements: CareerPathRequirement[];
  deltaView: AssessmentDeltaView;
}

export type NotificationType =
  | "assessment_due"
  | "assessment_published"
  | "idp_overdue"
  | "mentor_assigned"
  | "penalty_supplement_needed"
  | "system_alert";

export type NotificationSeverity = "info" | "warning" | "urgent";

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  dedupeKey: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export type ProfileChangeRequestStatus = "pending" | "approved" | "rejected";

export interface ProfileSelfUpdatePayload {
  phone?: string | null;
  personalEmail?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  educationLevel?: string | null;
  personalityTags?: string[] | null;
}

export interface ProfileChangeRequest {
  id: string;
  employeeId: string;
  requestedBy: string;
  requestedFields: ProfileSelfUpdatePayload;
  previousFields: ProfileSelfUpdatePayload;
  note: string | null;
  status: ProfileChangeRequestStatus;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileChangeRequestView extends ProfileChangeRequest {
  cdCode: string | null;
  employeeCode: string;
  employeeName: string;
  teamId: string | null;
  teamName: string | null;
  requestedByName: string;
  canReview: boolean;
}

export type AnnouncementPriority = "normal" | "important";

export interface BulletinAnnouncement {
  id: string;
  title: string;
  content: string;
  priority: AnnouncementPriority;
  isPinned: boolean;
  expiresAt: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}
