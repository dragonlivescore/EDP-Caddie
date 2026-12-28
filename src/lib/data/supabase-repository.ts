import type { AppendAuditLogInput, DataRepository } from "./interface";
import {
  addEmployeeHistoryEventForUser,
  addPenaltySupplementForUser,
  appendAuditLog,
  bulkImportEmployeesForUser,
  bulkSyncHireDatesForUser,
  bulkTransferEmployeesForUser,
  createEmptySandboxDatabase,
  createEmployeeForUser,
  getAdminDashboardStats,
  getEmployeeDetailForUser,
  getOpsStatisticsForUser,
  getOrgMetadata,
  getRawEmployeesSnapshotForValidation,
  listAuditLogsForUser,
  listEmployeesForUser,
  listPenaltiesForUser,
  listProfileChangeRequestsForUser,
  listPublicCaddies,
  listUsersForAdmin,
  recordAttendanceMarkForUser,
  recordPenaltyForUser,
  reviewProfileChangeRequestForUser,
  runWithDbSnapshot,
  submitProfileChangeRequestForUser,
  updateEmployeeForUser,
  updatePenaltyStatusForUser,
  updateUserAccountForAdmin,
  voidOpsRecordForUser,
} from "./repository";
import type {
  AdminDashboardStats,
  EmployeeDetailResult,
  EmployeeFilterParams,
  OpsStatsFilterParams,
  PenaltyListFilterParams,
  PenaltyListResult,
  UpsertEmployeeInput,
  ValidatedExcelEmployeeRow,
} from "./repository-types";
import {
  attendanceMarkToRow,
  auditLogToRow,
  employeeHistoryEventToRow,
  employeeToRow,
  penaltyRecordToRow,
  penaltySupplementToRow,
  privateDetailsToRow,
  profileChangeRequestToRow,
  reportingLineToRow,
  rowToAttendanceMark,
  rowToEmployee,
  rowToPenaltyRecord,
  rowToPenaltySupplement,
  rowToTeam,
  type SqlRow,
} from "./supabase-mappers";
import { notificationToRow } from "@/lib/notifications/supabase-mappers";
import {
  FEE_AUDIT_ACTIONS,
  isFeeAuditAction,
  type AuditLogCategory,
} from "@/lib/audit/categories";
import {
  formatSupabaseError,
  insertRows,
  loadSnapshotFromSupabase,
  selectAllRows,
  type SelectRowFilter,
  updateRowById,
  upsertRows,
} from "./supabase-snapshot";
import { onboardingItemToRow } from "@/lib/idp/supabase-mappers";
import { hasPermission } from "@/lib/rbac/permissions";
import { getCurrentMonthKey, getMonthDateRange } from "@/lib/utils";
import {
  createSupabasePublicClient,
  type SupabaseLikeClient,
} from "@/lib/supabase/query-client";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  AttendanceMarkType,
  AttendanceMarkView,
  AuditLogEntry,
  CaddieGrade,
  Employee,
  EmployeeHistoryEvent,
  EmployeeViewModel,
  HistoryEventType,
  LanguageSkill,
  OpsStatisticsResult,
  PenaltyMode,
  PenaltyRecordView,
  PenaltyStatus,
  Position,
  ProfileChangeRequestStatus,
  ProfileChangeRequestView,
  ProfileSelfUpdatePayload,
  PublicCaddieCard,
  RoleCode,
  SessionUser,
  Team,
  UserAccount,
} from "@/types/domain";

export type SupabaseClientFactory = () => Promise<SupabaseLikeClient | null>;

function publicViewRowToCard(row: SqlRow): PublicCaddieCard {
  return {
    id: String(row.id ?? ""),
    cdCode: String(row.cd_code ?? ""),
    fullName: String(row.full_name ?? ""),
    fullNameNormalized: String(row.full_name_normalized ?? ""),
    avatarUrl: typeof row.avatar_url === "string" ? row.avatar_url : null,
    experienceYears:
      typeof row.experience_years === "number"
        ? row.experience_years
        : Number(row.experience_years ?? 0),
    teamCode: typeof row.team_code === "string" ? row.team_code : null,
    teamName: typeof row.team_name === "string" ? row.team_name : null,
    positionName: String(row.position_name ?? "CD"),
    caddieGrade:
      typeof row.caddie_grade === "string"
        ? (row.caddie_grade as CaddieGrade)
        : null,
    languages: Array.isArray(row.languages)
      ? (row.languages as LanguageSkill[])
      : [],
    personalityTags: Array.isArray(row.personality_tags)
      ? row.personality_tags.map((item) => String(item))
      : [],
    publicSkillStars:
      row.public_skill_stars == null ? null : Number(row.public_skill_stars),
  };
}

const DB_TRIGGER_AUTO_HISTORY_TYPES = new Set([
  "hire",
  "cd_code_change",
  "team_change",
  "position_change",
  "grade_change",
  "contract_change",
  "status_change",
]);

export interface SupabaseDataRepositoryOptions {
  hasDbTriggers?: boolean;
  mode?: "postgres" | "supabase";
}

export class SupabaseDataRepository implements DataRepository {
  readonly mode: "postgres" | "supabase";
  private readonly hasDbTriggers: boolean;

  constructor(
    private readonly customClientFactory?: SupabaseClientFactory,
    options?: SupabaseDataRepositoryOptions
  ) {
    this.mode = options?.mode ?? "supabase";
    this.hasDbTriggers = options?.hasDbTriggers ?? !customClientFactory;
  }

  /**
   * Trên Postgres / Supabase thật, trigger `trg_employees_auto_history` đã tự động chèn các sự kiện
   * lifecycle vào `employee_history`. Lọc bỏ các loại này để tránh chèn trùng vĩnh viễn.
   * (Giữ nguyên khi chạy test với customClientFactory giả lập không có Postgres trigger.)
   */
  private filterManualHistoryEvents(
    events: EmployeeHistoryEvent[]
  ): EmployeeHistoryEvent[] {
    if (!this.hasDbTriggers) return events;
    return events.filter((ev) => !DB_TRIGGER_AUTO_HISTORY_TYPES.has(ev.eventType));
  }

