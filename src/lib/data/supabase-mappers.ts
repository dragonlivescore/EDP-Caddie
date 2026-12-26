import { normalizePenaltyStatus } from "@/lib/ops/penalty-status";
import type {
  AssessmentAppeal,
  AssessmentApproval,
  AssessmentAssignment,
  AssessmentAssignmentStatus,
  AssessmentCycle,
  AssessmentCycleStatus,
  AssessmentCycleType,
  AssessmentEvidence,
  AssessmentEvidenceType,
  AssessmentPeriodType,
  AssessmentResponderType,
  AssessmentResponse,
  AttendanceMark,
  AttendanceMarkType,
  AuditLogEntry,
  BehaviorIndicator,
  CaddieGrade,
  CalibrationRecord,
  CareerTrack,
  CompetencyCriterion,
  CompetencyFramework,
  CompetencyGroup,
  ContractType,
  CycleUnlockLog,
  Department,
  Employee,
  EmployeeHistoryEvent,
  EmployeePrivateDetails,
  EmploymentStatus,
  GroupScoreBreakdown,
  HistoryEventType,
  LanguageSkill,
  MilestoneUnlockEvent,
  OpsReferenceSnapshot,
  PenaltyMode,
  PenaltyRecord,
  PenaltySupplement,
  Position,
  ProfileChangeRequest,
  ProfileSelfUpdatePayload,
  RelationshipType,
  ReportingLine,
  RoleCode,
  Team,
  TeamType,
  TrainingMilestoneCode,
  UserAccount,
} from "@/types/domain";

export type SqlRow = Record<string, unknown>;

function str(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : val == null ? fallback : String(val);
}

function nullableStr(val: unknown): string | null {
  return typeof val === "string" ? val : val == null ? null : String(val);
}

function bool(val: unknown, fallback = false): boolean {
  return typeof val === "boolean" ? val : fallback;
}

function num(val: unknown, fallback = 0): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function nullableNum(val: unknown): number | null {
  if (val == null || val === "") return null;
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function strArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((item) => String(item));
  }
  return [];
}

function objOrNull(val: unknown): Record<string, unknown> | null {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return null;
}

export function rowToDepartment(row: SqlRow): Department {
  return {
    id: str(row.id),
    code: str(row.code),
    name: str(row.name),
    description: nullableStr(row.description) ?? undefined,
  };
}

export function rowToTeam(row: SqlRow): Team {
  return {
    id: str(row.id),
    departmentId: str(row.department_id),
    code: str(row.code),
    name: str(row.name),
    teamType: (str(row.team_type, "caddie_squad") as TeamType),
    leadEmployeeId: nullableStr(row.lead_employee_id),
  };
}

export function rowToPosition(row: SqlRow): Position {
  return {
    id: str(row.id),
    code: str(row.code),
    name: str(row.name),
    track: str(row.track, "specialist") as CareerTrack,
    levelOrder: num(row.level_order, 1),
    isKeySuccessionRole: bool(row.is_key_succession_role, false),
    isInCareerPath: bool(row.is_in_career_path, true),
    description: nullableStr(row.description) ?? undefined,
  };
}

export function rowToUserAccount(params: {
  userRow: SqlRow;
  roleRows: Array<{
    user_id?: unknown;
    scope_team_id?: unknown;
    roles?: { code?: unknown } | Array<{ code?: unknown }> | null;
    role_code?: unknown;
  }>;
  employeeId: string | null;
}): UserAccount {
  const { userRow, roleRows, employeeId } = params;
  const roles: RoleCode[] = [];
  const scopedTeamIds: string[] = [];

  for (const r of roleRows) {
    let code: RoleCode | undefined;
    if (typeof r.role_code === "string") {
      code = r.role_code as RoleCode;
    } else if (Array.isArray(r.roles)) {
      const first = r.roles[0]?.code;
      if (typeof first === "string") code = first as RoleCode;
    } else if (r.roles && typeof r.roles === "object" && typeof r.roles.code === "string") {
      code = r.roles.code as RoleCode;
    }
    if (code && !roles.includes(code)) {
      roles.push(code);
    }
    const teamId = nullableStr(r.scope_team_id);
    if (teamId && !scopedTeamIds.includes(teamId)) {
      scopedTeamIds.push(teamId);
    }
  }

  return {
    id: str(userRow.id),
    email: str(userRow.email),
    fullName: str(userRow.full_name),
    roles,
    scopedTeamIds,
    employeeId,
    isActive: bool(userRow.is_active, true),
    lastLoginAt: nullableStr(userRow.last_login_at),
    mustChangePassword: bool(userRow.must_change_password, false),
    passwordChangedAt: nullableStr(userRow.password_changed_at),
    passwordResetBy: nullableStr(userRow.password_reset_by),
    passwordResetAt: nullableStr(userRow.password_reset_at),
    createdAt: str(userRow.created_at),
  };
}

