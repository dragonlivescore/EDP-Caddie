import type {
  FeeDayEntriesQueryFilters,
  FeeDayEntriesResult,
  FeeGuestReportData,
  FeeGuestReportQueryFilters,
  FeePageBootstrapData,
  FeePeriodQueryFilters,
  FeeRepository,
  SetFeePeriodStatusInput,
  SignFeeInput,
  UpdateFeeInput,
  VoidFeeInput,
} from "./interface";
import { queryPersonalFeeRank } from "./personal-rank";
import {
  getFeePeriodByKey,
  getFeePeriodForDate,
  parseStrictFeePeriodKey,
} from "./period";
import {
  getDailyGuestReportForUser,
  getFeeDayEntriesForUser,
  getFeePageBootstrapForUser,
  getFeePeriodOverviewForUser,
  recordFeeExportAudit,
  setFeePeriodStatusForUser,
  signFeeForUser,
  updateFeeEntryForUser,
  validateGuestReportDateRange,
  voidFeeEntryForUser,
} from "./repository";
import {
  feeEntryToRow,
  feePeriodToRow,
  rowToFeeEntry,
  rowToFeePeriod,
} from "./supabase-mappers";
import {
  createEmptySandboxDatabase,
  runWithDbSnapshot,
} from "@/lib/data/repository";
import {
  auditLogToRow,
  rowToEmployee,
  rowToTeam,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import type { SupabaseClientFactory } from "@/lib/data/supabase-repository";
import {
  formatSupabaseError,
  insertRows,
  loadSnapshotFromSupabase,
  updateRowById,
  upsertRows,
} from "@/lib/data/supabase-snapshot";
import { notificationToRow } from "@/lib/notifications/supabase-mappers";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidIsoCalendarDate, normalizeCdCode } from "@/lib/utils";
import type {
  FeeEntryView,
  FeePeriodOverview,
  FeePeriodRecord,
  SessionUser,
} from "@/types/domain";

export class SupabaseFeeRepository implements FeeRepository {
  readonly mode: "postgres" | "supabase";