  private async getClient(): Promise<SupabaseLikeClient> {
    const client = this.customClientFactory
      ? await this.customClientFactory()
      : ((await createSupabaseServerClient()) as unknown as SupabaseLikeClient | null);
    if (!client) {
      throw new Error(
        "Chưa xác thực phiên Supabase hoặc thiếu cấu hình kết nối."
      );
    }
    return client;
  }

  private async fetchSingleByEq(
    client: SupabaseLikeClient,
    table: string,
    column: string,
    value: unknown
  ): Promise<SqlRow | null> {
    const { data, error } = await client
      .from(table)
      .select("*")
      .eq(column, value)
      .maybeSingle();
    if (error) {
      throw formatSupabaseError(`Lỗi đọc dữ liệu bảng ${table}`, error);
    }
    return (data as SqlRow | null) ?? null;
  }

  private async getPublicClient(): Promise<SupabaseLikeClient> {
    const client = this.customClientFactory
      ? await this.customClientFactory()
      : createSupabasePublicClient();
    if (!client) {
      throw new Error("Thiếu cấu hình Supabase cho truy vấn công khai.");
    }
    return client;
  }

  async resetSandboxDatabase(_actor: SessionUser): Promise<void> {
    void _actor;
    throw new Error(
      "Khôi phục dữ liệu mẫu chỉ khả dụng ở chế độ Local Sandbox."
    );
  }

  async appendAuditLog(params: AppendAuditLogInput): Promise<AuditLogEntry> {
    const entry = runWithDbSnapshot(createEmptySandboxDatabase(), () =>
      appendAuditLog(params)
    );
    const client = this.customClientFactory
      ? await this.customClientFactory()
      : ((await createSupabaseServerClient()) as unknown as SupabaseLikeClient | null);
    if (client && params.actor) {
      await insertRows(client, "audit_logs", [auditLogToRow(entry)]);
    }
    return entry;
  }

