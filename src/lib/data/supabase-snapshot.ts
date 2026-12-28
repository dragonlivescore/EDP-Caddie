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
  skipDepartments?: boolean;
  employees?: boolean;
  privateDetails?: boolean;
  privateDetailsSelect?: string;
  privateDetailsEmployeeId?: string;
  reportingLines?: boolean;
  history?: boolean;
  historyEventType?: string;
  historyEmployeeId?: string;
  ops?: boolean;
  opsFilter?: {
    startDate?: string;
    endDate?: string;
    attendanceStartDate?: string;
    attendanceEndDate?: string;
    employeeId?: string;
    onlyActivePenalties?: boolean;
    onlyCustomActivePenalties?: boolean;
    excludeVoidedAttendance?: boolean;
    skipAttendance?: boolean;
  };
  users?: boolean;
  userRolesOnly?: boolean;
  auditLogs?: boolean;
  auditLogsLimit?: number;
  auditLogsFilters?: SelectRowFilter[];
  assessments?: boolean;
  assessmentsLight?: boolean;
  assessmentsEmployeeId?: string;
  frameworksOnly?: boolean;
  idp?: boolean;
  idpGoalsOnly?: boolean;
  idpTrainingAndCoursesOnly?: boolean;
  idpCoursesOnly?: boolean;
  idpEmployeeId?: string;
  talent?: boolean;
  notifications?: boolean;
  notificationsUserId?: string;
  profileChangeRequests?: boolean;
  profileChangeRequestsEmployeeId?: string;
  fees?: boolean;
  feeFilter?: {
    startDate?: string;
    endDate?: string;
    periodCode?: string;
    employeeId?: string;
    excludeVoided?: boolean;
    /**
     * Khi đặt YYYY-MM-DD: chỉ tải đầy đủ cột (`*`) của đúng 1 ngày `detailFeeDate`,
     * các ngày còn lại trong kỳ chỉ tải 7 cột số học nhẹ (is_voided = false) để tính tổng kỳ/ngày.
     */
    detailFeeDate?: string;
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

  const pageSize = Math.max(1, options?.pageSize ?? DEFAULT_PAGE_SIZE);

  if (typeof options?.limit === "number" && options.limit <= pageSize) {
    const { data, error } = await buildQuery(false).limit(options.limit);
    if (error) {
      throw formatSupabaseError(`Lỗi đọc dữ liệu bảng ${table}`, error);
    }
    return (data ?? []) as SqlRow[];
  }

  const probe = buildQuery(false);
  if (typeof probe.range !== "function") {
    const q = typeof options?.limit === "number" ? probe.limit(options.limit) : probe;
    const { data, error } = await q;
    if (error) {
      throw formatSupabaseError(`Lỗi đọc dữ liệu bảng ${table}`, error);
    }
    return (data ?? []) as SqlRow[];
  }

  const maxRows = typeof options?.limit === "number" ? options.limit : Infinity;
  const results: SqlRow[] = [];
  const seenIds = new Set<string>();

  for (let page = 0; page < MAX_PAGINATION_PAGES; page += 1) {
    const from = page * pageSize;
    const remaining = maxRows - results.length;
    if (remaining <= 0) return results;
    const batchTarget = Math.min(pageSize, remaining);
    const to = from + batchTarget - 1;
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
      if (results.length >= maxRows) return results;
    }
    if (batch.length < batchTarget) {
      return results;
    }
  }

  throw new Error(
    `Bảng ${table} vượt quá giới hạn phân trang an toàn (${MAX_PAGINATION_PAGES * pageSize} dòng).`
  );
}

const WRITE_BATCH_CHUNK_SIZE = 500;

export async function insertRows(
  client: SupabaseLikeClient,
  table: string,
  rows: SqlRow[]
): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += WRITE_BATCH_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + WRITE_BATCH_CHUNK_SIZE);
    const { error } = await client.from(table).insert(chunk);
    if (error) {
      throw formatSupabaseError(`Lỗi ghi dữ liệu bảng ${table}`, error);
    }
  }
}

