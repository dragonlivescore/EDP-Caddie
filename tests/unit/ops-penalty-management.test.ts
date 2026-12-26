import { beforeEach, describe, expect, it } from "vitest";
import {
  listAuditLogsForUser,
  listEmployeesForUser,
  listPenaltiesForUser,
  recordPenaltyForUser,
  resetSandboxDatabase,
  updatePenaltyStatusForUser,
  voidOpsRecordForUser,
} from "@/lib/data/repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  employeeToRow,
  penaltyRecordToRow,
  penaltySupplementToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { SessionUser } from "@/types/domain";

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Nguyễn Hoài Nam (Caddie Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: "emp-cm-1",
  mode: "sandbox",
};

const TRAINER_USER: SessionUser = {
  id: "usr-trainer",
  email: "trainer@edpcaddie.vn",
  fullName: "Caddie Trainer",
  roles: ["caddy_trainer"],
  primaryRole: "caddy_trainer",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: "emp-tr-1",
  mode: "sandbox",
};

function createMockSupabaseClient(
  tables: Map<string, SqlRow[]>,
  opts?: { blockPenaltyUpdate?: boolean; simulateDupOnInsert?: boolean }
): SupabaseLikeClient {
  let insertOnce = true;

  class MockBuilder implements SupabaseQueryBuilder<SqlRow> {
    private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    private payload: SqlRow | SqlRow[] | null = null;
    private filters: Array<(row: SqlRow) => boolean> = [];
    private orderCol: string | null = null;
    private orderAsc = true;
    private limitCount: number | null = null;

    constructor(private readonly table: string) {}

    private rows(): SqlRow[] {
      if (!tables.has(this.table)) tables.set(this.table, []);
      return tables.get(this.table)!;
    }

    select(): SupabaseQueryBuilder<SqlRow> {
      return this;
    }
    insert(values: SqlRow | SqlRow[]): SupabaseQueryBuilder<SqlRow> {
      this.op = "insert";
      this.payload = values;
      return this;
    }
    update(values: SqlRow): SupabaseQueryBuilder<SqlRow> {
      this.op = "update";
      this.payload = values;
      return this;
    }
    upsert(values: SqlRow | SqlRow[]): SupabaseQueryBuilder<SqlRow> {
      this.op = "upsert";
      this.payload = values;
      return this;
    }
    delete(): SupabaseQueryBuilder<SqlRow> {
      this.op = "delete";
      return this;
    }
    eq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
      this.filters.push((r) => r[column] === value);
      return this;
    }
    neq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
      this.filters.push((r) => r[column] !== value);
      return this;
    }
    in(column: string, values: unknown[]): SupabaseQueryBuilder<SqlRow> {
      const set = new Set(values);
      this.filters.push((r) => set.has(r[column]));
      return this;
    }
    is(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
      this.filters.push((r) => (r[column] ?? null) === value);
      return this;
    }
    gte(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
      this.filters.push((r) => String(r[column] ?? "") >= String(value));
      return this;
    }
    lte(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
      this.filters.push((r) => String(r[column] ?? "") <= String(value));
      return this;
    }
    order(column: string, o?: { ascending?: boolean }): SupabaseQueryBuilder<SqlRow> {
      this.orderCol = column;
      this.orderAsc = o?.ascending ?? true;
      return this;
    }
    limit(count: number): SupabaseQueryBuilder<SqlRow> {
      this.limitCount = count;
      return this;
    }

    private run(): SupabaseQueryResult<SqlRow[]> {
      const rows = this.rows();
      if (this.op === "insert") {
        const list = Array.isArray(this.payload)
          ? this.payload
          : this.payload
            ? [this.payload]
            : [];
        if (
          opts?.simulateDupOnInsert &&
          this.table === "penalty_records" &&
          insertOnce
        ) {
          insertOnce = false;
          // Insert first so the retry lookup finds it, then return 23505
          rows.push(...list.map((r) => structuredClone(r)));
          return {
            data: null,
            error: {
              code: "23505",
              message:
                'duplicate key value violates unique constraint "uq_penalty_records_client_request_id"',
            },
          };
        }
        const cloned = list.map((r) => structuredClone(r));
        rows.push(...cloned);
        return { data: cloned, error: null };
      }

      if (this.op === "update") {
        if (opts?.blockPenaltyUpdate && this.table === "penalty_records") {
          return { data: [], error: null };
        }
        const patch = (this.payload as SqlRow) ?? {};
        const updated: SqlRow[] = [];
        for (let i = 0; i < rows.length; i += 1) {
          if (this.filters.every((fn) => fn(rows[i]))) {
            rows[i] = { ...rows[i], ...structuredClone(patch) };
            updated.push(structuredClone(rows[i]));
          }
        }
        return { data: updated, error: null };
      }

      let out = rows.filter((r) => this.filters.every((fn) => fn(r)));
      if (this.orderCol) {
        const col = this.orderCol;
        const asc = this.orderAsc;
        out = [...out].sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          return asc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (this.limitCount != null) out = out.slice(0, this.limitCount);
      return { data: out.map((r) => structuredClone(r)), error: null };
    }

    then<TResult1 = SupabaseQueryResult<SqlRow[]>, TResult2 = never>(
      onfulfilled?: ((value: SupabaseQueryResult<SqlRow[]>) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ): PromiseLike<TResult1 | TResult2> {
      return Promise.resolve(this.run()).then(onfulfilled, onrejected);
    }

    single(): PromiseLike<SupabaseQueryResult<SqlRow>> {
      const res = this.run();
      if (res.error) return Promise.resolve({ data: null, error: res.error });
      return Promise.resolve({ data: res.data?.[0] ?? null, error: null });
    }

    maybeSingle(): PromiseLike<SupabaseQueryResult<SqlRow>> {
      const res = this.run();
      if (res.error) return Promise.resolve({ data: null, error: res.error });
      return Promise.resolve({ data: res.data?.[0] ?? null, error: null });
    }
  }

  return {
    from(table: string) {
      return new MockBuilder(table);
    },
  };
}

