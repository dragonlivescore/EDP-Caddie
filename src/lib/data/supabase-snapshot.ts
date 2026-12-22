import {
  createEmptySandboxDatabase,
} from "./repository";
import {
  rowToAssessmentAppeal,
  rowToAssessmentApproval,
  rowToAssessmentAssignment,
  rowToAssessmentCycle,
  rowToAssessmentEvidence,
  rowToAssessmentResponse,
  rowToAttendanceMark,
  rowToAuditLog,
  rowToCalibrationRecord,
  rowToCycleUnlockLog,
  rowToDepartment,
  rowToEmployee,
  rowToEmployeeHistoryEvent,
  rowToPenaltyRecord,
  rowToPenaltySupplement,
  rowToPosition,
  rowToPrivateDetails,
  rowToProfileChangeRequest,
  rowToReportingLine,
  rowToTeam,
  rowToUserAccount,
  rowsToCompetencyFrameworks,
  type SqlRow,
} from "./supabase-mappers";
import {
  rowToCourseEnrollment,
  rowToIdpGoal,
  rowToIdpPlan,
  rowToIdpProgressLog,
  rowToOnboardingItem,
  rowToTrainingCourse,
} from "@/lib/idp/supabase-mappers";
import {
  rowToNineBoxAuditLog,
  rowToNineBoxPlacement,
  rowToPotentialAssessment,
  rowToSuccessionPlan,
} from "@/lib/talent/supabase-mappers";
import { rowToNotification } from "@/lib/notifications/supabase-mappers";
import { rowToFeeEntry, rowToFeePeriod } from "@/lib/fees/supabase-mappers";
import type { SandboxDatabase } from "./seed-200";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import type { PenaltySupplement } from "@/types/domain";

export interface CoreSnapshotScope {
  org?: boolean;
  employees?: boolean;
  privateDetails?: boolean;
  reportingLines?: boolean;
  history?: boolean;
  ops?: boolean;
  users?: boolean;
  auditLogs?: boolean;
  auditLogsLimit?: number;
  assessments?: boolean;
  idp?: boolean;
  talent?: boolean;
  notifications?: boolean;
  profileChangeRequests?: boolean;
  fees?: boolean;
}

export function formatSupabaseError(context: string, err: { message: string; code?: string }): Error {
  if (err.code === "42501") {
    return new Error(`FORBIDDEN: ${context} (${err.message})`);
  }
  return new Error(`${context}: ${err.message}`);
}

export async function selectAllRows(
  client: SupabaseLikeClient,
  table: string,
  options?: {
    select?: string;
    orderBy?: { column: string; ascending?: boolean };
    limit?: number;
  }
): Promise<SqlRow[]> {
  let query = client.from(table).select(options?.select ?? "*");
  if (options?.orderBy) {
    query = query.order(options.orderBy.column, {
      ascending: options.orderBy.ascending ?? true,
    });
  }
  if (typeof options?.limit === "number") {
    query = query.limit(options.limit);
  }
  const { data, error } = await query;
  if (error) {
    throw formatSupabaseError(`Lỗi đọc dữ liệu bảng ${table}`, error);
  }
  return (data ?? []) as SqlRow[];
}

export async function insertRows(
  client: SupabaseLikeClient,
  table: string,
  rows: SqlRow[]
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await client.from(table).insert(rows);
  if (error) {
    throw formatSupabaseError(`Lỗi ghi dữ liệu bảng ${table}`, error);
  }
}

export async function upsertRows(
  client: SupabaseLikeClient,
  table: string,
  rows: SqlRow[],
  onConflict?: string
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await client
    .from(table)
    .upsert(rows, onConflict ? { onConflict } : undefined);
  if (error) {
    throw formatSupabaseError(`Lỗi cập nhật bảng ${table}`, error);
  }
}

export async function updateRowById(
  client: SupabaseLikeClient,
  table: string,
  id: string,
  values: SqlRow
): Promise<void> {
  const { error } = await client.from(table).update(values).eq("id", id);
  if (error) {
    throw formatSupabaseError(`Lỗi cập nhật bản ghi bảng ${table}`, error);
  }
}