  constructor(
    private readonly customClientFactory?: SupabaseClientFactory,
    mode: "postgres" | "supabase" = "supabase"
  ) {
    this.mode = mode;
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

  private async fetchActiveEmployeeByCdCode(
    client: SupabaseLikeClient,
    cdCode: string
  ): Promise<SqlRow | null> {
    const norm = normalizeCdCode(cdCode);
    if (!norm) return null;
    const { data, error } = await client
      .from("employees")
      .select("*")
      .eq("cd_code", norm)
      .neq("employment_status", "resigned")
      .maybeSingle();
    if (error) {
      throw formatSupabaseError("Lỗi đọc dữ liệu bảng employees", error);
    }
    return (data as SqlRow | null) ?? null;
  }

  async getFeePeriodOverviewForUser(
    actor: SessionUser,
    filters?: FeePeriodQueryFilters
  ): Promise<FeePeriodOverview> {
    const client = await this.getClient();
    const resolved = getFeePeriodByKey(filters?.periodCode);
    const rawSelected = filters?.selectedDate?.trim() || null;
    const detailFeeDate =
      rawSelected &&
      rawSelected !== "all" &&
      isValidIsoCalendarDate(rawSelected)
        ? rawSelected
        : undefined;
    const wantSelfRank = Boolean(
      filters?.employeeId &&
        actor.employeeId &&
        filters.employeeId === actor.employeeId
    );
    const [snapshot, myFeeRank] = await Promise.all([
      loadSnapshotFromSupabase(client, {
        org: true,
        employees: true,
        privateDetails: !detailFeeDate,
        privateDetailsSelect: "employee_id, gender",
        userRolesOnly: true,
        fees: true,
        feeFilter: {
          startDate: resolved.startDate,
          endDate: resolved.endDate,
          periodCode: resolved.periodCode,
          employeeId: filters?.employeeId,
          excludeVoided: filters?.includeVoided === false,
          detailFeeDate,
        },
      }),
      wantSelfRank &&
      filters?.employeeId &&
      !(this.customClientFactory && this.mode === "supabase")
        ? queryPersonalFeeRank(
            this.mode,
            resolved.startDate,
            resolved.endDate,
            filters.employeeId
          )
        : Promise.resolve(undefined),
    ]);
    const overview = runWithDbSnapshot(snapshot, () =>
      getFeePeriodOverviewForUser(actor, filters)
    );
    if (wantSelfRank) {
      overview.myFeeRank = myFeeRank ?? null;
    }
    return overview;
  }

  async getFeeDayEntriesForUser(
    actor: SessionUser,
    filters: FeeDayEntriesQueryFilters
  ): Promise<FeeDayEntriesResult> {
    const feeDate = (filters.feeDate ?? "").trim();
    if (!isValidIsoCalendarDate(feeDate)) {
      throw new Error("Ngày xem fee không hợp lệ (định dạng YYYY-MM-DD).");
    }
    const client = await this.getClient();
    const resolved = getFeePeriodForDate(feeDate);
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      skipDepartments: true,
      employees: true,
      privateDetails: false,
      userRolesOnly: Boolean(filters.teamId),
      fees: true,
      feeFilter: {
        startDate: feeDate,
        endDate: feeDate,
        periodCode: resolved.periodCode,
        employeeId: filters.employeeId,
        excludeVoided: filters.includeVoided === false,
      },
    });
    return runWithDbSnapshot(snapshot, () =>
      getFeeDayEntriesForUser(actor, {
        ...filters,
        periodCode: resolved.periodCode,
        feeDate,
      })
    );
  }

  async getFeePageBootstrapForUser(
    actor: SessionUser,
    periodCode?: string,
    selectedDate?: string | null
  ): Promise<FeePageBootstrapData> {
    const client = await this.getClient();
    const resolved = getFeePeriodByKey(periodCode);
    const rawSelected = selectedDate?.trim() || null;
    const detailFeeDate =
      rawSelected &&
      rawSelected !== "all" &&
      isValidIsoCalendarDate(rawSelected)
        ? rawSelected
        : undefined;
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      skipDepartments: true,
      employees: true,
      privateDetails: false,
      userRolesOnly: true,
      fees: true,
      feeFilter: {
        startDate: resolved.startDate,
        endDate: resolved.endDate,
        periodCode: resolved.periodCode,
        detailFeeDate,
      },
    });
    return runWithDbSnapshot(snapshot, () =>
      getFeePageBootstrapForUser(actor, resolved.periodCode, selectedDate)
    );
  }

  async getDailyGuestReportForUser(
    actor: SessionUser,
    filters: FeeGuestReportQueryFilters
  ): Promise<FeeGuestReportData> {
    const validated = validateGuestReportDateRange(
      filters.startDate,
      filters.endDate
    );
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      userRolesOnly: true,
      fees: true,
      feeFilter: {
        startDate: validated.startDate,
        endDate: validated.endDate,
        excludeVoided: true,
      },
    });
    return runWithDbSnapshot(snapshot, () =>
      getDailyGuestReportForUser(actor, {
        ...filters,
        startDate: validated.startDate,
        endDate: validated.endDate,
      })
    );
  }

  async signFeeForUser(
    actor: SessionUser,
    input: SignFeeInput
  ): Promise<FeeEntryView> {
    const client = await this.getClient();
    const feeDate = (input.feeDate ?? "").trim();
    const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(feeDate);
    const periodCode = isValidDate
      ? getFeePeriodForDate(feeDate).periodCode
      : null;
    const clientRequestId = input.clientRequestId?.trim() || null;

    const targetEmpPromise: Promise<SqlRow | null> = input.employeeId
      ? this.fetchSingleByEq(client, "employees", "id", input.employeeId)
      : input.cdCode && input.cdCode.trim().length > 0
        ? this.fetchActiveEmployeeByCdCode(client, input.cdCode)
        : actor.employeeId
          ? this.fetchSingleByEq(client, "employees", "id", actor.employeeId)
          : Promise.resolve(null);

    const [targetEmpRow, periodRow, existingEntryRow] = await Promise.all([
      targetEmpPromise,
      periodCode
        ? this.fetchSingleByEq(client, "fee_periods", "period_code", periodCode)
        : Promise.resolve(null),
      clientRequestId
        ? this.fetchSingleByEq(
            client,
            "fee_entries",
            "client_request_id",
            clientRequestId
          )
        : Promise.resolve(null),
    ]);

    const snapshot = createEmptySandboxDatabase();
    if (periodRow) {
      snapshot.feePeriods.push(rowToFeePeriod(periodRow));
    }

    const loadedEmpIds = new Set<string>();
    const teamIdsToFetch = new Set<string>();

    if (targetEmpRow) {
      const emp = rowToEmployee(targetEmpRow);
      snapshot.employees.push(emp);
      loadedEmpIds.add(emp.id);
      if (emp.teamId) teamIdsToFetch.add(emp.teamId);
    }

    if (existingEntryRow) {
      const existingEntry = rowToFeeEntry(existingEntryRow);
      snapshot.feeEntries.push(existingEntry);
      const dupPeriodCode = getFeePeriodForDate(existingEntry.feeDate).periodCode;
      const [dupEmpRow, dupPeriodRow] = await Promise.all([
        !loadedEmpIds.has(existingEntry.employeeId)
          ? this.fetchSingleByEq(
              client,
              "employees",
              "id",
              existingEntry.employeeId
            )
          : Promise.resolve(null),
        dupPeriodCode !== periodCode
          ? this.fetchSingleByEq(
              client,
              "fee_periods",
              "period_code",
              dupPeriodCode
            )
          : Promise.resolve(null),
      ]);
      if (dupEmpRow) {
        const dupEmp = rowToEmployee(dupEmpRow);
        snapshot.employees.push(dupEmp);
        loadedEmpIds.add(dupEmp.id);
        if (dupEmp.teamId) teamIdsToFetch.add(dupEmp.teamId);
      }
      if (dupPeriodRow) {
        snapshot.feePeriods.push(rowToFeePeriod(dupPeriodRow));
      }
    }

    if (teamIdsToFetch.size > 0) {
      const teamRows = await Promise.all(
        Array.from(teamIdsToFetch).map((teamId) =>
          this.fetchSingleByEq(client, "teams", "id", teamId)
        )
      );
      for (const teamRow of teamRows) {
        if (teamRow) {
          snapshot.teams.push(rowToTeam(teamRow));
        }
      }
    }

    const prevEntryIds = new Set(snapshot.feeEntries.map((e) => e.id));
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const prevNotifIds = new Set(snapshot.notifications.map((n) => n.id));

    const result = runWithDbSnapshot(snapshot, () =>
      signFeeForUser(actor, input)
    );

    const newEntries = snapshot.feeEntries.filter(
      (e) => !prevEntryIds.has(e.id)
    );
    try {
      await insertRows(client, "fee_entries", newEntries.map(feeEntryToRow));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (
        clientRequestId &&
        (msg.includes("23505") || msg.includes("uq_fee_entries_client_request"))
      ) {
        // Concurrent idempotent retry: fetch existing row and return cleanly if accessible
        const existingRow = await this.fetchSingleByEq(
          client,
          "fee_entries",
          "client_request_id",
          clientRequestId
        );
        if (existingRow) {
          const existingEntry = rowToFeeEntry(existingRow);
          const replaySnapshot = createEmptySandboxDatabase();
          replaySnapshot.feeEntries.push(existingEntry);
          replaySnapshot.employees.push(...snapshot.employees);
          replaySnapshot.teams.push(...snapshot.teams);
          replaySnapshot.feePeriods.push(...snapshot.feePeriods);
          return runWithDbSnapshot(replaySnapshot, () =>
            signFeeForUser(actor, input)
          );
        }
        throw new Error(
          "Lượt ký fee này đã được ghi nhận trước đó (trùng mã chống lặp). Vui lòng tải lại danh sách để kiểm tra."
        );
      }
      throw err;
    }

    const newAudits = snapshot.auditLogs.filter((a) => !prevAuditIds.has(a.id));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    const newNotifs = snapshot.notifications.filter(
      (n) => !prevNotifIds.has(n.id)
    );
    if (newNotifs.length > 0) {
      try {
        await insertRows(
          client,
          "notifications",
          newNotifs.map(notificationToRow)
        );
      } catch (err) {
        console.warn("[notifications] proxy-sign insert skipped:", err);
      }
    }

    return result;
  }

  async voidFeeEntryForUser(
    actor: SessionUser,
    input: VoidFeeInput
  ): Promise<FeeEntryView> {
    const client = await this.getClient();
    const entryRow = await this.fetchSingleByEq(
      client,
      "fee_entries",
      "id",
      input.entryId
    );
    const snapshot = createEmptySandboxDatabase();

    if (entryRow) {
      const entry = rowToFeeEntry(entryRow);
      snapshot.feeEntries.push(entry);
      const periodCode = getFeePeriodForDate(entry.feeDate).periodCode;
      const [empRow, periodRow] = await Promise.all([
        this.fetchSingleByEq(client, "employees", "id", entry.employeeId),
        this.fetchSingleByEq(client, "fee_periods", "period_code", periodCode),
      ]);
      if (periodRow) {
        snapshot.feePeriods.push(rowToFeePeriod(periodRow));
      }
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
          if (teamRow) {
            snapshot.teams.push(rowToTeam(teamRow));
          }
        }
      }
    }

    const prevEntryById = new Map(
      snapshot.feeEntries.map((e) => [e.id, JSON.stringify(e)])
    );
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const prevNotifIds = new Set(snapshot.notifications.map((n) => n.id));

    const result = runWithDbSnapshot(snapshot, () =>
      voidFeeEntryForUser(actor, input)
    );

    for (const entry of snapshot.feeEntries) {
      const prev = prevEntryById.get(entry.id);
      if (prev && prev !== JSON.stringify(entry)) {
        await updateRowById(
          client,
          "fee_entries",
          entry.id,
          {
            is_voided: entry.isVoided,
            void_reason: entry.voidReason,
            voided_by: entry.voidedBy,
            voided_at: entry.voidedAt,
            updated_at: entry.updatedAt,
          },
          { is_voided: false }
        );
      }
    }

    const newAudits = snapshot.auditLogs.filter((a) => !prevAuditIds.has(a.id));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    const newNotifs = snapshot.notifications.filter(
      (n) => !prevNotifIds.has(n.id)
    );
    if (newNotifs.length > 0) {
      try {
        await insertRows(
          client,
          "notifications",
          newNotifs.map(notificationToRow)
        );
      } catch (err) {
        console.warn("[notifications] fee-void insert skipped:", err);
      }
    }

    return result;
  }

  async updateFeeEntryForUser(
    actor: SessionUser,
    input: UpdateFeeInput
  ): Promise<FeeEntryView> {
    const client = await this.getClient();
    const entryRow = await this.fetchSingleByEq(
      client,
      "fee_entries",
      "id",
      input.entryId
    );
    const snapshot = createEmptySandboxDatabase();

    if (entryRow) {
      const entry = rowToFeeEntry(entryRow);
      snapshot.feeEntries.push(entry);
      const oldPeriodCode = getFeePeriodForDate(entry.feeDate).periodCode;
      const newFeeDate = (input.feeDate ?? "").trim();
      const newPeriodCode = isValidIsoCalendarDate(newFeeDate)
        ? getFeePeriodForDate(newFeeDate).periodCode
        : null;

      const [empRow, oldPeriodRow, newPeriodRow] = await Promise.all([
        this.fetchSingleByEq(client, "employees", "id", entry.employeeId),
        this.fetchSingleByEq(
          client,
          "fee_periods",
          "period_code",
          oldPeriodCode
        ),
        newPeriodCode && newPeriodCode !== oldPeriodCode
          ? this.fetchSingleByEq(
              client,
              "fee_periods",
              "period_code",
              newPeriodCode
            )
          : Promise.resolve(null),
      ]);
      if (oldPeriodRow) {
        snapshot.feePeriods.push(rowToFeePeriod(oldPeriodRow));
      }
      if (newPeriodRow) {
        snapshot.feePeriods.push(rowToFeePeriod(newPeriodRow));
      }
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
          if (teamRow) {
            snapshot.teams.push(rowToTeam(teamRow));
          }
        }
      }
    }

    const prevEntryById = new Map(
      snapshot.feeEntries.map((e) => [e.id, JSON.stringify(e)])
    );
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const prevNotifIds = new Set(snapshot.notifications.map((n) => n.id));

    const result = runWithDbSnapshot(snapshot, () =>
      updateFeeEntryForUser(actor, input)
    );

    for (const entry of snapshot.feeEntries) {
      const prev = prevEntryById.get(entry.id);
      if (prev && prev !== JSON.stringify(entry)) {
        await updateRowById(
          client,
          "fee_entries",
          entry.id,
          {
            fee_date: entry.feeDate,
            fee_category: entry.feeCategory,
            holes: entry.holes,
            fee_value: entry.feeValue,
            note: entry.note,
            guest_name: entry.guestName ?? null,
            bdc_last4: entry.bdcLast4 ?? null,
            cart_number: entry.cartNumber ?? null,
            updated_at: entry.updatedAt,
          },
          { is_voided: false }
        );
      }
    }

    const newAudits = snapshot.auditLogs.filter((a) => !prevAuditIds.has(a.id));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    const newNotifs = snapshot.notifications.filter(
      (n) => !prevNotifIds.has(n.id)
    );
    if (newNotifs.length > 0) {
      try {
        await insertRows(
          client,
          "notifications",
          newNotifs.map(notificationToRow)
        );
      } catch (err) {
        console.warn("[notifications] fee-edit insert skipped:", err);
      }
    }

    return result;
  }

  async setFeePeriodStatusForUser(
    actor: SessionUser,
    input: SetFeePeriodStatusInput
  ): Promise<FeePeriodRecord> {
    const client = await this.getClient();
    const resolved = parseStrictFeePeriodKey(input.periodCode);
    const existingPeriodRow = await this.fetchSingleByEq(
      client,
      "fee_periods",
      "period_code",
      resolved.periodCode
    );

    const snapshot = createEmptySandboxDatabase();
    if (existingPeriodRow) {
      snapshot.feePeriods.push(rowToFeePeriod(existingPeriodRow));
    }

    const prevPeriodById = new Map(
      snapshot.feePeriods.map((p) => [p.id, JSON.stringify(p)])
    );
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () =>
      setFeePeriodStatusForUser(actor, input)
    );

    const changedPeriods = snapshot.feePeriods.filter(
      (p) =>
        !prevPeriodById.has(p.id) ||
        prevPeriodById.get(p.id) !== JSON.stringify(p)
    );
    await upsertRows(
      client,
      "fee_periods",
      changedPeriods.map(feePeriodToRow),
      "period_code"
    );

    const newAudits = snapshot.auditLogs.filter((a) => !prevAuditIds.has(a.id));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return result;
  }

  async recordFeeExportAudit(
    actor: SessionUser,
    meta: { periodCode: string; teamId?: string | null; rowCount: number }
  ): Promise<void> {
    const client = await this.getClient();
    const snapshot = createEmptySandboxDatabase();
    runWithDbSnapshot(snapshot, () => {
      recordFeeExportAudit(actor, meta);
    });
    await insertRows(client, "audit_logs", snapshot.auditLogs.map(auditLogToRow));
  }
}
