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
  rowToTrainingSession,
  rowToTrainingSessionReport,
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
  auditLogsFilters?: SelectRowFilter[];
  assessments?: boolean;
  idp?: boolean;
  talent?: boolean;
  notifications?: boolean;
  profileChangeRequests?: boolean;
  fees?: boolean;
  feeFilter?: {
    startDate?: string;
    endDate?: string;
    periodCode?: string;
    employeeId?: string;
    excludeVoided?: boolean;
  };
}

export interface SelectRowFilter {
  op: "eq" | "neq" | "gte" | "lte" | "in";
  column: string;
  value: unknown;
}

const DEFAULT_PAGE_SIZE = 1000;
const MAX_PAGINATION_PAGES = 100;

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
    filters?: SelectRowFilter[];
    orderBy?: { column: string; ascending?: boolean };
    secondaryOrderBy?: { column: string; ascending?: boolean };
    limit?: number;
    pageSize?: number;
  }
): Promise<SqlRow[]> {
  const buildQuery = (applySecondaryOrder: boolean) => {
    let query = client.from(table).select(options?.select ?? "*");
    for (const f of options?.filters ?? []) {
      if (f.op === "eq") query = query.eq(f.column, f.value);
      else if (f.op === "neq") query = query.neq(f.column, f.value);
      else if (f.op === "gte") query = query.gte(f.column, f.value);
      else if (f.op === "lte") query = query.lte(f.column, f.value);
      else if (f.op === "in" && Array.isArray(f.value)) {
        query = query.in(f.column, f.value);
      }
    }
    if (options?.orderBy) {
      query = query.order(options.orderBy.column, {
        ascending: options.orderBy.ascending ?? true,
      });
    }
    if (applySecondaryOrder && options?.secondaryOrderBy) {
      query = query.order(options.secondaryOrderBy.column, {
        ascending: options.secondaryOrderBy.ascending ?? true,
      });
    }
    return query;
  };

  if (typeof options?.limit === "number") {
    const { data, error } = await buildQuery(false).limit(options.limit);
    if (error) {
      throw formatSupabaseError(`Lỗi đọc dữ liệu bảng ${table}`, error);
    }
    return (data ?? []) as SqlRow[];
  }

  const probe = buildQuery(false);
  if (typeof probe.range !== "function") {
    const { data, error } = await probe;
    if (error) {
      throw formatSupabaseError(`Lỗi đọc dữ liệu bảng ${table}`, error);
    }
    return (data ?? []) as SqlRow[];
  }

  const pageSize = Math.max(1, options?.pageSize ?? DEFAULT_PAGE_SIZE);
  const results: SqlRow[] = [];
  const seenIds = new Set<string>();

  for (let page = 0; page < MAX_PAGINATION_PAGES; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const pagedQuery = buildQuery(true);
    const { data, error } = await pagedQuery.range!(from, to);
    if (error) {
      throw formatSupabaseError(`Lỗi đọc dữ liệu bảng ${table}`, error);
    }
    const batch = (data ?? []) as SqlRow[];
    for (const row of batch) {
      if (typeof row.id === "string") {
        if (seenIds.has(row.id)) continue;
        seenIds.add(row.id);
      }
      results.push(row);
    }
    if (batch.length < pageSize) {
      return results;
    }
  }

  throw new Error(
    `Bảng ${table} vượt quá giới hạn phân trang an toàn (${MAX_PAGINATION_PAGES * pageSize} dòng).`
  );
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
  values: SqlRow,
  extraEq?: Record<string, unknown>
): Promise<void> {
  let query = client.from(table).update(values).eq("id", id);
  if (extraEq) {
    for (const [col, val] of Object.entries(extraEq)) {
      query = query.eq(col, val);
    }
  }
  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    throw formatSupabaseError(`Lỗi cập nhật bản ghi bảng ${table}`, error);
  }
  if (!data) {
    throw new Error(
      `FORBIDDEN: Không thể cập nhật bản ghi trên bảng ${table} (không có quyền, bản ghi đã thay đổi hoặc kỳ đã khóa).`
    );
  }
}

export async function loadSnapshotFromSupabase(
  client: SupabaseLikeClient,
  scope: CoreSnapshotScope
): Promise<SandboxDatabase> {
  const db = createEmptySandboxDatabase();

  const feeEntryFilters: SelectRowFilter[] = [];
  if (scope.feeFilter?.startDate) {
    feeEntryFilters.push({
      op: "gte",
      column: "fee_date",
      value: scope.feeFilter.startDate,
    });
  }
  if (scope.feeFilter?.endDate) {
    feeEntryFilters.push({
      op: "lte",
      column: "fee_date",
      value: scope.feeFilter.endDate,
    });
  }
  if (scope.feeFilter?.employeeId) {
    feeEntryFilters.push({
      op: "eq",
      column: "employee_id",
      value: scope.feeFilter.employeeId,
    });
  }
  if (scope.feeFilter?.excludeVoided) {
    feeEntryFilters.push({
      op: "eq",
      column: "is_voided",
      value: false,
    });
  }
  const feePeriodFilters: SelectRowFilter[] = [];
  if (scope.feeFilter?.periodCode) {
    feePeriodFilters.push({
      op: "eq",
      column: "period_code",
      value: scope.feeFilter.periodCode,
    });
  }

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
    trainingSessionRows,
    trainingReportRows,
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
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.ops
      ? selectAllRows(client, "penalty_records", {
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.ops
      ? selectAllRows(client, "penalty_supplements", {
          orderBy: { column: "created_at", ascending: true },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.ops
      ? selectAllRows(client, "attendance_marks", {
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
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
          filters: scope.auditLogsFilters,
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
      ? selectAllRows(client, "assessment_assignments", {
          orderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "assessment_responses", {
          orderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.assessments
      ? selectAllRows(client, "assessment_evidence", {
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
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
      ? selectAllRows(client, "training_sessions", {
          orderBy: { column: "session_date", ascending: false },
          secondaryOrderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    scope.idp
      ? selectAllRows(client, "training_session_reports", {
          orderBy: { column: "updated_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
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
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.profileChangeRequests
      ? selectAllRows(client, "profile_change_requests", {
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.fees
      ? selectAllRows(client, "fee_entries", {
          filters: feeEntryFilters,
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.fees
      ? selectAllRows(client, "fee_periods", {
          filters: feePeriodFilters,
          orderBy: { column: "period_code", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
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
    db.trainingSessions = trainingSessionRows.map(rowToTrainingSession);
    db.trainingSessionReports = trainingReportRows.map(
      rowToTrainingSessionReport
    );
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