export async function loadSnapshotFromSupabase(
  client: SupabaseLikeClient,
  scope: CoreSnapshotScope
): Promise<SandboxDatabase> {
  const db = createEmptySandboxDatabase();

  const [
    deptRows,
    teamRows,
    posRows,
    empRows,
    piiRows,
    lineRows,
    histRows,
    penRows,
    supRows,
    attRows,
    userRows,
    userRoleRows,
    auditRows,
    fwRows,
    grpRows,
    critRows,
    indRows,
    cycleRows,
    asgRows,
    respRows,
    evRows,
    calRows,
    apprRows,
    aplRows,
    unlockRows,
    idpPlanRows,
    idpGoalRows,
    idpLogRows,
    courseRows,
    enrollmentRows,
    onboardingRows,
    potentialRows,
    nineBoxRows,
    nineBoxLogRows,
    successionRows,
    notificationRows,
    profileChangeRequestRows,
    feeEntryRows,
    feePeriodRows,
  ] = await Promise.all([
    scope.org
      ? selectAllRows(client, "departments", { orderBy: { column: "code", ascending: true } })
      : Promise.resolve([]),
    scope.org
      ? selectAllRows(client, "teams", { orderBy: { column: "code", ascending: true } })
      : Promise.resolve([]),
    scope.org
      ? selectAllRows(client, "positions", { orderBy: { column: "level_order", ascending: true } })
      : Promise.resolve([]),
    scope.employees
      ? selectAllRows(client, "employees", { orderBy: { column: "employee_code", ascending: true } })
      : Promise.resolve([]),
    scope.privateDetails
      ? selectAllRows(client, "employee_private_details")
      : Promise.resolve([]),
    scope.reportingLines
      ? selectAllRows(client, "reporting_lines")
      : Promise.resolve([]),
    scope.history
      ? selectAllRows(client, "employee_history", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.ops
      ? selectAllRows(client, "penalty_records", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.ops
      ? selectAllRows(client, "penalty_supplements", {
          orderBy: { column: "created_at", ascending: true },
        })
      : Promise.resolve([]),
    scope.ops
      ? selectAllRows(client, "attendance_marks", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.users || scope.history || scope.assessments
      ? selectAllRows(client, "users", { orderBy: { column: "created_at", ascending: true } })
      : Promise.resolve([]),
    scope.users
      ? selectAllRows(client, "user_roles", {
          select: "user_id, scope_team_id, roles(code)",
        })
      : Promise.resolve([]),
    scope.auditLogs
      ? selectAllRows(client, "audit_logs", {
          orderBy: { column: "created_at", ascending: false },
          limit: scope.auditLogsLimit ?? 200,
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "competency_frameworks", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "competency_groups", {
          orderBy: { column: "display_order", ascending: true },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "competency_criteria", {
          orderBy: { column: "display_order", ascending: true },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "behavior_indicators", {
          orderBy: { column: "level", ascending: true },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "assessment_cycles", {
          orderBy: { column: "start_date", ascending: false },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "assessment_assignments")
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "assessment_responses")
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "assessment_evidence", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "calibration_records", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "assessment_approvals", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "assessment_appeals", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "cycle_unlock_logs", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.idp
      ? selectAllRows(client, "idp_plans", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.idp
      ? selectAllRows(client, "idp_goals", {
          orderBy: { column: "due_date", ascending: true },
        })
      : Promise.resolve([]),
    scope.idp
      ? selectAllRows(client, "idp_progress_logs", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.idp
      ? selectAllRows(client, "training_courses", {
          orderBy: { column: "code", ascending: true },
        })
      : Promise.resolve([]),
    scope.idp
      ? selectAllRows(client, "course_enrollments", {
          orderBy: { column: "updated_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.idp
      ? selectAllRows(client, "onboarding_checklists", {
          orderBy: { column: "due_date", ascending: true },
        })
      : Promise.resolve([]),
    scope.talent
      ? selectAllRows(client, "potential_assessments")
      : Promise.resolve([]),
    scope.talent
      ? selectAllRows(client, "nine_box_placements")
      : Promise.resolve([]),
    scope.talent
      ? selectAllRows(client, "nine_box_audit_logs", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.talent
      ? selectAllRows(client, "succession_plans", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.notifications
      ? selectAllRows(client, "notifications", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.profileChangeRequests
      ? selectAllRows(client, "profile_change_requests", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.fees
      ? selectAllRows(client, "fee_entries", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.fees
      ? selectAllRows(client, "fee_periods", {
          orderBy: { column: "period_code", ascending: false },
        })
      : Promise.resolve([]),
  ]);

  db.departments = deptRows.map(rowToDepartment);
  db.teams = teamRows.map(rowToTeam);
  db.positions = posRows.map(rowToPosition);
  db.employees = empRows.map(rowToEmployee);
  db.privateDetails = piiRows.map(rowToPrivateDetails);
  db.reportingLines = lineRows.map(rowToReportingLine);

  const userNamesById = new Map<string, string>();
  for (const u of userRows) {
    if (typeof u.id === "string" && typeof u.full_name === "string") {
      userNamesById.set(u.id, u.full_name);
    }
  }

  db.history = histRows.map((r) => rowToEmployeeHistoryEvent(r, userNamesById));

  const supplementsByPenaltyId = new Map<string, PenaltySupplement[]>();
  for (const sRow of supRows) {
    const sup = rowToPenaltySupplement(sRow);
    const list = supplementsByPenaltyId.get(sup.penaltyId) ?? [];
    list.push(sup);
    supplementsByPenaltyId.set(sup.penaltyId, list);
  }

  db.penaltyRecords = penRows.map((r) =>
    rowToPenaltyRecord(r, supplementsByPenaltyId)
  );
  db.attendanceMarks = attRows.map(rowToAttendanceMark);

  if (scope.users) {
    const empByUserId = new Map<string, string>();
    for (const e of db.employees) {
      if (e.userId) empByUserId.set(e.userId, e.id);
    }
    const rolesByUserId = new Map<string, SqlRow[]>();
    for (const rr of userRoleRows) {
      const uid = typeof rr.user_id === "string" ? rr.user_id : "";
      if (!uid) continue;
      const list = rolesByUserId.get(uid) ?? [];
      list.push(rr);
      rolesByUserId.set(uid, list);
    }
    db.users = userRows.map((u) => {
      const uid = typeof u.id === "string" ? u.id : "";
      return rowToUserAccount({
        userRow: u,
        roleRows: rolesByUserId.get(uid) ?? [],
        employeeId: empByUserId.get(uid) ?? null,
      });
    });
  }

  db.auditLogs = auditRows.map(rowToAuditLog);

  if (scope.assessments) {
    db.competencyFrameworks = rowsToCompetencyFrameworks({
      frameworks: fwRows,
      groups: grpRows,
      criteria: critRows,
      indicators: indRows,
    });
    db.assessmentCycles = cycleRows.map(rowToAssessmentCycle);
    db.assessmentAssignments = asgRows.map(rowToAssessmentAssignment);
    db.assessmentResponses = respRows.map(rowToAssessmentResponse);
    db.assessmentEvidence = evRows.map((r) =>
      rowToAssessmentEvidence(r, userNamesById)
    );
    db.calibrationRecords = calRows.map(rowToCalibrationRecord);
    db.assessmentApprovals = apprRows.map(rowToAssessmentApproval);
    db.assessmentAppeals = aplRows.map(rowToAssessmentAppeal);
    db.cycleUnlockLogs = unlockRows.map(rowToCycleUnlockLog);
  }

  if (scope.idp) {
    db.idpPlans = idpPlanRows.map(rowToIdpPlan);
    db.idpGoals = idpGoalRows.map(rowToIdpGoal);
    db.idpProgressLogs = idpLogRows.map(rowToIdpProgressLog);
    db.trainingCourses = courseRows.map(rowToTrainingCourse);
    db.courseEnrollments = enrollmentRows.map(rowToCourseEnrollment);
    db.onboardingChecklists = onboardingRows.map(rowToOnboardingItem);
  }

  if (scope.talent) {
    db.potentialAssessments = potentialRows.map(rowToPotentialAssessment);
    db.nineBoxPlacements = nineBoxRows.map(rowToNineBoxPlacement);
    db.nineBoxAuditLogs = nineBoxLogRows.map(rowToNineBoxAuditLog);
    db.successionPlans = successionRows.map(rowToSuccessionPlan);
  }

  if (scope.notifications) {
    db.notifications = notificationRows.map(rowToNotification);
  }

  if (scope.profileChangeRequests) {
    db.profileChangeRequests = profileChangeRequestRows.map(
      rowToProfileChangeRequest
    );
  }

  if (scope.fees) {
    db.feeEntries = feeEntryRows.map(rowToFeeEntry);
    db.feePeriods = feePeriodRows.map(rowToFeePeriod);
  }

  return db;
}