export function rowToEmployee(row: SqlRow): Employee {
  const languagesRaw = Array.isArray(row.languages)
    ? (row.languages as LanguageSkill[])
    : [];
  const certsRaw = Array.isArray(row.certificates_summary)
    ? (row.certificates_summary as unknown[]).map((c) => String(c))
    : [];

  return {
    id: str(row.id),
    userId: nullableStr(row.user_id),
    employeeCode: str(row.employee_code),
    cdCode: nullableStr(row.cd_code),
    fullName: str(row.full_name),
    fullNameNormalized: str(row.full_name_normalized),
    avatarUrl: nullableStr(row.avatar_url),
    hireDate: str(row.hire_date),
    departmentId: str(row.department_id),
    teamId: nullableStr(row.team_id),
    positionId: str(row.position_id),
    contractType: str(row.contract_type, "full_time") as ContractType,
    contractEndDate: nullableStr(row.contract_end_date)?.slice(0, 10) ?? null,
    contractLabel: nullableStr(row.contract_label),
    caddieGrade: nullableStr(row.caddie_grade) as CaddieGrade | null,
    employmentStatus: str(row.employment_status, "active") as EmploymentStatus,
    educationLevel: nullableStr(row.education_level),
    languages: languagesRaw,
    personalityTags: strArray(row.personality_tags),
    certificatesSummary: certsRaw,
    publicSkillRating: nullableNum(row.public_skill_rating),
    publicSkillStars: nullableNum(row.public_skill_stars),
    isPublicListed: bool(row.is_public_listed, false),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function employeeToRow(emp: Employee): SqlRow {
  return {
    id: emp.id,
    user_id: emp.userId,
    employee_code: emp.employeeCode,
    cd_code: emp.cdCode,
    full_name: emp.fullName,
    full_name_normalized: emp.fullNameNormalized,
    avatar_url: emp.avatarUrl,
    hire_date: emp.hireDate,
    department_id: emp.departmentId,
    team_id: emp.teamId,
    position_id: emp.positionId,
    contract_type: emp.contractType,
    contract_end_date: emp.contractEndDate ?? null,
    contract_label: emp.contractLabel ?? null,
    caddie_grade: emp.caddieGrade,
    employment_status: emp.employmentStatus,
    education_level: emp.educationLevel,
    languages: emp.languages,
    personality_tags: emp.personalityTags,
    certificates_summary: emp.certificatesSummary,
    public_skill_rating: emp.publicSkillRating,
    public_skill_stars: emp.publicSkillStars,
    is_public_listed: emp.isPublicListed,
    created_at: emp.createdAt,
    updated_at: emp.updatedAt,
  };
}

export function rowToPrivateDetails(row: SqlRow): EmployeePrivateDetails {
  return {
    employeeId: str(row.employee_id),
    dateOfBirth: nullableStr(row.date_of_birth),
    gender: nullableStr(row.gender),
    phone: nullableStr(row.phone),
    personalEmail: nullableStr(row.personal_email),
    nationalIdMasked: nullableStr(row.national_id_masked),
    address: nullableStr(row.address),
    emergencyContactName: nullableStr(row.emergency_contact_name),
    emergencyContactPhone: nullableStr(row.emergency_contact_phone),
    adminNotes: nullableStr(row.admin_notes),
    updatedBy: nullableStr(row.updated_by),
    updatedAt: str(row.updated_at),
  };
}

export function privateDetailsToRow(pd: EmployeePrivateDetails): SqlRow {
  return {
    employee_id: pd.employeeId,
    date_of_birth: pd.dateOfBirth,
    gender: pd.gender,
    phone: pd.phone,
    personal_email: pd.personalEmail,
    national_id_masked: pd.nationalIdMasked,
    address: pd.address,
    emergency_contact_name: pd.emergencyContactName,
    emergency_contact_phone: pd.emergencyContactPhone,
    admin_notes: pd.adminNotes,
    updated_by: pd.updatedBy,
    updated_at: pd.updatedAt,
  };
}

export function rowToReportingLine(row: SqlRow): ReportingLine {
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    managerEmployeeId: str(row.manager_employee_id),
    relationshipType: str(row.relationship_type, "direct_supervisor") as RelationshipType,
    isPrimary: bool(row.is_primary, false),
    effectiveFrom: str(row.effective_from),
    effectiveTo: nullableStr(row.effective_to),
  };
}

export function reportingLineToRow(rl: ReportingLine): SqlRow {
  return {
    id: rl.id,
    employee_id: rl.employeeId,
    manager_employee_id: rl.managerEmployeeId,
    relationship_type: rl.relationshipType,
    is_primary: rl.isPrimary,
    effective_from: rl.effectiveFrom,
    effective_to: rl.effectiveTo,
  };
}

export function rowToEmployeeHistoryEvent(
  row: SqlRow,
  userNamesById?: Map<string, string>
): EmployeeHistoryEvent {
  const recordedBy = nullableStr(row.recorded_by);
  const resolvedName =
    nullableStr(row.recorded_by_name) ??
    (recordedBy && userNamesById ? userNamesById.get(recordedBy) ?? null : null);

  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    eventType: str(row.event_type) as HistoryEventType,
    eventDate: str(row.event_date),
    title: str(row.title),
    description: nullableStr(row.description),
    oldValue: objOrNull(row.old_value),
    newValue: objOrNull(row.new_value),
    recordedBy,
    recordedByName: resolvedName,
    createdAt: str(row.created_at),
  };
}