describe("Penalty management: save, status transitions, and filtered list", () => {
  beforeEach(() => {
    resetSandboxDatabase(MASTER_USER);
  });

  it("records penalties (days & custom), transitions across all 4 statuses, and writes audit logs", () => {
    const caddies = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    const target = caddies[0];
    expect(target).toBeTruthy();

    const created = recordPenaltyForUser(MASTER_USER, {
      employeeId: target.id,
      incidentDate: "2026-12-20",
      violationContent: "  Đi muộn ca sáng 15 phút  ",
      penaltyMode: "days",
      penaltyDays: 1.5,
      violationStatus: "pending",
      clientRequestId: "pen-req-001",
    });

    expect(created.violationContent).toBe("Đi muộn ca sáng 15 phút");
    expect(created.penaltyDays).toBe(1.5);
    expect(created.violationStatus).toBe("pending");

    // Idempotent duplicate request returns same record
    const dup = recordPenaltyForUser(MASTER_USER, {
      employeeId: target.id,
      incidentDate: "2026-12-20",
      violationContent: "Đi muộn ca sáng 15 phút",
      penaltyMode: "days",
      penaltyDays: 1.5,
      violationStatus: "pending",
      clientRequestId: "pen-req-001",
    });
    expect(dup.id).toBe(created.id);

    // Transition through all 4 statuses
    const s1 = updatePenaltyStatusForUser(
      MASTER_USER,
      created.id,
      "report_missing"
    );
    expect(s1.violationStatus).toBe("report_missing");

    const s2 = updatePenaltyStatusForUser(
      MASTER_USER,
      created.id,
      "report_submitted"
    );
    expect(s2.violationStatus).toBe("report_submitted");

    const s3 = updatePenaltyStatusForUser(MASTER_USER, created.id, "resolved");
    expect(s3.violationStatus).toBe("resolved");

    const audits = listAuditLogsForUser(MASTER_USER, {
      action: "UPDATE_PENALTY_STATUS",
    });
    expect(audits.length).toBeGreaterThanOrEqual(3);

    // Read-only role cannot update status
    expect(() =>
      updatePenaltyStatusForUser(TRAINER_USER, created.id, "pending")
    ).toThrow(/không có quyền/);

    // Voided penalty cannot change status
    voidOpsRecordForUser(MASTER_USER, {
      kind: "penalty",
      recordId: created.id,
      reason: "Nhập nhầm mã CD",
    });
    expect(() =>
      updatePenaltyStatusForUser(MASTER_USER, created.id, "pending")
    ).toThrow(/đã hủy/);
  });

  it("lists penalties across dates and filters accurately by Vietnamese name, CD code, status, and RBAC scope", () => {
    const caddies = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    const team1Caddies = caddies.filter((c) => c.teamId === caddies[0].teamId);
    const otherTeamCaddie = caddies.find((c) => c.teamId !== caddies[0].teamId);
    expect(team1Caddies.length).toBeGreaterThanOrEqual(2);
    expect(otherTeamCaddie).toBeTruthy();

    const c1 = team1Caddies[0];
    const c2 = team1Caddies[1];
    const c3 = otherTeamCaddie!;

    const p1 = recordPenaltyForUser(MASTER_USER, {
      employeeId: c1.id,
      incidentDate: "2026-10-05",
      violationContent: "Lỗi kiểm tra gậy trước tee-off",
      penaltyMode: "days",
      penaltyDays: 1,
      violationStatus: "pending",
    });
    const p2 = recordPenaltyForUser(MASTER_USER, {
      employeeId: c2.id,
      incidentDate: "2026-11-12",
      violationContent: "Không nộp tường trình đúng hạn",
      penaltyMode: "days",
      penaltyDays: 2,
      violationStatus: "report_missing",
    });
    const p3 = recordPenaltyForUser(MASTER_USER, {
      employeeId: c3.id,
      incidentDate: "2026-12-22",
      violationContent: "Đỗ xe điện sai khu vực",
      penaltyMode: "custom",
      penaltyDays: 0,
      customHandling: "Nhắc nhở trước tổ và ký cam kết",
      violationStatus: "resolved",
    });

    // All-time list without date range includes records across Oct, Nov, Dec
    const allList = listPenaltiesForUser(MASTER_USER);
    const ids = new Set(allList.items.map((x) => x.id));
    expect(ids.has(p1.id)).toBe(true);
    expect(ids.has(p2.id)).toBe(true);
    expect(ids.has(p3.id)).toBe(true);

    // Filter by status = report_missing
    const missingList = listPenaltiesForUser(MASTER_USER, {
      status: "report_missing",
    });
    expect(missingList.items.some((x) => x.id === p2.id)).toBe(true);
    expect(
      missingList.items.every((x) => x.violationStatus === "report_missing")
    ).toBe(true);
    // statusCounts reflects totals before status filter
    expect(missingList.statusCounts.all).toBeGreaterThanOrEqual(3);
    expect(missingList.statusCounts.report_missing).toBeGreaterThanOrEqual(1);
    expect(missingList.statusCounts.resolved).toBeGreaterThanOrEqual(1);

    // Filter by employee name (accented / partial)
    const nameToken = c1.fullName.split(" ").slice(-1)[0];
    const byName = listPenaltiesForUser(MASTER_USER, { search: nameToken });
    expect(byName.items.some((x) => x.id === p1.id)).toBe(true);

    // Filter by CD code + status combined
    const byCdAndStatus = listPenaltiesForUser(MASTER_USER, {
      search: c3.cdCode || "",
      status: "resolved",
    });
    expect(byCdAndStatus.items.some((x) => x.id === p3.id)).toBe(true);
    expect(byCdAndStatus.items.some((x) => x.id === p1.id)).toBe(false);

    // Supervisor RBAC scope sees only their scoped team
    const supUser: SessionUser = {
      id: "usr-sup-1",
      email: "sup1@edpcaddie.vn",
      fullName: "Tổ trưởng Test",
      roles: ["caddy_supervisor"],
      primaryRole: "caddy_supervisor",
      scopedTeamIds: c1.teamId ? [c1.teamId] : [],
      primaryTeamId: c1.teamId,
      employeeId: null,
      mode: "sandbox",
    };
    const supList = listPenaltiesForUser(supUser);
    expect(supList.items.some((x) => x.id === p1.id)).toBe(true);
    expect(supList.items.some((x) => x.id === p3.id)).toBe(false);

    // Voiding p1 and listing with includeVoided=true keeps statusCounts consistent and excludes voided from specific status filters
    voidOpsRecordForUser(MASTER_USER, {
      kind: "penalty",
      recordId: p1.id,
      reason: "Test consistency",
    });
    const withVoidedPending = listPenaltiesForUser(MASTER_USER, {
      includeVoided: true,
      status: "pending",
    });
    expect(withVoidedPending.items.some((x) => x.id === p1.id)).toBe(false);
    const sumCounts =
      withVoidedPending.statusCounts.pending +
      withVoidedPending.statusCounts.resolved +
      withVoidedPending.statusCounts.report_submitted +
      withVoidedPending.statusCounts.report_missing;
    expect(withVoidedPending.statusCounts.all).toBe(sumCounts);
  });

  it("SupabaseDataRepository persists penalties via targeted queries, handles 23505 idempotency, verifies status update row count, and lists penalties", async () => {
    const seed = generateSandboxDatabase();
    const tables = new Map<string, SqlRow[]>();
    tables.set(
      "teams",
      seed.teams.map((t) => ({
        id: t.id,
        department_id: t.departmentId,
        code: t.code,
        name: t.name,
        team_type: t.teamType,
      }))
    );
    tables.set("employees", seed.employees.map(employeeToRow));
    tables.set("penalty_records", seed.penaltyRecords.map(penaltyRecordToRow));
    tables.set(
      "penalty_supplements",
      seed.penaltyRecords.flatMap((p) =>
        p.supplements.map(penaltySupplementToRow)
      )
    );
    tables.set("audit_logs", []);
    tables.set("notifications", []);

    const targetEmp = seed.employees.find((e) => Boolean(e.cdCode))!;
    const repo = new SupabaseDataRepository(async () =>
      createMockSupabaseClient(tables)
    );

    const created = await repo.recordPenaltyForUser(MASTER_USER, {
      employeeId: targetEmp.id,
      incidentDate: "2026-12-25",
      violationContent: "Quên sửa dấu bóng trên green",
      penaltyMode: "days",
      penaltyDays: 1,
      violationStatus: "pending",
      clientRequestId: "sb-req-101",
    });
    expect(created.violationStatus).toBe("pending");
    expect(
      (tables.get("penalty_records") ?? []).some((r) => r.id === created.id)
    ).toBe(true);

    // Status update succeeds and persists
    const updated = await repo.updatePenaltyStatusForUser(
      MASTER_USER,
      created.id,
      "report_submitted"
    );
    expect(updated.violationStatus).toBe("report_submitted");
    expect(
      (tables.get("penalty_records") ?? []).find((r) => r.id === created.id)
        ?.violation_status
    ).toBe("report_submitted");

    // listPenaltiesForUser filters by status and search
    const listed = await repo.listPenaltiesForUser(MASTER_USER, {
      search: targetEmp.cdCode || targetEmp.fullName,
      status: "report_submitted",
    });
    expect(listed.items.some((p) => p.id === created.id)).toBe(true);
    expect(listed.statusCounts.report_submitted).toBeGreaterThanOrEqual(1);

    // Duplicate 23505 on insert gracefully returns existing record
    const dupRepo = new SupabaseDataRepository(async () =>
      createMockSupabaseClient(tables, { simulateDupOnInsert: true })
    );
    const recovered = await dupRepo.recordPenaltyForUser(MASTER_USER, {
      employeeId: targetEmp.id,
      incidentDate: "2026-12-25",
      violationContent: "Lỗi kiểm tra trùng mã chống lặp",
      penaltyMode: "days",
      penaltyDays: 1,
      violationStatus: "pending",
      clientRequestId: "sb-req-dup-23505",
    });
    expect(recovered.clientRequestId).toBe("sb-req-dup-23505");

    // Blocked RLS update (0 rows returned) throws clear error instead of silent success
    const blockedRepo = new SupabaseDataRepository(async () =>
      createMockSupabaseClient(tables, { blockPenaltyUpdate: true })
    );
    await expect(
      blockedRepo.updatePenaltyStatusForUser(
        MASTER_USER,
        created.id,
        "resolved"
      )
    ).rejects.toThrow(/Không thể cập nhật trạng thái biên bản phạt/);
  });
});