export async function upsertRows(
  client: SupabaseLikeClient,
  table: string,
  rows: SqlRow[],
  onConflict?: string
): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += WRITE_BATCH_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + WRITE_BATCH_CHUNK_SIZE);
    const { error } = await client
      .from(table)
      .upsert(chunk, onConflict ? { onConflict } : undefined);
    if (error) {
      throw formatSupabaseError(`Lỗi cập nhật bảng ${table}`, error);
    }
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
  const detailFeeDate = scope.feeFilter?.detailFeeDate || null;
  const feeDetailEntryFilters: SelectRowFilter[] = [];
  const feeSummaryEntryFilters: SelectRowFilter[] = [];
  if (detailFeeDate) {
    feeDetailEntryFilters.push({
      op: "eq",
      column: "fee_date",
      value: detailFeeDate,
    });
    if (scope.feeFilter?.employeeId) {
      feeDetailEntryFilters.push({
        op: "eq",
        column: "employee_id",
        value: scope.feeFilter.employeeId,
      });
    }
    if (scope.feeFilter?.excludeVoided) {
      feeDetailEntryFilters.push({
        op: "eq",
        column: "is_voided",
        value: false,
      });
    }

    if (scope.feeFilter?.startDate) {
      feeSummaryEntryFilters.push({
        op: "gte",
        column: "fee_date",
        value: scope.feeFilter.startDate,
      });
    }
    if (scope.feeFilter?.endDate) {
      feeSummaryEntryFilters.push({
        op: "lte",
        column: "fee_date",
        value: scope.feeFilter.endDate,
      });
    }
    if (scope.feeFilter?.employeeId) {
      feeSummaryEntryFilters.push({
        op: "eq",
        column: "employee_id",
        value: scope.feeFilter.employeeId,
      });
    }
    feeSummaryEntryFilters.push({
      op: "eq",
      column: "is_voided",
      value: false,
    });
    feeSummaryEntryFilters.push({
      op: "neq",
      column: "fee_date",
      value: detailFeeDate,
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

  const hasPenaltySubsetFilter = Boolean(
    scope.opsFilter &&
      (scope.opsFilter.startDate ||
        scope.opsFilter.endDate ||
        scope.opsFilter.employeeId ||
        scope.opsFilter.onlyCustomActivePenalties)
  );
  const penaltyFilters: SelectRowFilter[] = [];
  const attendanceFilters: SelectRowFilter[] = [];
  const attendancePartnerFilters: SelectRowFilter[] = [];

  if (scope.opsFilter?.startDate) {
    penaltyFilters.push({
      op: "gte",
      column: "incident_date",
      value: scope.opsFilter.startDate,
    });
  }
  if (scope.opsFilter?.endDate) {
    penaltyFilters.push({
      op: "lte",
      column: "incident_date",
      value: scope.opsFilter.endDate,
    });
  }
  const attStartDate =
    scope.opsFilter?.attendanceStartDate ?? scope.opsFilter?.startDate;
  const attEndDate =
    scope.opsFilter?.attendanceEndDate ?? scope.opsFilter?.endDate;
  if (attStartDate) {
    attendanceFilters.push({
      op: "gte",
      column: "mark_date",
      value: attStartDate,
    });
    attendancePartnerFilters.push({
      op: "gte",
      column: "mark_date",
      value: attStartDate,
    });
  }
  if (attEndDate) {
    attendanceFilters.push({
      op: "lte",
      column: "mark_date",
      value: attEndDate,
    });
    attendancePartnerFilters.push({
      op: "lte",
      column: "mark_date",
      value: attEndDate,
    });
  }
  if (scope.opsFilter?.employeeId) {
    penaltyFilters.push({
      op: "eq",
      column: "employee_id",
      value: scope.opsFilter.employeeId,
    });
    attendanceFilters.push({
      op: "eq",
      column: "employee_id",
      value: scope.opsFilter.employeeId,
    });
    attendancePartnerFilters.push({
      op: "eq",
      column: "swap_partner_employee_id",
      value: scope.opsFilter.employeeId,
    });
  }
  if (scope.opsFilter?.onlyCustomActivePenalties) {
    penaltyFilters.push({ op: "eq", column: "is_voided", value: false });
    penaltyFilters.push({ op: "eq", column: "penalty_mode", value: "custom" });
  } else if (scope.opsFilter?.onlyActivePenalties) {
    penaltyFilters.push({ op: "eq", column: "is_voided", value: false });
  }
  if (scope.opsFilter?.excludeVoidedAttendance) {
    attendanceFilters.push({ op: "eq", column: "is_voided", value: false });
    attendancePartnerFilters.push({
      op: "eq",
      column: "is_voided",
      value: false,
    });
  }

  const privateDetailsFilters: SelectRowFilter[] = [];
  if (scope.privateDetailsEmployeeId) {
    privateDetailsFilters.push({
      op: "eq",
      column: "employee_id",
      value: scope.privateDetailsEmployeeId,
    });
  }

  const historyFilters: SelectRowFilter[] = [];
  if (scope.historyEventType) {
    historyFilters.push({
      op: "eq",
      column: "event_type",
      value: scope.historyEventType,
    });
  }
  if (scope.historyEmployeeId) {
    historyFilters.push({
      op: "eq",
      column: "employee_id",
      value: scope.historyEmployeeId,
    });
  }

  const assignmentFilters: SelectRowFilter[] = [];
  if (scope.assessmentsEmployeeId) {
    assignmentFilters.push({
      op: "eq",
      column: "employee_id",
      value: scope.assessmentsEmployeeId,
    });
  }

  const enrollmentFilters: SelectRowFilter[] = [];
  if (scope.idpEmployeeId) {
    enrollmentFilters.push({
      op: "eq",
      column: "employee_id",
      value: scope.idpEmployeeId,
    });
  }

  const profileChangeRequestFilters: SelectRowFilter[] = [];
  if (scope.profileChangeRequestsEmployeeId) {
    profileChangeRequestFilters.push({
      op: "eq",
      column: "employee_id",
      value: scope.profileChangeRequestsEmployeeId,
    });
  }

  const notificationFilters: SelectRowFilter[] = [];
  if (scope.notificationsUserId) {
    notificationFilters.push({
      op: "eq",
      column: "user_id",
      value: scope.notificationsUserId,
    });
  }

  const loadFullAssessments = Boolean(scope.assessments);
  const loadFrameworks = Boolean(scope.assessments || scope.frameworksOnly);
  const loadCyclesAndAssignments = Boolean(
    scope.assessments || scope.assessmentsLight
  );
  const loadFullIdp = Boolean(scope.idp);
  const loadIdpGoals = Boolean(scope.idp || scope.idpGoalsOnly);
  const loadIdpCourses = Boolean(
    scope.idp || scope.idpTrainingAndCoursesOnly || scope.idpCoursesOnly
  );
  const loadIdpSessions = Boolean(
    scope.idp || scope.idpTrainingAndCoursesOnly
  );
  const loadAttendance = Boolean(scope.ops && !scope.opsFilter?.skipAttendance);

  const [
    deptRows,
    teamRows,
    posRows,
    empRows,
    piiRows,
    lineRows,
    histRows,
    penRows,
    supRowsInitial,
    attRowsPrimary,
    attRowsPartner,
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
    feeSummaryEntryRows,
    feePeriodRows,
  ] = await Promise.all([
    scope.org && !scope.skipDepartments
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
      ? selectAllRows(client, "employee_private_details", {
          select: scope.privateDetailsSelect ?? "*",
          filters:
            privateDetailsFilters.length > 0
              ? privateDetailsFilters
              : undefined,
        })
      : Promise.resolve([]),
    scope.reportingLines
      ? selectAllRows(client, "reporting_lines")
      : Promise.resolve([]),
    scope.history
      ? selectAllRows(client, "employee_history", {
          filters: historyFilters.length > 0 ? historyFilters : undefined,
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.ops
      ? selectAllRows(client, "penalty_records", {
          filters: penaltyFilters.length > 0 ? penaltyFilters : undefined,
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.ops && !hasPenaltySubsetFilter
      ? selectAllRows(client, "penalty_supplements", {
          orderBy: { column: "created_at", ascending: true },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    loadAttendance
      ? selectAllRows(client, "attendance_marks", {
          filters: attendanceFilters.length > 0 ? attendanceFilters : undefined,
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    loadAttendance && scope.opsFilter?.employeeId
      ? selectAllRows(client, "attendance_marks", {
          filters: attendancePartnerFilters,
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.users || scope.history || loadFullAssessments
      ? selectAllRows(client, "users", {
          select:
            "id, email, full_name, is_active, last_login_at, must_change_password, password_changed_at, password_reset_by, password_reset_at, created_at",
          orderBy: { column: "created_at", ascending: true },
        })
      : Promise.resolve([]),
    scope.users || scope.userRolesOnly
      ? selectAllRows(client, "user_roles", {
          select: "user_id, role_id, scope_team_id",
        })
      : Promise.resolve([]),
    scope.auditLogs
      ? selectAllRows(client, "audit_logs", {
          filters: scope.auditLogsFilters,
          orderBy: { column: "created_at", ascending: false },
          limit: scope.auditLogsLimit ?? 200,
        })
      : Promise.resolve([]),
    loadFrameworks
      ? selectAllRows(client, "competency_frameworks", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    loadFrameworks
      ? selectAllRows(client, "competency_groups", {
          orderBy: { column: "display_order", ascending: true },
        })
      : Promise.resolve([]),
    loadFrameworks
      ? selectAllRows(client, "competency_criteria", {
          orderBy: { column: "display_order", ascending: true },
        })
      : Promise.resolve([]),
    loadFullAssessments
      ? selectAllRows(client, "behavior_indicators", {
          orderBy: { column: "level", ascending: true },
        })
      : Promise.resolve([]),
    loadCyclesAndAssignments
      ? selectAllRows(client, "assessment_cycles", {
          orderBy: { column: "start_date", ascending: false },
        })
      : Promise.resolve([]),
    loadCyclesAndAssignments
      ? selectAllRows(client, "assessment_assignments", {
          filters:
            assignmentFilters.length > 0 ? assignmentFilters : undefined,
          orderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    loadFullAssessments
      ? selectAllRows(client, "assessment_responses", {
          orderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    loadFullAssessments
      ? selectAllRows(client, "assessment_evidence", {
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    loadFullAssessments
      ? selectAllRows(client, "calibration_records", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    loadFullAssessments
      ? selectAllRows(client, "assessment_approvals", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    loadFullAssessments
      ? selectAllRows(client, "assessment_appeals", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    loadFullAssessments
      ? selectAllRows(client, "cycle_unlock_logs", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    loadFullIdp
      ? selectAllRows(client, "idp_plans", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    loadIdpGoals
      ? selectAllRows(client, "idp_goals", {
          orderBy: { column: "due_date", ascending: true },
        })
      : Promise.resolve([]),
    loadFullIdp
      ? selectAllRows(client, "idp_progress_logs", {
          orderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    loadIdpCourses
      ? selectAllRows(client, "training_courses", {
          orderBy: { column: "code", ascending: true },
        })
      : Promise.resolve([]),
    loadIdpCourses
      ? selectAllRows(client, "course_enrollments", {
          filters:
            enrollmentFilters.length > 0 ? enrollmentFilters : undefined,
          orderBy: { column: "updated_at", ascending: false },
        })
      : Promise.resolve([]),
    loadIdpSessions
      ? selectAllRows(client, "training_sessions", {
          orderBy: { column: "session_date", ascending: false },
          secondaryOrderBy: { column: "created_at", ascending: false },
        })
      : Promise.resolve([]),
    loadIdpSessions
      ? selectAllRows(client, "training_session_reports", {
          orderBy: { column: "updated_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    loadFullIdp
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
          filters:
            notificationFilters.length > 0 ? notificationFilters : undefined,
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.profileChangeRequests
      ? selectAllRows(client, "profile_change_requests", {
          filters:
            profileChangeRequestFilters.length > 0
              ? profileChangeRequestFilters
              : undefined,
          orderBy: { column: "created_at", ascending: false },
          secondaryOrderBy: { column: "id", ascending: true },
        })
      : Promise.resolve([]),
    scope.fees
      ? detailFeeDate
        ? selectAllRows(client, "fee_entries", {
            filters: feeDetailEntryFilters,
            orderBy: { column: "created_at", ascending: false },
            secondaryOrderBy: { column: "id", ascending: true },
          })
        : selectAllRows(client, "fee_entries", {
            filters: feeEntryFilters,
            orderBy: { column: "created_at", ascending: false },
            secondaryOrderBy: { column: "id", ascending: true },
          })
      : Promise.resolve([]),
    scope.fees && detailFeeDate
      ? selectAllRows(client, "fee_entries", {
          select:
            "id, employee_id, fee_date, fee_category, holes, fee_value, is_voided",
          filters: feeSummaryEntryFilters,
          orderBy: { column: "fee_date", ascending: false },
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

  let supRows = supRowsInitial;
  if (scope.ops && hasPenaltySubsetFilter && penRows.length > 0) {
    const penIds = Array.from(
      new Set(
        penRows
          .map((r) => (typeof r.id === "string" ? r.id : ""))
          .filter(Boolean)
      )
    );
    const collected: SqlRow[] = [];
    for (let i = 0; i < penIds.length; i += 200) {
      const chunk = penIds.slice(i, i + 200);
      const chunkRows = await selectAllRows(client, "penalty_supplements", {
        filters: [{ op: "in", column: "penalty_id", value: chunk }],
        orderBy: { column: "created_at", ascending: true },
        secondaryOrderBy: { column: "id", ascending: true },
      });
      collected.push(...chunkRows);
    }
    supRows = collected;
  }

  let attRows = attRowsPrimary;
  if (attRowsPartner.length > 0) {
    const seenAtt = new Set(
      attRowsPrimary.map((r) => (typeof r.id === "string" ? r.id : ""))
    );
    attRows = [...attRowsPrimary];
    for (const row of attRowsPartner) {
      const rid = typeof row.id === "string" ? row.id : "";
      if (rid && seenAtt.has(rid)) continue;
      if (rid) seenAtt.add(rid);
      attRows.push(row);
    }
  }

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

  const needsRoleDefs =
    (scope.users || scope.userRolesOnly) &&
    userRoleRows.some(
      (rr) =>
        typeof rr.role_id === "string" &&
        typeof rr.role_code !== "string" &&
        !rr.roles
    );
  const roleDefRows = needsRoleDefs
    ? await selectAllRows(client, "roles", { select: "id, code" })
    : [];
  const roleCodeById = new Map<string, string>();
  for (const def of roleDefRows) {
    if (typeof def.id === "string" && typeof def.code === "string") {
      roleCodeById.set(def.id, def.code);
    }
  }
  const resolvedUserRoleRows: SqlRow[] = userRoleRows.map((rr) => {
    if (typeof rr.role_code === "string" || rr.roles) {
      return rr;
    }
    const resolvedCode =
      typeof rr.role_id === "string" ? roleCodeById.get(rr.role_id) : undefined;
    return resolvedCode ? { ...rr, role_code: resolvedCode } : rr;
  });

  if (scope.users || scope.userRolesOnly) {
    const assistantIds = new Set<string>();
    for (const rr of resolvedUserRoleRows) {
      const uid = typeof rr.user_id === "string" ? rr.user_id : "";
      if (!uid) continue;
      let roleCode: string | null = null;
      if (typeof rr.role_code === "string") {
        roleCode = rr.role_code;
      } else if (Array.isArray(rr.roles)) {
        const first = (rr.roles[0] as { code?: unknown } | undefined)?.code;
        if (typeof first === "string") roleCode = first;
      } else if (
        rr.roles &&
        typeof rr.roles === "object" &&
        typeof (rr.roles as { code?: unknown }).code === "string"
      ) {
        roleCode = (rr.roles as { code: string }).code;
      }
      if (roleCode === "caddy_assistant") {
        assistantIds.add(uid);
      }
    }
    db.assistantUserIds = Array.from(assistantIds);
  }

  if (scope.users) {
    const empByUserId = new Map<string, string>();
    for (const e of db.employees) {
      if (e.userId) empByUserId.set(e.userId, e.id);
    }
    const rolesByUserId = new Map<string, SqlRow[]>();
    for (const rr of resolvedUserRoleRows) {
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

  if (loadFrameworks) {
    db.competencyFrameworks = rowsToCompetencyFrameworks({
      frameworks: fwRows,
      groups: grpRows,
      criteria: critRows,
      indicators: indRows,
    });
  }
  if (loadCyclesAndAssignments) {
    db.assessmentCycles = cycleRows.map(rowToAssessmentCycle);
    db.assessmentAssignments = asgRows.map(rowToAssessmentAssignment);
  }
  if (loadFullAssessments) {
    db.assessmentResponses = respRows.map(rowToAssessmentResponse);
    db.assessmentEvidence = evRows.map((r) =>
      rowToAssessmentEvidence(r, userNamesById)
    );
    db.calibrationRecords = calRows.map(rowToCalibrationRecord);
    db.assessmentApprovals = apprRows.map(rowToAssessmentApproval);
    db.assessmentAppeals = aplRows.map(rowToAssessmentAppeal);
    db.cycleUnlockLogs = unlockRows.map(rowToCycleUnlockLog);
  }

  if (loadFullIdp) {
    db.idpPlans = idpPlanRows.map(rowToIdpPlan);
    db.idpProgressLogs = idpLogRows.map(rowToIdpProgressLog);
    db.onboardingChecklists = onboardingRows.map(rowToOnboardingItem);
  }
  if (loadIdpGoals) {
    db.idpGoals = idpGoalRows.map(rowToIdpGoal);
  }
  if (loadIdpCourses) {
    db.trainingCourses = courseRows.map(rowToTrainingCourse);
    db.courseEnrollments = enrollmentRows.map(rowToCourseEnrollment);
  }
  if (loadIdpSessions) {
    db.trainingSessions = trainingSessionRows.map(rowToTrainingSession);
    db.trainingSessionReports = trainingReportRows.map(
      rowToTrainingSessionReport
    );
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
    db.feeEntries = [...feeEntryRows, ...feeSummaryEntryRows].map(rowToFeeEntry);
    db.feePeriods = feePeriodRows.map(rowToFeePeriod);
  }

  return db;
}