export function employeeHistoryEventToRow(ev: EmployeeHistoryEvent): SqlRow {
  return {
    id: ev.id,
    employee_id: ev.employeeId,
    event_type: ev.eventType,
    event_date: ev.eventDate,
    title: ev.title,
    description: ev.description,
    old_value: ev.oldValue,
    new_value: ev.newValue,
    recorded_by: ev.recordedBy,
    created_at: ev.createdAt,
  };
}

export function rowToAuditLog(row: SqlRow): AuditLogEntry {
  return {
    id: str(row.id),
    actorUserId: nullableStr(row.actor_user_id),
    actorEmailSnapshot: str(row.actor_email_snapshot, "system"),
    actorRoleSnapshot: str(row.actor_role_snapshot, "system"),
    action: str(row.action),
    entityType: str(row.entity_type),
    entityId: nullableStr(row.entity_id),
    oldData: objOrNull(row.old_data),
    newData: objOrNull(row.new_data),
    reason: nullableStr(row.reason),
    createdAt: str(row.created_at),
  };
}

export function auditLogToRow(log: AuditLogEntry): SqlRow {
  return {
    id: log.id,
    actor_user_id: log.actorUserId,
    actor_email_snapshot: log.actorEmailSnapshot,
    actor_role_snapshot: log.actorRoleSnapshot,
    action: log.action,
    entity_type: log.entityType,
    entity_id: log.entityId,
    old_data: log.oldData,
    new_data: log.newData,
    reason: log.reason,
    created_at: log.createdAt,
  };
}

export function rowToPenaltySupplement(row: SqlRow): PenaltySupplement {
  return {
    id: str(row.id),
    penaltyId: str(row.penalty_id),
    supplementMode: str(row.supplement_mode, "days") as PenaltyMode,
    additionalPenaltyDays: num(row.additional_penalty_days, 0),
    customHandling: nullableStr(row.custom_handling),
    reason: str(row.reason),
    recordedBy: nullableStr(row.recorded_by),
    recordedByName: str(row.recorded_by_name, "Hệ thống"),
    recordedByRole: str(row.recorded_by_role, "system") as RoleCode | "system",
    createdAt: str(row.created_at),
  };
}