  async getOrgMetadata(): Promise<{
    teams: Team[];
    positions: Position[];
    careerPathPositions: Position[];
  }> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, { org: true });
    return runWithDbSnapshot(snapshot, () => getOrgMetadata());
  }

  async listPublicCaddies(): Promise<PublicCaddieCard[]> {
    const client = await this.getPublicClient();
    if (!this.customClientFactory) {
      const { data, error } = await client.from("public_caddies_v").select("*");
      if (error) {
        throw formatSupabaseError("Lỗi đọc danh bạ công khai", error);
      }
      return ((data ?? []) as SqlRow[]).map(publicViewRowToCard);
    }
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
    });
    return runWithDbSnapshot(snapshot, () => listPublicCaddies());
  }

  async listEmployeesForUser(
    user: SessionUser,
    filters?: EmployeeFilterParams
  ): Promise<EmployeeViewModel[]> {
    const client = await this.getClient();
    const { fromDate, toDate } = getMonthDateRange(getCurrentMonthKey());
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      privateDetails: true,
      reportingLines: true,
      ops: true,
      opsFilter: {
        startDate: fromDate,
        endDate: toDate,
      },
    });
    return runWithDbSnapshot(snapshot, () =>
      listEmployeesForUser(user, filters)
    );
  }

  async getEmployeeDetailForUser(
    user: SessionUser,
    employeeId: string
  ): Promise<EmployeeDetailResult | null> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      privateDetails: true,
      reportingLines: true,
      history: true,
      ops: true,
      opsFilter: {
        employeeId,
      },
    });
    return runWithDbSnapshot(snapshot, () =>
      getEmployeeDetailForUser(user, employeeId)
    );
  }

  async createEmployeeForUser(
    user: SessionUser,
    input: UpsertEmployeeInput
  ): Promise<EmployeeViewModel> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      privateDetails: true,
      reportingLines: true,
    });

    const beforeEmpIds = new Set(snapshot.employees.map((e) => e.id));
    const beforeLineIds = new Set(snapshot.reportingLines.map((r) => r.id));
    const beforeHistIds = new Set(snapshot.history.map((h) => h.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const beforeObIds = new Set(snapshot.onboardingChecklists.map((o) => o.id));

    const result = runWithDbSnapshot(snapshot, () =>
      createEmployeeForUser(user, input)
    );

    const newEmployees = snapshot.employees.filter(
      (e) => !beforeEmpIds.has(e.id)
    );
    const newEmpIds = new Set(newEmployees.map((e) => e.id));
    const newPii = snapshot.privateDetails.filter((p) =>
      newEmpIds.has(p.employeeId)
    );
    const newLines = snapshot.reportingLines.filter(
      (r) => !beforeLineIds.has(r.id)
    );
    const newHistory = snapshot.history.filter(
      (h) => !beforeHistIds.has(h.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    const newObs = snapshot.onboardingChecklists.filter(
      (o) => !beforeObIds.has(o.id)
    );

    await insertRows(client, "employees", newEmployees.map(employeeToRow));
    await upsertRows(
      client,
      "employee_private_details",
      newPii.map(privateDetailsToRow),
      "employee_id"
    );
    await insertRows(
      client,
      "reporting_lines",
      newLines.map(reportingLineToRow)
    );
    const historyToInsert = this.filterManualHistoryEvents(newHistory);
    await insertRows(
      client,
      "employee_history",
      historyToInsert.map(employeeHistoryEventToRow)
    );
    await insertRows(
      client,
      "onboarding_checklists",
      newObs.map(onboardingItemToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return result;
  }

  async updateEmployeeForUser(
    user: SessionUser,
    employeeId: string,
    input: Partial<UpsertEmployeeInput>,
    changeReason?: string
  ): Promise<EmployeeViewModel> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      privateDetails: true,
      reportingLines: true,
    });

    const prevEmp = snapshot.employees.find((e) => e.id === employeeId);
    const prevEmpJson = prevEmp ? JSON.stringify(prevEmp) : "";
    const prevPii = snapshot.privateDetails.find(
      (p) => p.employeeId === employeeId
    );
    const prevPiiJson = prevPii ? JSON.stringify(prevPii) : "";
    const prevLineById = new Map(
      snapshot.reportingLines.map((r) => [r.id, JSON.stringify(r)])
    );
    const beforeHistIds = new Set(snapshot.history.map((h) => h.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () =>
      updateEmployeeForUser(user, employeeId, input, changeReason)
    );

    const afterEmp = snapshot.employees.find((e) => e.id === employeeId);
    if (afterEmp && JSON.stringify(afterEmp) !== prevEmpJson) {
      await updateRowById(client, "employees", employeeId, employeeToRow(afterEmp));
    }

    const afterPii = snapshot.privateDetails.find(
      (p) => p.employeeId === employeeId
    );
    if (afterPii && JSON.stringify(afterPii) !== prevPiiJson) {
      await upsertRows(
        client,
        "employee_private_details",
        [privateDetailsToRow(afterPii)],
        "employee_id"
      );
    }

    for (const line of snapshot.reportingLines) {
      const prev = prevLineById.get(line.id);
      if (prev && prev !== JSON.stringify(line)) {
        await updateRowById(
          client,
          "reporting_lines",
          line.id,
          reportingLineToRow(line)
        );
      }
    }
    const newLines = snapshot.reportingLines.filter(
      (r) => !prevLineById.has(r.id)
    );
    await insertRows(
      client,
      "reporting_lines",
      newLines.map(reportingLineToRow)
    );

    const newHistory = snapshot.history.filter(
      (h) => !beforeHistIds.has(h.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    const historyToInsert = this.filterManualHistoryEvents(newHistory);
    await insertRows(
      client,
      "employee_history",
      historyToInsert.map(employeeHistoryEventToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return result;
  }

  async addEmployeeHistoryEventForUser(
    user: SessionUser,
    employeeId: string,
    payload: {
      eventType: HistoryEventType;
      eventDate: string;
      title: string;
      description?: string;
    }
  ): Promise<EmployeeHistoryEvent> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
    });
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const event = runWithDbSnapshot(snapshot, () =>
      addEmployeeHistoryEventForUser(user, employeeId, payload)
    );

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "employee_history", [
      employeeHistoryEventToRow(event),
    ]);
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return event;
  }

  async recordPenaltyForUser(
    user: SessionUser,
    input: {
      employeeId: string;
      incidentDate: string;
      violationContent: string;
      penaltyMode?: PenaltyMode;
      penaltyDays?: number;
      customHandling?: string | null;
      violationStatus?: PenaltyStatus;
      notes?: string | null;
      clientRequestId?: string | null;
    }
  ): Promise<PenaltyRecordView> {
    const client = await this.getClient();
    const clientRequestId = input.clientRequestId?.trim() || null;

    const [empRow, existingPenRow] = await Promise.all([
      this.fetchSingleByEq(client, "employees", "id", input.employeeId),
      clientRequestId
        ? this.fetchSingleByEq(
            client,
            "penalty_records",
            "client_request_id",
            clientRequestId
          )
        : Promise.resolve(null),
    ]);

    const snapshot = createEmptySandboxDatabase();
    const teamIds = new Set<string>();
    if (empRow) {
      const emp = rowToEmployee(empRow);
      snapshot.employees.push(emp);
      if (emp.teamId) teamIds.add(emp.teamId);
    }

    if (existingPenRow) {
      const existingSupRows = await selectAllRows(client, "penalty_supplements", {
        filters: [{ op: "eq", column: "penalty_id", value: existingPenRow.id }],
        orderBy: { column: "created_at", ascending: true },
      });
      const supMap = new Map([
        [String(existingPenRow.id), existingSupRows.map(rowToPenaltySupplement)],
      ]);
      snapshot.penaltyRecords.push(rowToPenaltyRecord(existingPenRow, supMap));
    }

    if (teamIds.size > 0) {
      const teamRows = await Promise.all(
        Array.from(teamIds).map((tid) =>
          this.fetchSingleByEq(client, "teams", "id", tid)
        )
      );
      for (const t of teamRows) {
        if (t) snapshot.teams.push(rowToTeam(t));
      }
    }

    const beforePenaltyIds = new Set(snapshot.penaltyRecords.map((p) => p.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const beforeNotifIds = new Set(snapshot.notifications.map((n) => n.id));

    const view = runWithDbSnapshot(snapshot, () =>
      recordPenaltyForUser(user, input)
    );

    const newPenalties = snapshot.penaltyRecords.filter(
      (p) => !beforePenaltyIds.has(p.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    const newNotifs = snapshot.notifications.filter(
      (n) => !beforeNotifIds.has(n.id)
    );

    if (newPenalties.length > 0) {
      try {
        await insertRows(
          client,
          "penalty_records",
          newPenalties.map(penaltyRecordToRow)
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (
          clientRequestId &&
          (msg.includes("23505") ||
            msg.includes("uq_penalty_records_client_request_id"))
        ) {
          const dupRow = await this.fetchSingleByEq(
            client,
            "penalty_records",
            "client_request_id",
            clientRequestId
          );
          if (dupRow && String(dupRow.employee_id) === input.employeeId) {
            const dupSupRows = await selectAllRows(client, "penalty_supplements", {
              filters: [{ op: "eq", column: "penalty_id", value: dupRow.id }],
              orderBy: { column: "created_at", ascending: true },
            });
            const supMap = new Map([
              [String(dupRow.id), dupSupRows.map(rowToPenaltySupplement)],
            ]);
            const dupSnapshot = createEmptySandboxDatabase();
            dupSnapshot.employees.push(...snapshot.employees);
            dupSnapshot.teams.push(...snapshot.teams);
            dupSnapshot.penaltyRecords.push(rowToPenaltyRecord(dupRow, supMap));
            return runWithDbSnapshot(dupSnapshot, () =>
              recordPenaltyForUser(user, input)
            );
          }
        }
        throw err;
      }
    }
    if (newAudits.length > 0) {
      await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    }
    if (newNotifs.length > 0) {
      try {
        await insertRows(
          client,
          "notifications",
          newNotifs.map(notificationToRow)
        );
      } catch (err) {
        console.warn("[notifications] penalty-new insert skipped:", err);
      }
    }
    return view;
  }

  async updatePenaltyStatusForUser(
    user: SessionUser,
    penaltyId: string,
    violationStatus: PenaltyStatus
  ): Promise<PenaltyRecordView> {
    const client = await this.getClient();
    const penRow = await this.fetchSingleByEq(
      client,
      "penalty_records",
      "id",
      penaltyId
    );
    const snapshot = createEmptySandboxDatabase();

    if (penRow) {
      const [empRow, supRows] = await Promise.all([
        this.fetchSingleByEq(client, "employees", "id", penRow.employee_id),
        selectAllRows(client, "penalty_supplements", {
          filters: [{ op: "eq", column: "penalty_id", value: penaltyId }],
          orderBy: { column: "created_at", ascending: true },
        }),
      ]);
      const supMap = new Map([[
        String(penRow.id),
        supRows.map(rowToPenaltySupplement),
      ]]);
      snapshot.penaltyRecords.push(rowToPenaltyRecord(penRow, supMap));
      if (empRow) {
        const emp = rowToEmployee(empRow);
        snapshot.employees.push(emp);
        if (emp.teamId) {
          const teamRow = await this.fetchSingleByEq(
            client,
            "teams",
            "id",
            emp.teamId
          );
          if (teamRow) snapshot.teams.push(rowToTeam(teamRow));
        }
      }
    }

    const prevStatus = snapshot.penaltyRecords[0]?.violationStatus;
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const view = runWithDbSnapshot(snapshot, () =>
      updatePenaltyStatusForUser(user, penaltyId, violationStatus)
    );

    const updated = snapshot.penaltyRecords.find((p) => p.id === penaltyId);
    if (updated && prevStatus !== updated.violationStatus) {
      const { data: updatedRows, error: updateError } = await client
        .from("penalty_records")
        .update({
          violation_status: updated.violationStatus,
          updated_at: updated.updatedAt,
        })
        .eq("id", updated.id)
        .eq("is_voided", false)
        .select("id");
      if (updateError) {
        throw formatSupabaseError(
          "Lỗi cập nhật trạng thái biên bản phạt",
          updateError
        );
      }
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error(
          "Không thể cập nhật trạng thái biên bản phạt (bản ghi không tồn tại, đã hủy hoặc không thuộc phạm vi quyền)."
        );
      }
    }
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    if (newAudits.length > 0) {
      await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    }
    return view;
  }

  async listPenaltiesForUser(
    user: SessionUser,
    filters?: PenaltyListFilterParams
  ): Promise<PenaltyListResult> {
    const client = await this.getClient();
    const penFilters: SelectRowFilter[] = [];
    if (!filters?.includeVoided) {
      penFilters.push({ op: "eq", column: "is_voided", value: false });
    }
    if (filters?.employeeId) {
      penFilters.push({
        op: "eq",
        column: "employee_id",
        value: filters.employeeId,
      });
    }
    let fromDate: string | null = null;
    let toDate: string | null = null;
    if (filters?.fromDate && filters?.toDate) {
      fromDate =
        filters.fromDate <= filters.toDate ? filters.fromDate : filters.toDate;
      toDate =
        filters.fromDate <= filters.toDate ? filters.toDate : filters.fromDate;
    } else if (filters?.month && /^\d{4}-\d{2}$/.test(filters.month)) {
      const range = getMonthDateRange(filters.month);
      fromDate = range.fromDate;
      toDate = range.toDate;
    } else {
      fromDate = filters?.fromDate || null;
      toDate = filters?.toDate || null;
    }
    if (fromDate) {
      penFilters.push({ op: "gte", column: "incident_date", value: fromDate });
    }
    if (toDate) {
      penFilters.push({ op: "lte", column: "incident_date", value: toDate });
    }

    const [teamRows, empRows, penRows] = await Promise.all([
      selectAllRows(client, "teams", {
        orderBy: { column: "code", ascending: true },
      }),
      selectAllRows(client, "employees", {
        orderBy: { column: "employee_code", ascending: true },
      }),
      selectAllRows(client, "penalty_records", {
        filters: penFilters,
        orderBy: { column: "incident_date", ascending: false },
        secondaryOrderBy: { column: "created_at", ascending: false },
      }),
    ]);

    const supRows =
      penRows.length > 0
        ? await selectAllRows(client, "penalty_supplements", {
            orderBy: { column: "created_at", ascending: true },
            secondaryOrderBy: { column: "id", ascending: true },
          })
        : [];

    const snapshot = createEmptySandboxDatabase();
    snapshot.teams = teamRows.map(rowToTeam);
    snapshot.employees = empRows.map(rowToEmployee);
    const supMap = new Map<string, ReturnType<typeof rowToPenaltySupplement>[]>();
    for (const sRow of supRows) {
      const sup = rowToPenaltySupplement(sRow);
      const list = supMap.get(sup.penaltyId) ?? [];
      list.push(sup);
      supMap.set(sup.penaltyId, list);
    }
    snapshot.penaltyRecords = penRows.map((row) =>
      rowToPenaltyRecord(row, supMap)
    );

    return runWithDbSnapshot(snapshot, () =>
      listPenaltiesForUser(user, filters)
    );
  }

  async addPenaltySupplementForUser(
    user: SessionUser,
    penaltyId: string,
    input: {
      supplementMode: PenaltyMode;
      additionalPenaltyDays?: number;
      customHandling?: string | null;
      reason: string;
    }
  ): Promise<PenaltyRecordView> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      ops: true,
    });

    const targetBefore = snapshot.penaltyRecords.find(
      (p) => p.id === penaltyId
    );
    const beforeSupIds = new Set(
      (targetBefore?.supplements ?? []).map((s) => s.id)
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const beforeNotifIds = new Set(snapshot.notifications.map((n) => n.id));

    const view = runWithDbSnapshot(snapshot, () =>
      addPenaltySupplementForUser(user, penaltyId, input)
    );

    const targetAfter = snapshot.penaltyRecords.find((p) => p.id === penaltyId);
    const newSups = (targetAfter?.supplements ?? []).filter(
      (s) => !beforeSupIds.has(s.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    const newNotifs = snapshot.notifications.filter(
      (n) => !beforeNotifIds.has(n.id)
    );

    await insertRows(
      client,
      "penalty_supplements",
      newSups.map(penaltySupplementToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    if (newNotifs.length > 0) {
      try {
        await insertRows(
          client,
          "notifications",
          newNotifs.map(notificationToRow)
        );
      } catch (err) {
        console.warn("[notifications] penalty-supp insert skipped:", err);
      }
    }
    return view;
  }

  async recordAttendanceMarkForUser(
    user: SessionUser,
    input: {
      employeeId: string;
      markType: AttendanceMarkType;
      markDate: string;
      swapPartnerEmployeeId?: string | null;
      note?: string | null;
      clientRequestId?: string | null;
    }
  ): Promise<AttendanceMarkView> {
    const client = await this.getClient();
    const clientReqId = input.clientRequestId?.trim() || null;
    const [snapshot, existingMarkRes] = await Promise.all([
      loadSnapshotFromSupabase(client, {
        org: true,
        employees: true,
      }),
      clientReqId
        ? client
            .from("attendance_marks")
            .select("*")
            .eq("client_request_id", clientReqId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (existingMarkRes.error) {
      throw formatSupabaseError(
        "Lỗi kiểm tra trùng bản ghi nghỉ/đổi ca",
        existingMarkRes.error
      );
    }
    if (existingMarkRes.data) {
      snapshot.attendanceMarks.push(
        rowToAttendanceMark(existingMarkRes.data as SqlRow)
      );
    }
    const beforeMarkIds = new Set(snapshot.attendanceMarks.map((m) => m.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const view = runWithDbSnapshot(snapshot, () =>
      recordAttendanceMarkForUser(user, input)
    );

    const newMarks = snapshot.attendanceMarks.filter(
      (m) => !beforeMarkIds.has(m.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    if (newMarks.length > 0) {
      try {
        await insertRows(
          client,
          "attendance_marks",
          newMarks.map(attendanceMarkToRow)
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (
          clientReqId &&
          (msg.includes("23505") || msg.includes("uq_attendance_marks_client_request_id"))
        ) {
          const { data: dupRow } = await client
            .from("attendance_marks")
            .select("*")
            .eq("client_request_id", clientReqId)
            .maybeSingle();
          if (dupRow) {
            snapshot.attendanceMarks = [rowToAttendanceMark(dupRow as SqlRow)];
            return runWithDbSnapshot(snapshot, () =>
              recordAttendanceMarkForUser(user, input)
            );
          }
        }
        throw err;
      }
    }
    if (newAudits.length > 0) {
      await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    }
    return view;
  }

  async voidOpsRecordForUser(
    user: SessionUser,
    input: {
      kind: "penalty" | "attendance";
      recordId: string;
      reason: string;
    }
  ): Promise<void> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      ops: true,
    });
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    runWithDbSnapshot(snapshot, () => voidOpsRecordForUser(user, input));

    if (input.kind === "penalty") {
      const updated = snapshot.penaltyRecords.find(
        (p) => p.id === input.recordId
      );
      if (updated) {
        await updateRowById(
          client,
          "penalty_records",
          updated.id,
          {
            is_voided: updated.isVoided,
            void_reason: updated.voidReason,
            voided_by: updated.voidedBy,
            voided_at: updated.voidedAt,
            updated_at: updated.updatedAt,
          },
          { is_voided: false }
        );
      }
    } else {
      const updated = snapshot.attendanceMarks.find(
        (m) => m.id === input.recordId
      );
      if (updated) {
        await updateRowById(
          client,
          "attendance_marks",
          updated.id,
          {
            is_voided: updated.isVoided,
            void_reason: updated.voidReason,
            voided_by: updated.voidedBy,
            voided_at: updated.voidedAt,
          },
          { is_voided: false }
        );
      }
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
  }

  async getOpsStatisticsForUser(
    user: SessionUser,
    filters?: OpsStatsFilterParams
  ): Promise<OpsStatisticsResult> {
    const client = await this.getClient();
    let fromDate: string;
    let toDate: string;
    if (filters?.fromDate && filters?.toDate) {
      fromDate =
        filters.fromDate <= filters.toDate ? filters.fromDate : filters.toDate;
      toDate =
        filters.fromDate <= filters.toDate ? filters.toDate : filters.fromDate;
    } else {
      const range = getMonthDateRange(filters?.month || getCurrentMonthKey());
      fromDate = range.fromDate;
      toDate = range.toDate;
    }

    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      ops: true,
      opsFilter: {
        startDate: fromDate,
        endDate: toDate,
        employeeId: filters?.employeeId,
      },
    });
    return runWithDbSnapshot(snapshot, () =>
      getOpsStatisticsForUser(user, filters)
    );
  }

  async bulkImportEmployeesForUser(
    user: SessionUser,
    rows: ValidatedExcelEmployeeRow[],
    mode: "insert_only" | "upsert"
  ): Promise<{ inserted: number; updated: number }> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      privateDetails: true,
      reportingLines: true,
    });

    const prevEmpById = new Map(
      snapshot.employees.map((e) => [e.id, JSON.stringify(e)])
    );
    const prevPiiById = new Map(
      snapshot.privateDetails.map((p) => [p.employeeId, JSON.stringify(p)])
    );
    const prevLineIds = new Set(snapshot.reportingLines.map((r) => r.id));
    const prevHistIds = new Set(snapshot.history.map((h) => h.id));
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const summary = runWithDbSnapshot(snapshot, () =>
      bulkImportEmployeesForUser(user, rows, mode)
    );

    const insertedEmps = snapshot.employees.filter(
      (e) => !prevEmpById.has(e.id)
    );
    const updatedEmps = snapshot.employees.filter(
      (e) => prevEmpById.has(e.id) && prevEmpById.get(e.id) !== JSON.stringify(e)
    );
    const changedPii = snapshot.privateDetails.filter(
      (p) =>
        !prevPiiById.has(p.employeeId) ||
        prevPiiById.get(p.employeeId) !== JSON.stringify(p)
    );
    const newLines = snapshot.reportingLines.filter(
      (r) => !prevLineIds.has(r.id)
    );
    const newHistory = snapshot.history.filter((h) => !prevHistIds.has(h.id));
    const newAudits = snapshot.auditLogs.filter(
      (a) => !prevAuditIds.has(a.id)
    );

    await insertRows(client, "employees", insertedEmps.map(employeeToRow));
    await upsertRows(
      client,
      "employees",
      updatedEmps.map(employeeToRow),
      "id"
    );
    await upsertRows(
      client,
      "employee_private_details",
      changedPii.map(privateDetailsToRow),
      "employee_id"
    );
    await insertRows(
      client,
      "reporting_lines",
      newLines.map(reportingLineToRow)
    );
    const historyToInsert = this.filterManualHistoryEvents(newHistory);
    await insertRows(
      client,
      "employee_history",
      historyToInsert.map(employeeHistoryEventToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return summary;
  }

  async bulkSyncHireDatesForUser(
    user: SessionUser,
    updates: Array<{ employeeId: string; hireDate: string }>,
    reason?: string
  ): Promise<{ updated: number; unchanged: number }> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      employees: true,
    });
    const prevHireById = new Map(
      snapshot.employees.map((e) => [e.id, e.hireDate])
    );
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const summary = runWithDbSnapshot(snapshot, () =>
      bulkSyncHireDatesForUser(user, updates, reason)
    );

    const changedEmps = snapshot.employees.filter(
      (e) => prevHireById.has(e.id) && prevHireById.get(e.id) !== e.hireDate
    );
    const now = new Date().toISOString();
    await upsertRows(
      client,
      "employees",
      changedEmps.map((emp) => employeeToRow({ ...emp, updatedAt: now })),
      "id"
    );

    const newAudits = snapshot.auditLogs.filter(
      (a) => !prevAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return summary;
  }

  async bulkTransferEmployeesForUser(
    user: SessionUser,
    input: { employeeIds: string[]; targetTeamId: string; reason: string }
  ): Promise<{ transferred: number; skipped: number }> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      reportingLines: true,
    });

    const prevEmpById = new Map(
      snapshot.employees.map((e) => [e.id, JSON.stringify(e)])
    );
    const prevLineById = new Map(
      snapshot.reportingLines.map((r) => [r.id, JSON.stringify(r)])
    );
    const prevHistIds = new Set(snapshot.history.map((h) => h.id));
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const summary = runWithDbSnapshot(snapshot, () =>
      bulkTransferEmployeesForUser(user, input)
    );

    const changedEmps = snapshot.employees.filter(
      (emp) => prevEmpById.get(emp.id) !== JSON.stringify(emp)
    );
    await upsertRows(client, "employees", changedEmps.map(employeeToRow), "id");

    const changedLines = snapshot.reportingLines.filter((line) => {
      const prev = prevLineById.get(line.id);
      return Boolean(prev && prev !== JSON.stringify(line));
    });
    await upsertRows(
      client,
      "reporting_lines",
      changedLines.map(reportingLineToRow),
      "id"
    );
    const newLines = snapshot.reportingLines.filter((r) => !prevLineById.has(r.id));
    await insertRows(client, "reporting_lines", newLines.map(reportingLineToRow));
    const newHistory = this.filterManualHistoryEvents(
      snapshot.history.filter((h) => !prevHistIds.has(h.id))
    );
    await insertRows(client, "employee_history", newHistory.map(employeeHistoryEventToRow));
    const newAudits = snapshot.auditLogs.filter((a) => !prevAuditIds.has(a.id));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return summary;
  }

  async listUsersForAdmin(
    user: SessionUser
  ): Promise<Array<Omit<UserAccount, "passwordPlainDemo">>> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      users: true,
      employees: true,
    });
    return runWithDbSnapshot(snapshot, () => listUsersForAdmin(user));
  }

  async updateUserAccountForAdmin(
    actor: SessionUser,
    targetUserId: string,
    payload: {
      roles?: RoleCode[];
      scopedTeamIds?: string[];
      isActive?: boolean;
    },
    reason?: string
  ): Promise<Omit<UserAccount, "passwordPlainDemo">> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      users: true,
      employees: true,
    });
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const prevUser = snapshot.users.find((u) => u.id === targetUserId);
    const prevIsActive = prevUser?.isActive;

    const updated = runWithDbSnapshot(snapshot, () =>
      updateUserAccountForAdmin(actor, targetUserId, payload, reason)
    );

    if (
      payload.isActive !== undefined &&
      prevIsActive !== undefined &&
      prevIsActive !== updated.isActive
    ) {
      if (this.mode === "postgres") {
        let updatedLock = false;
        const nowIso = new Date().toISOString();
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const { data: svRow, error: svErr } = await client
            .from("users")
            .select("session_version")
            .eq("id", targetUserId)
            .maybeSingle();
          if (svErr) {
            throw new Error(
              `Không đọc được session_version tài khoản: ${svErr.message}`
            );
          }
          if (!svRow) {
            throw new Error("Không tìm thấy tài khoản.");
          }
          const rawSv = Number(svRow.session_version ?? 1);
          const currentSv = Number.isInteger(rawSv) && rawSv >= 1 ? rawSv : 1;
          const nextSv = updated.isActive ? currentSv : currentSv + 1;
          const { data: updatedRows, error: updateErr } = await client
            .from("users")
            .update({
              is_active: updated.isActive,
              session_version: nextSv,
              updated_at: nowIso,
            })
            .eq("id", targetUserId)
            .eq("session_version", currentSv)
            .select("id");
          if (updateErr) {
            throw new Error(
              `Không thể cập nhật trạng thái tài khoản: ${updateErr.message}`
            );
          }
          if (Array.isArray(updatedRows) && updatedRows.length > 0) {
            updatedLock = true;
            break;
          }
        }
        if (!updatedLock) {
          throw new Error(
            "CONFLICT: Trạng thái phiên tài khoản đang thay đổi đồng thời. Vui lòng thử lại."
          );
        }
      } else {
        const adminClient = createSupabaseAdminClient();
        if (!adminClient) {
          throw new Error(
            "Chưa cấu hình SUPABASE_SERVICE_ROLE_KEY trên máy chủ để đồng bộ khóa/mở khóa Supabase Auth."
          );
        }
        const { error: authErr } = await adminClient.auth.admin.updateUserById(
          targetUserId,
          { ban_duration: updated.isActive ? "none" : "876000h" }
        );
        if (authErr) {
          throw new Error(
            `Không thể đồng bộ trạng thái khóa trên Supabase Auth: ${authErr.message}`
          );
        }
        try {
          await updateRowById(client, "users", targetUserId, {
            is_active: updated.isActive,
            updated_at: new Date().toISOString(),
          });
        } catch (dbErr) {
          // Rollback về đúng trạng thái trước đó (prevIsActive)
          await adminClient.auth.admin.updateUserById(targetUserId, {
            ban_duration: prevIsActive ? "none" : "876000h",
          });
          throw dbErr;
        }
      }
    }

    if (payload.roles !== undefined || payload.scopedTeamIds !== undefined) {
      const roleRows = await selectAllRows(client, "roles", {
        select: "id, code",
      });
      const roleIdByCode = new Map<string, string>();
      for (const r of roleRows) {
        if (typeof r.code === "string" && typeof r.id === "string") {
          roleIdByCode.set(r.code, r.id);
        }
      }

      const desiredRows: SqlRow[] = [];
      for (const roleCode of updated.roles) {
        const roleId = roleIdByCode.get(roleCode);
        if (!roleId) continue;
        if (roleCode === "caddy_supervisor" && updated.scopedTeamIds.length > 0) {
          for (const teamId of updated.scopedTeamIds) {
            desiredRows.push({
              user_id: targetUserId,
              role_id: roleId,
              scope_team_id: teamId,
              assigned_by: actor.id,
            });
          }
        } else {
          desiredRows.push({
            user_id: targetUserId,
            role_id: roleId,
            scope_team_id: null,
            assigned_by: actor.id,
          });
        }
      }

      // Diff insert-then-delete để không bao giờ để user mất sạch vai trò nếu insert lỗi
      const { data: existingRoleRows, error: readRoleErr } = await client
        .from("user_roles")
        .select("id, role_id, scope_team_id")
        .eq("user_id", targetUserId);
      if (readRoleErr) {
        throw formatSupabaseError("Lỗi đọc vai trò hiện tại", readRoleErr);
      }
      const keyOf = (r: { role_id?: unknown; scope_team_id?: unknown }) =>
        `${String(r.role_id ?? "")}::${r.scope_team_id == null ? "null" : String(r.scope_team_id)}`;
      const existingByKey = new Map<string, string>();
      for (const row of existingRoleRows ?? []) {
        if (typeof row.id === "string") {
          existingByKey.set(keyOf(row), row.id);
        }
      }
      const desiredKeys = new Set(desiredRows.map(keyOf));
      const toInsert = desiredRows.filter((row) => !existingByKey.has(keyOf(row)));
      const toDeleteIds = Array.from(existingByKey.entries())
        .filter(([k]) => !desiredKeys.has(k))
        .map(([, id]) => id);

      if (toInsert.length > 0) {
        await insertRows(client, "user_roles", toInsert);
      }
      if (toDeleteIds.length > 0) {
        const { error: delErr } = await client
          .from("user_roles")
          .delete()
          .in("id", toDeleteIds);
        if (delErr) {
          throw formatSupabaseError("Lỗi gỡ vai trò cũ của người dùng", delErr);
        }
      }
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return updated;
  }

  async listAuditLogsForUser(
    user: SessionUser,
    filters?: {
      action?: string;
      search?: string;
      category?: AuditLogCategory;
      limit?: number;
    }
  ): Promise<AuditLogEntry[]> {
    if (!hasPermission(user, "audit_logs:read")) {
      throw new Error("FORBIDDEN");
    }
    const client = await this.getClient();
    const category = filters?.category ?? "all";
    const action = filters?.action;
    const auditLogsFilters: SelectRowFilter[] = [];

    if (action && action !== "all") {
      if (
        (category === "fees" && !isFeeAuditAction(action)) ||
        (category === "system" && isFeeAuditAction(action))
      ) {
        return [];
      }
      auditLogsFilters.push({ op: "eq", column: "action", value: action });
    } else if (category === "fees") {
      auditLogsFilters.push({
        op: "in",
        column: "action",
        value: [...FEE_AUDIT_ACTIONS],
      });
    } else if (category === "system") {
      for (const feeAction of FEE_AUDIT_ACTIONS) {
        auditLogsFilters.push({ op: "neq", column: "action", value: feeAction });
      }
    }

    const baseLimit = filters?.limit ?? 200;
    const snapshot = await loadSnapshotFromSupabase(client, {
      auditLogs: true,
      auditLogsFilters,
      auditLogsLimit: filters?.search?.trim()
        ? Math.max(baseLimit, 500)
        : baseLimit,
    });
    return runWithDbSnapshot(snapshot, () =>
      listAuditLogsForUser(user, filters)
    );
  }

  async getAdminDashboardStats(
    user: SessionUser
  ): Promise<AdminDashboardStats> {
    const client = await this.getClient();
    const { fromDate, toDate } = getMonthDateRange(getCurrentMonthKey());
    const [snapshot, customPenaltyRows] = await Promise.all([
      loadSnapshotFromSupabase(client, {
        org: true,
        employees: true,
        privateDetails: true,
        reportingLines: true,
        ops: true,
        opsFilter: {
          startDate: fromDate,
          endDate: toDate,
        },
        auditLogs: hasPermission(user, "audit_logs:read"),
      }),
      // Kéo thêm các án phạt hình thức "Khác" chưa hủy từ các tháng trước để không mất cảnh báo pendingPenaltySupplementsCount
      selectAllRows(client, "penalty_records", {
        filters: [
          { op: "eq", column: "is_voided", value: false },
          { op: "eq", column: "penalty_mode", value: "custom" },
        ],
        orderBy: { column: "created_at", ascending: false },
        secondaryOrderBy: { column: "id", ascending: true },
      }),
    ]);

    const existingPenaltyIds = new Set(snapshot.penaltyRecords.map((p) => p.id));
    const missingCustomRows = customPenaltyRows.filter((r) => {
      const rid = typeof r.id === "string" ? r.id : "";
      return rid && !existingPenaltyIds.has(rid);
    });
    if (missingCustomRows.length > 0) {
      const missingIds = missingCustomRows.map((r) => String(r.id));
      const extraSupRows: SqlRow[] = [];
      for (let i = 0; i < missingIds.length; i += 200) {
        const chunk = missingIds.slice(i, i + 200);
        const rows = await selectAllRows(client, "penalty_supplements", {
          filters: [{ op: "in", column: "penalty_id", value: chunk }],
          orderBy: { column: "created_at", ascending: true },
        });
        extraSupRows.push(...rows);
      }
      const supMap = new Map<string, ReturnType<typeof rowToPenaltySupplement>[]>();
      for (const sr of extraSupRows) {
        const sup = rowToPenaltySupplement(sr);
        const list = supMap.get(sup.penaltyId) ?? [];
        list.push(sup);
        supMap.set(sup.penaltyId, list);
      }
      for (const pr of missingCustomRows) {
        snapshot.penaltyRecords.push(rowToPenaltyRecord(pr, supMap));
      }
    }

    return runWithDbSnapshot(snapshot, () => getAdminDashboardStats(user));
  }

  async getRawEmployeesSnapshotForValidation(): Promise<Employee[]> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      employees: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      getRawEmployeesSnapshotForValidation()
    );
  }

  async listProfileChangeRequestsForUser(
    user: SessionUser,
    filters?: { status?: ProfileChangeRequestStatus | "all"; employeeId?: string }
  ): Promise<ProfileChangeRequestView[]> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      users: true,
      profileChangeRequests: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      listProfileChangeRequestsForUser(user, filters)
    );
  }

  async submitProfileChangeRequestForUser(
    user: SessionUser,
    input: {
      requestedFields: ProfileSelfUpdatePayload;
      note?: string | null;
    }
  ): Promise<ProfileChangeRequestView> {
    const client = await this.getClient();
    const adminClient = this.customClientFactory
      ? null
      : ((createSupabaseAdminClient() as unknown as SupabaseLikeClient | null) ??
          null);
    const shouldLoadUsers = Boolean(this.customClientFactory || adminClient);

    // Luôn tải PII chính chủ (RLS `pii_select_strict` đã cho phép `employee_id = app.current_employee_id()`)
    // để bảo toàn `previous_fields` và cho phép xóa trắng trường PII hiện có.
    const [snapshot, adminUsersSnapshot] = await Promise.all([
      loadSnapshotFromSupabase(client, {
        org: true,
        skipDepartments: true,
        employees: true,
        privateDetails:
          Boolean(user.employeeId) || hasPermission(user, "employee_pii:read"),
        privateDetailsEmployeeId: user.employeeId ?? undefined,
        users: Boolean(this.customClientFactory),
        profileChangeRequests: true,
        profileChangeRequestsEmployeeId: user.employeeId ?? undefined,
      }),
      !this.customClientFactory && adminClient && shouldLoadUsers
        ? loadSnapshotFromSupabase(adminClient, {
            employees: true,
            users: true,
          })
        : Promise.resolve(null),
    ]);

    if (adminUsersSnapshot) {
      snapshot.users = adminUsersSnapshot.users;
    }

    const beforeReqIds = new Set(
      snapshot.profileChangeRequests.map((r) => r.id)
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const beforeNotifIds = new Set(snapshot.notifications.map((n) => n.id));

    const created = runWithDbSnapshot(snapshot, () =>
      submitProfileChangeRequestForUser(user, input)
    );

    const newReqs = snapshot.profileChangeRequests.filter(
      (r) => !beforeReqIds.has(r.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    const newNotifs = snapshot.notifications.filter(
      (n) => !beforeNotifIds.has(n.id)
    );

    await insertRows(
      client,
      "profile_change_requests",
      newReqs.map(profileChangeRequestToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    // Trên Supabase Live: trigger `trg_notify_new_profile_change_request` (0032, SECURITY DEFINER)
    // tự động đẩy thông báo cho GOM / CD Master / Tổ trưởng tổ chính mà không bị RLS của CD chặn.
    // Nếu có `adminClient` (phòng trường hợp môi trường chưa chạy 0032) hoặc mock test client:
    // upsert theo `(user_id, dedupe_key)` để đảm bảo có thông báo và tuyệt đối không trùng lặp.
    if (newNotifs.length > 0) {
      if (this.customClientFactory) {
        try {
          await upsertRows(
            client,
            "notifications",
            newNotifs.map(notificationToRow),
            "user_id,dedupe_key"
          );
        } catch (err) {
          console.warn(
            "[notifications] profile-change-request custom client upsert skipped:",
            err
          );
        }
      } else if (adminClient) {
        try {
          await adminClient
            .from("notifications")
            .upsert(newNotifs.map(notificationToRow), {
              onConflict: "user_id,dedupe_key",
              ignoreDuplicates: true,
            });
        } catch (err) {
          console.warn(
            "[notifications] profile-change-request admin upsert skipped:",
            err
          );
        }
      }
    }
    return created;
  }

  async reviewProfileChangeRequestForUser(
    user: SessionUser,
    requestId: string,
    input: {
      action: "approve" | "reject";
      reviewNote?: string | null;
    }
  ): Promise<ProfileChangeRequestView> {
    const client = await this.getClient();
    const allowPiiWrite = hasPermission(user, "employee_pii:write");
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      privateDetails: allowPiiWrite,
      users: true,
      profileChangeRequests: true,
    });

    const prevReq = snapshot.profileChangeRequests.find(
      (r) => r.id === requestId
    );
    const prevEmp = prevReq
      ? snapshot.employees.find((e) => e.id === prevReq.employeeId)
      : undefined;
    const prevEmpJson = prevEmp ? JSON.stringify(prevEmp) : "";
    const prevPii = prevReq
      ? snapshot.privateDetails.find((p) => p.employeeId === prevReq.employeeId)
      : undefined;
    const prevPiiJson = prevPii ? JSON.stringify(prevPii) : "";
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const beforeNotifIds = new Set(snapshot.notifications.map((n) => n.id));

    const updated = runWithDbSnapshot(snapshot, () =>
      reviewProfileChangeRequestForUser(user, requestId, input)
    );

    const afterReq = snapshot.profileChangeRequests.find(
      (r) => r.id === requestId
    );
    if (afterReq) {
      await updateRowById(
        client,
        "profile_change_requests",
        requestId,
        profileChangeRequestToRow(afterReq)
      );
    }

    if (input.action === "approve" && afterReq) {
      const afterEmp = snapshot.employees.find(
        (e) => e.id === afterReq.employeeId
      );
      if (afterEmp && JSON.stringify(afterEmp) !== prevEmpJson) {
        await updateRowById(
          client,
          "employees",
          afterEmp.id,
          employeeToRow(afterEmp)
        );
      }

      if (allowPiiWrite) {
        const afterPii = snapshot.privateDetails.find(
          (p) => p.employeeId === afterReq.employeeId
        );
        if (afterPii && JSON.stringify(afterPii) !== prevPiiJson) {
          await upsertRows(
            client,
            "employee_private_details",
            [privateDetailsToRow(afterPii)],
            "employee_id"
          );
        }
      }
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    const newNotifs = snapshot.notifications.filter(
      (n) => !beforeNotifIds.has(n.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    await insertRows(
      client,
      "notifications",
      newNotifs.map(notificationToRow)
    );
    return updated;
  }
}