export function penaltySupplementToRow(sup: PenaltySupplement): SqlRow {
  return {
    id: sup.id,
    penalty_id: sup.penaltyId,
    supplement_mode: sup.supplementMode,
    additional_penalty_days: sup.additionalPenaltyDays,
    custom_handling: sup.customHandling,
    reason: sup.reason,
    recorded_by: sup.recordedBy,
    recorded_by_name: sup.recordedByName,
    recorded_by_role: sup.recordedByRole,
    created_at: sup.createdAt,
  };
}

export function rowToPenaltyRecord(
  row: SqlRow,
  supplementsByPenaltyId?: Map<string, PenaltySupplement[]>
): PenaltyRecord {
  const id = str(row.id);
  return {
    id,
    employeeId: str(row.employee_id),
    cdCodeSnapshot: nullableStr(row.cd_code_snapshot),
    incidentDate: str(row.incident_date),
    violationContent: str(row.violation_content),
    penaltyMode: str(row.penalty_mode, "days") as PenaltyMode,
    penaltyDays: num(row.penalty_days, 0),
    customHandling: nullableStr(row.custom_handling),
    violationStatus: normalizePenaltyStatus(row.violation_status),
    supplements: supplementsByPenaltyId?.get(id) ?? [],
    notes: nullableStr(row.notes),
    recordedBy: nullableStr(row.recorded_by),
    recordedByName: str(row.recorded_by_name, "Hệ thống"),
    recordedByRole: str(row.recorded_by_role, "system") as RoleCode | "system",
    isVoided: bool(row.is_voided, false),
    voidReason: nullableStr(row.void_reason),
    voidedBy: nullableStr(row.voided_by),
    voidedAt: nullableStr(row.voided_at),
    ...(nullableStr(row.client_request_id)
      ? { clientRequestId: nullableStr(row.client_request_id) }
      : {}),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function penaltyRecordToRow(record: PenaltyRecord): SqlRow {
  return {
    id: record.id,
    employee_id: record.employeeId,
    cd_code_snapshot: record.cdCodeSnapshot,
    incident_date: record.incidentDate,
    violation_content: record.violationContent,
    penalty_mode: record.penaltyMode,
    penalty_days: record.penaltyDays,
    custom_handling: record.customHandling,
    violation_status: normalizePenaltyStatus(record.violationStatus),
    notes: record.notes,
    recorded_by: record.recordedBy,
    recorded_by_name: record.recordedByName,
    recorded_by_role: record.recordedByRole,
    is_voided: record.isVoided,
    void_reason: record.voidReason,
    voided_by: record.voidedBy,
    voided_at: record.voidedAt,
    client_request_id: record.clientRequestId ?? null,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

export function rowToAttendanceMark(row: SqlRow): AttendanceMark {
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    cdCodeSnapshot: nullableStr(row.cd_code_snapshot),
    markType: str(row.mark_type, "leave") as AttendanceMarkType,
    markDate: str(row.mark_date),
    swapPartnerEmployeeId: nullableStr(row.swap_partner_employee_id),
    swapPartnerCdCodeSnapshot: nullableStr(row.swap_partner_cd_code_snapshot),
    note: nullableStr(row.note),
    recordedBy: nullableStr(row.recorded_by),
    recordedByName: str(row.recorded_by_name, "Hệ thống"),
    recordedByRole: str(row.recorded_by_role, "system") as RoleCode | "system",
    isVoided: bool(row.is_voided, false),
    voidReason: nullableStr(row.void_reason),
    voidedBy: nullableStr(row.voided_by),
    voidedAt: nullableStr(row.voided_at),
    ...(nullableStr(row.client_request_id)
      ? { clientRequestId: nullableStr(row.client_request_id) }
      : {}),
    createdAt: str(row.created_at),
  };
}

export function attendanceMarkToRow(mark: AttendanceMark): SqlRow {
  return {
    id: mark.id,
    employee_id: mark.employeeId,
    cd_code_snapshot: mark.cdCodeSnapshot,
    mark_type: mark.markType,
    mark_date: mark.markDate,
    swap_partner_employee_id: mark.swapPartnerEmployeeId,
    swap_partner_cd_code_snapshot: mark.swapPartnerCdCodeSnapshot,
    note: mark.note,
    recorded_by: mark.recordedBy,
    recorded_by_name: mark.recordedByName,
    recorded_by_role: mark.recordedByRole,
    is_voided: mark.isVoided,
    void_reason: mark.voidReason,
    voided_by: mark.voidedBy,
    voided_at: mark.voidedAt,
    client_request_id: mark.clientRequestId ?? null,
    created_at: mark.createdAt,
  };
}

export function rowsToCompetencyFrameworks(params: {
  frameworks: SqlRow[];
  groups: SqlRow[];
  criteria: SqlRow[];
  indicators: SqlRow[];
}): CompetencyFramework[] {
  const indicatorsByCrit = new Map<string, BehaviorIndicator[]>();
  for (const row of params.indicators) {
    const critId = str(row.criteria_id);
    const list = indicatorsByCrit.get(critId) ?? [];
    list.push({
      level: num(row.level, 1) as 1 | 2 | 3 | 4 | 5,
      levelLabel: str(row.level_label),
      behaviorDescription: str(row.behavior_description),
    });
    indicatorsByCrit.set(critId, list);
  }
  for (const list of indicatorsByCrit.values()) {
    list.sort((a, b) => a.level - b.level);
  }

  const criteriaByGroup = new Map<string, CompetencyCriterion[]>();
  for (const row of params.criteria) {
    const groupId = str(row.group_id);
    const id = str(row.id);
    const list = criteriaByGroup.get(groupId) ?? [];
    list.push({
      id,
      groupId,
      code: str(row.code),
      name: str(row.name),
      description: str(row.description),
      weightInGroup: num(row.weight_in_group, 1),
      displayOrder: num(row.display_order, 1),
      isRequired: bool(row.is_required, true),
      allowNa: bool(row.allow_na, true),
      evaluatedByTrainer: bool(row.evaluated_by_trainer, false),
      trainingMilestone: nullableStr(
        row.training_milestone
      ) as TrainingMilestoneCode | null,
      behaviorIndicators: indicatorsByCrit.get(id) ?? [],
    });
    criteriaByGroup.set(groupId, list);
  }
  for (const list of criteriaByGroup.values()) {
    list.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  const groupsByFramework = new Map<string, CompetencyGroup[]>();
  for (const row of params.groups) {
    const frameworkId = str(row.framework_id);
    const id = str(row.id);
    const teamTypes = strArray(row.applicable_team_types) as TeamType[];
    const list = groupsByFramework.get(frameworkId) ?? [];
    list.push({
      id,
      frameworkId,
      code: str(row.code),
      name: str(row.name),
      description: str(row.description),
      weightPercent: num(row.weight_percent, 0),
      displayOrder: num(row.display_order, 1),
      opsReferenceEnabled: bool(row.ops_reference_enabled, false),
      isBonus: bool(row.is_bonus, false),
      isActive: bool(row.is_active, true),
      applicableTeamTypes: teamTypes.length > 0 ? teamTypes : null,
      criteria: criteriaByGroup.get(id) ?? [],
    });
    groupsByFramework.set(frameworkId, list);
  }
  for (const list of groupsByFramework.values()) {
    list.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  return params.frameworks.map((row) => {
    const id = str(row.id);
    return {
      id,
      code: str(row.code),
      name: str(row.name),
      versionLabel: str(row.version_label, "v1.0"),
      description: str(row.description),
      scoringMode: str(row.scoring_mode, "criteria_average") as
        | "criteria_average"
        | "group_direct",
      frameworkScope: str(row.framework_scope, "periodic") as
        | "monthly"
        | "periodic",
      isActive: bool(row.is_active, true),
      isLocked: bool(row.is_locked, false),
      createdBy: nullableStr(row.created_by),
      createdAt: str(row.created_at),
      updatedAt: str(row.updated_at),
      groups: groupsByFramework.get(id) ?? [],
    };
  });
}

export function rowToAssessmentCycle(row: SqlRow): AssessmentCycle {
  return {
    id: str(row.id),
    code: str(row.code),
    name: str(row.name),
    cycleType: str(row.cycle_type, "periodic") as AssessmentCycleType,
    periodType: str(row.period_type, "semi_annual") as AssessmentPeriodType,
    periodKey: nullableStr(row.period_key),
    startDate: str(row.start_date),
    endDate: str(row.end_date),
    selfReviewDeadline: nullableStr(row.self_review_deadline),
    managerReviewDeadline: nullableStr(row.manager_review_deadline),
    frameworkId: str(row.framework_id),
    status: str(row.status, "draft") as AssessmentCycleStatus,
    penaltyDeductionMode: str(row.penalty_deduction_mode, "reference_only") as
      | "reference_only"
      | "formula_active",
    createdBy: nullableStr(row.created_by),
    publishedBy: nullableStr(row.published_by),
    publishedAt: nullableStr(row.published_at),
    lockedBy: nullableStr(row.locked_by),
    lockedAt: nullableStr(row.locked_at),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function assessmentCycleToRow(cycle: AssessmentCycle): SqlRow {
  return {
    id: cycle.id,
    code: cycle.code,
    name: cycle.name,
    cycle_type: cycle.cycleType,
    period_type: cycle.periodType,
    period_key: cycle.periodKey ?? null,
    start_date: cycle.startDate,
    end_date: cycle.endDate,
    self_review_deadline: cycle.selfReviewDeadline,
    manager_review_deadline: cycle.managerReviewDeadline,
    framework_id: cycle.frameworkId,
    status: cycle.status,
    penalty_deduction_mode: cycle.penaltyDeductionMode,
    created_by: cycle.createdBy,
    published_by: cycle.publishedBy,
    published_at: cycle.publishedAt,
    locked_by: cycle.lockedBy,
    locked_at: cycle.lockedAt,
    created_at: cycle.createdAt,
    updated_at: cycle.updatedAt,
  };
}

export function rowToAssessmentAssignment(row: SqlRow): AssessmentAssignment {
  const milestonesRaw = strArray(row.unlocked_milestones) as TrainingMilestoneCode[];
  return {
    id: str(row.id),
    cycleId: str(row.cycle_id),
    employeeId: str(row.employee_id),
    evaluatorEmployeeId: nullableStr(row.evaluator_employee_id),
    trainerEmployeeId: nullableStr(row.trainer_employee_id),
    evaluatorRoleType: str(row.evaluator_role_type, "direct_supervisor") as
      | "direct_supervisor"
      | "gom"
      | "caddie_master",
    status: str(row.status, "not_started") as AssessmentAssignmentStatus,
    selfTotalScore: nullableNum(row.self_total_score),
    managerTotalScore: nullableNum(row.manager_total_score),
    calibratedTotalScore: nullableNum(row.calibrated_total_score),
    finalTotalScore: nullableNum(row.final_total_score),
    bonusAwarded: bool(row.bonus_awarded, false),
    bonusNote: nullableStr(row.bonus_note),
    generalComment: nullableStr(row.general_comment),
    groupScoresJson: Array.isArray(row.group_scores_json)
      ? (row.group_scores_json as GroupScoreBreakdown[])
      : [],
    opsSnapshotJson: objOrNull(row.ops_snapshot_json) as OpsReferenceSnapshot | null,
    unlockedMilestones:
      milestonesRaw.length > 0 ? milestonesRaw : ["M1_ORIENTATION"],
    milestoneHistory: Array.isArray(row.milestone_history_json)
      ? (row.milestone_history_json as MilestoneUnlockEvent[])
      : [],
    revisionNote: nullableStr(row.revision_note),
    selfSubmittedAt: nullableStr(row.self_submitted_at),
    managerSubmittedAt: nullableStr(row.manager_submitted_at),
    acknowledgedAt: nullableStr(row.acknowledged_at),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function assessmentAssignmentToRow(asg: AssessmentAssignment): SqlRow {
  return {
    id: asg.id,
    cycle_id: asg.cycleId,
    employee_id: asg.employeeId,
    evaluator_employee_id: asg.evaluatorEmployeeId,
    trainer_employee_id: asg.trainerEmployeeId,
    evaluator_role_type: asg.evaluatorRoleType,
    status: asg.status,
    self_total_score: asg.selfTotalScore,
    manager_total_score: asg.managerTotalScore,
    calibrated_total_score: asg.calibratedTotalScore,
    final_total_score: asg.finalTotalScore,
    bonus_awarded: Boolean(asg.bonusAwarded),
    bonus_note: asg.bonusNote ?? null,
    general_comment: asg.generalComment ?? null,
    group_scores_json: asg.groupScoresJson,
    ops_snapshot_json: asg.opsSnapshotJson,
    unlocked_milestones: asg.unlockedMilestones,
    milestone_history_json: asg.milestoneHistory,
    revision_note: asg.revisionNote,
    self_submitted_at: asg.selfSubmittedAt,
    manager_submitted_at: asg.managerSubmittedAt,
    acknowledged_at: asg.acknowledgedAt,
    created_at: asg.createdAt,
    updated_at: asg.updatedAt,
  };
}

export function rowToAssessmentResponse(row: SqlRow): AssessmentResponse {
  const rawScore = nullableNum(row.score);
  return {
    id: str(row.id),
    assignmentId: str(row.assignment_id),
    criteriaId: str(row.criteria_id),
    responderType: str(row.responder_type, "self") as AssessmentResponderType,
    responderUserId: nullableStr(row.responder_user_id),
    score:
      rawScore !== null && [1, 2, 3, 4, 5].includes(rawScore)
        ? (rawScore as 1 | 2 | 3 | 4 | 5)
        : null,
    isNa: bool(row.is_na, false),
    comment: str(row.comment),
    updatedAt: str(row.updated_at),
  };
}

export function assessmentResponseToRow(resp: AssessmentResponse): SqlRow {
  return {
    id: resp.id,
    assignment_id: resp.assignmentId,
    criteria_id: resp.criteriaId,
    responder_type: resp.responderType,
    responder_user_id: resp.responderUserId,
    score: resp.score,
    is_na: resp.isNa,
    comment: resp.comment,
    updated_at: resp.updatedAt,
  };
}

export function rowToAssessmentEvidence(
  row: SqlRow,
  userNamesById?: Map<string, string>
): AssessmentEvidence {
  const recordedBy = nullableStr(row.recorded_by);
  const resolvedName =
    nullableStr(row.recorded_by_name) ??
    (recordedBy && userNamesById
      ? userNamesById.get(recordedBy) ?? "Người đánh giá"
      : "Người đánh giá");
  return {
    id: str(row.id),
    assignmentId: str(row.assignment_id),
    criteriaId: str(row.criteria_id),
    responderType: str(row.responder_type, "self") as AssessmentResponderType,
    evidenceType: str(row.evidence_type, "observation") as AssessmentEvidenceType,
    title: str(row.title),
    description: nullableStr(row.description),
    referenceUrl: nullableStr(row.reference_url),
    recordedBy,
    recordedByName: resolvedName,
    createdAt: str(row.created_at),
  };
}

export function assessmentEvidenceToRow(ev: AssessmentEvidence): SqlRow {
  return {
    id: ev.id,
    assignment_id: ev.assignmentId,
    criteria_id: ev.criteriaId,
    responder_type: ev.responderType,
    evidence_type: ev.evidenceType,
    title: ev.title,
    description: ev.description,
    reference_url: ev.referenceUrl,
    recorded_by: ev.recordedBy,
    created_at: ev.createdAt,
  };
}

export function rowToCalibrationRecord(row: SqlRow): CalibrationRecord {
  return {
    id: str(row.id),
    assignmentId: str(row.assignment_id),
    previousScore: nullableNum(row.previous_score),
    calibratedScore: num(row.calibrated_score, 0),
    rationale: str(row.rationale),
    calibratedBy: nullableStr(row.calibrated_by),
    calibratedByName: str(row.calibrated_by_name, "Hệ thống"),
    createdAt: str(row.created_at),
  };
}

export function calibrationRecordToRow(rec: CalibrationRecord): SqlRow {
  return {
    id: rec.id,
    assignment_id: rec.assignmentId,
    previous_score: rec.previousScore,
    calibrated_score: rec.calibratedScore,
    rationale: rec.rationale,
    calibrated_by: rec.calibratedBy,
    calibrated_by_name: rec.calibratedByName,
    created_at: rec.createdAt,
  };
}

export function rowToAssessmentApproval(row: SqlRow): AssessmentApproval {
  return {
    id: str(row.id),
    cycleId: str(row.cycle_id),
    approvalStep: str(row.approval_step) as AssessmentApproval["approvalStep"],
    decision: str(row.decision) as "approved" | "returned",
    note: nullableStr(row.note),
    approvedBy: nullableStr(row.approved_by),
    approvedByName: str(row.approved_by_name, "Hệ thống"),
    approvedByRole: str(row.approved_by_role, "system") as RoleCode | "system",
    createdAt: str(row.created_at),
  };
}

export function assessmentApprovalToRow(appr: AssessmentApproval): SqlRow {
  return {
    id: appr.id,
    cycle_id: appr.cycleId,
    approval_step: appr.approvalStep,
    decision: appr.decision,
    note: appr.note,
    approved_by: appr.approvedBy,
    approved_by_name: appr.approvedByName,
    approved_by_role: appr.approvedByRole,
    created_at: appr.createdAt,
  };
}

export function rowToAssessmentAppeal(row: SqlRow): AssessmentAppeal {
  return {
    id: str(row.id),
    assignmentId: str(row.assignment_id),
    employeeId: str(row.employee_id),
    reason: str(row.reason),
    status: str(row.status, "pending") as "pending" | "accepted" | "rejected",
    resolutionNote: nullableStr(row.resolution_note),
    resolvedBy: nullableStr(row.resolved_by),
    resolvedByName: nullableStr(row.resolved_by_name),
    resolvedAt: nullableStr(row.resolved_at),
    createdAt: str(row.created_at),
  };
}

export function assessmentAppealToRow(apl: AssessmentAppeal): SqlRow {
  return {
    id: apl.id,
    assignment_id: apl.assignmentId,
    employee_id: apl.employeeId,
    reason: apl.reason,
    status: apl.status,
    resolution_note: apl.resolutionNote,
    resolved_by: apl.resolvedBy,
    resolved_by_name: apl.resolvedByName,
    resolved_at: apl.resolvedAt,
    created_at: apl.createdAt,
  };
}

export function rowToCycleUnlockLog(row: SqlRow): CycleUnlockLog {
  return {
    id: str(row.id),
    cycleId: str(row.cycle_id),
    reason: str(row.reason),
    unlockedBy: nullableStr(row.unlocked_by),
    unlockedByName: str(row.unlocked_by_name, "Hệ thống"),
    unlockedByRole: str(row.unlocked_by_role, "system") as RoleCode | "system",
    createdAt: str(row.created_at),
  };
}

export function cycleUnlockLogToRow(log: CycleUnlockLog): SqlRow {
  return {
    id: log.id,
    cycle_id: log.cycleId,
    reason: log.reason,
    unlocked_by: log.unlockedBy,
    unlocked_by_name: log.unlockedByName,
    unlocked_by_role: log.unlockedByRole,
    created_at: log.createdAt,
  };
}

function asProfileFields(val: unknown): ProfileSelfUpdatePayload {
  if (!val || typeof val !== "object" || Array.isArray(val)) return {};
  return val as ProfileSelfUpdatePayload;
}

export function rowToProfileChangeRequest(row: SqlRow): ProfileChangeRequest {
  const statusRaw = str(row.status, "pending");
  const status: ProfileChangeRequest["status"] =
    statusRaw === "approved" || statusRaw === "rejected" ? statusRaw : "pending";
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    requestedBy: str(row.requested_by),
    requestedFields: asProfileFields(row.requested_fields),
    previousFields: asProfileFields(row.previous_fields),
    note: nullableStr(row.note),
    status,
    reviewedBy: nullableStr(row.reviewed_by),
    reviewedByName: nullableStr(row.reviewed_by_name),
    reviewedAt: nullableStr(row.reviewed_at),
    reviewNote: nullableStr(row.review_note),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function profileChangeRequestToRow(req: ProfileChangeRequest): SqlRow {
  return {
    id: req.id,
    employee_id: req.employeeId,
    requested_by: req.requestedBy,
    requested_fields: req.requestedFields,
    previous_fields: req.previousFields,
    note: req.note,
    status: req.status,
    reviewed_by: req.reviewedBy,
    reviewed_by_name: req.reviewedByName,
    reviewed_at: req.reviewedAt,
    review_note: req.reviewNote,
    created_at: req.createdAt,
    updated_at: req.updatedAt,
  };
}
