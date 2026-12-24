import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  listAuditLogsForUser,
  listEmployeesForUser,
  loadSandboxDb,
  resetSandboxDatabase,
  saveSandboxDb,
} from "@/lib/data/repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  employeeToRow,
  privateDetailsToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import {
  SELF_VOID_WINDOW_MINUTES,
  SELF_VOID_WINDOW_MS,
  getRemainingSelfVoidMinutes,
  getTodayIsoVietnam,
  isWithinSelfVoidWindow,
} from "@/lib/fees/period";
import {
  setFeePeriodStatusForUser,
  signFeeForUser,
  voidFeeEntryForUser,
} from "@/lib/fees/repository";
import { SupabaseFeeRepository } from "@/lib/fees/supabase-repository";
import { canSelfVoidOwnFeeRecord } from "@/lib/rbac/permissions";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { SessionUser } from "@/types/domain";

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  employeeId: "emp-gom-1",
  mode: "sandbox",
};

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Nguyễn Hoài Nam (Caddie Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
  scopedTeamIds: [],
  employeeId: "emp-master-1",
  mode: "sandbox",
};

type TableStore = Map<string, SqlRow[]>;

class SimpleFakeQueryBuilder implements SupabaseQueryBuilder<SqlRow> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: SqlRow | SqlRow[] | null = null;
  private conflictCols: string[] = ["id"];
  private filters: Array<(row: SqlRow) => boolean> = [];

  constructor(
    private readonly store: TableStore,
    private readonly table: string
  ) {}

  private getRows(): SqlRow[] {
    if (!this.store.has(this.table)) this.store.set(this.table, []);
    return this.store.get(this.table) as SqlRow[];
  }

  select(_columns?: string): SupabaseQueryBuilder<SqlRow> {
    void _columns;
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
  upsert(
    values: SqlRow | SqlRow[],
    options?: { onConflict?: string }
  ): SupabaseQueryBuilder<SqlRow> {
    this.op = "upsert";
    this.payload = values;
    if (options?.onConflict) {
      this.conflictCols = options.onConflict.split(",").map((s) => s.trim());
    }
    return this;
  }
  delete(): SupabaseQueryBuilder<SqlRow> {
    this.op = "delete";
    return this;
  }
  eq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  neq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => row[column] !== value);
    return this;
  }
  in(column: string, values: unknown[]): SupabaseQueryBuilder<SqlRow> {
    const set = new Set(values);
    this.filters.push((row) => set.has(row[column]));
    return this;
  }
  is(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => (row[column] ?? null) === value);
    return this;
  }
  gte(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => String(row[column] ?? "") >= String(value));
    return this;
  }
  lte(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => String(row[column] ?? "") <= String(value));
    return this;
  }
  order(_col: string, _opts?: { ascending?: boolean }): SupabaseQueryBuilder<SqlRow> {
    void _col;
    void _opts;
    return this;
  }
  limit(_count: number): SupabaseQueryBuilder<SqlRow> {
    void _count;
    return this;
  }

  private execute(): SupabaseQueryResult<SqlRow[]> {
    const rows = this.getRows();
    if (this.op === "insert") {
      const list = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const cloned = list.map((r) => structuredClone(r));
      rows.push(...cloned);
      return { data: cloned, error: null };
    }
    if (this.op === "upsert") {
      const list = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const out: SqlRow[] = [];
      for (const item of list) {
        const cloned = structuredClone(item);
        const idx = rows.findIndex((existing) =>
          this.conflictCols.every((col) => existing[col] === cloned[col])
        );
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...cloned };
          out.push(structuredClone(rows[idx]));
        } else {
          rows.push(cloned);
          out.push(cloned);
        }
      }
      return { data: out, error: null };
    }
    if (this.op === "update") {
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
    if (this.op === "delete") {
      this.store.set(
        this.table,
        rows.filter((row) => !this.filters.every((fn) => fn(row)))
      );
      return { data: [], error: null };
    }
    const result = rows.filter((row) => this.filters.every((fn) => fn(row)));
    return { data: result.map((r) => structuredClone(r)), error: null };
  }

  then<TResult1 = SupabaseQueryResult<SqlRow[]>, TResult2 = never>(
    onfulfilled?:
      | ((value: SupabaseQueryResult<SqlRow[]>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
  single(): PromiseLike<SupabaseQueryResult<SqlRow>> {
    const first = this.execute().data?.[0] ?? null;
    return Promise.resolve({
      data: first,
      error: first ? null : { message: "No rows found" },
    });
  }
  maybeSingle(): PromiseLike<SupabaseQueryResult<SqlRow>> {
    return Promise.resolve({ data: this.execute().data?.[0] ?? null, error: null });
  }
}

describe("Phase 12 — Đợt 2: CD tự hủy nhầm 10 phút & UX Caddie", () => {
  beforeEach(() => {
    resetSandboxDatabase(GOM_USER);
  });

  it("validates exact 10-minute self-void window boundaries and remaining minutes", () => {
    expect(SELF_VOID_WINDOW_MINUTES).toBe(10);
    const createdMs = Date.parse("2026-12-24T08:00:00.000Z");
    const createdIso = "2026-12-24T08:00:00.000Z";

    expect(isWithinSelfVoidWindow(createdIso, createdMs)).toBe(true);
    expect(getRemainingSelfVoidMinutes(createdIso, createdMs)).toBe(10);

    expect(isWithinSelfVoidWindow(createdIso, createdMs + 5 * 60_000)).toBe(true);
    expect(getRemainingSelfVoidMinutes(createdIso, createdMs + 5 * 60_000)).toBe(5);

    // Exactly 10:00 -> allowed (1 min remaining display)
    expect(isWithinSelfVoidWindow(createdIso, createdMs + SELF_VOID_WINDOW_MS)).toBe(true);
    expect(getRemainingSelfVoidMinutes(createdIso, createdMs + SELF_VOID_WINDOW_MS)).toBe(1);

    // 10:01 -> expired
    expect(isWithinSelfVoidWindow(createdIso, createdMs + SELF_VOID_WINDOW_MS + 1000)).toBe(false);
    expect(getRemainingSelfVoidMinutes(createdIso, createdMs + SELF_VOID_WINDOW_MS + 1000)).toBe(0);

    // Invalid / missing timestamp -> rejected
    expect(isWithinSelfVoidWindow(null, createdMs)).toBe(false);
    expect(isWithinSelfVoidWindow("not-a-date", createdMs)).toBe(false);
  });

  it("enforces 3-layer RBAC for 10-minute self-void: own sign OK, expired blocked, proxy-sign blocked, locked blocked, secretary blocked", () => {
    const all = listEmployeesForUser(GOM_USER);
    const cd1 = all.find((e) => Boolean(e.cdCode) && e.teamCode === "T1")!;
    const cd2 = all.find(
      (e) => Boolean(e.cdCode) && e.teamCode === "T1" && e.id !== cd1.id
    )!;
    const today = getTodayIsoVietnam();

    const caddie1: SessionUser = {
      id: "usr-cd-1",
      email: "cd01@dgl.vn",
      fullName: cd1.fullName,
      roles: ["caddy_employee"],
      primaryRole: "caddy_employee",
      scopedTeamIds: cd1.teamId ? [cd1.teamId] : [],
      employeeId: cd1.id,
      cdCode: cd1.cdCode,
      mode: "sandbox",
    };

    const secretaryUser: SessionUser = {
      id: "usr-sec-1",
      email: "thuky@dgl.vn",
      fullName: "Thư ký Bộ phận",
      roles: ["department_secretary"],
      primaryRole: "department_secretary",
      scopedTeamIds: [],
      employeeId: cd1.id,
      cdCode: cd1.cdCode,
      mode: "sandbox",
    };

    // 1. Self-sign and self-void within 10 minutes -> succeeds with audit log
    const ownEntry = signFeeForUser(caddie1, {
      feeDate: today,
      feeCategory: "daily",
      holes: 36,
    });
    expect(ownEntry.canVoid).toBe(true);

    const voided = voidFeeEntryForUser(caddie1, {
      entryId: ownEntry.id,
      reason: "Chọn nhầm số hố",
    });
    expect(voided.isVoided).toBe(true);

    const audits = listAuditLogsForUser(GOM_USER, { limit: 20 });
    const voidAudit = audits.find(
      (a) => a.action === "FEE_ENTRY_VOIDED" && a.entityId === ownEntry.id
    );
    expect(voidAudit).toBeTruthy();
    expect(voidAudit?.reason).toContain("10 phút");

    // 2. Expired after 10 min 1 sec -> blocked with clear message
    const expiredEntry = signFeeForUser(caddie1, {
      feeDate: today,
      feeCategory: "booking",
      holes: 18,
    });
    const db = loadSandboxDb();
    const row = db.feeEntries.find((e) => e.id === expiredEntry.id)!;
    row.createdAt = new Date(Date.now() - SELF_VOID_WINDOW_MS - 1000).toISOString();
    saveSandboxDb(db);

    expect(() =>
      voidFeeEntryForUser(caddie1, {
        entryId: expiredEntry.id,
        reason: "Bấm nhầm sau 11 phút",
      })
    ).toThrow(/10 phút/);

    // 3. Entry signed by Caddie Master for CD -> CD CANNOT self-void even immediately
    const proxyEntry = signFeeForUser(MASTER_USER, {
      employeeId: cd1.id,
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    expect(() =>
      voidFeeEntryForUser(caddie1, {
        entryId: proxyEntry.id,
        reason: "Thử hủy lượt Master ký",
      })
    ).toThrow(/FORBIDDEN/);

    // 4. Another CD CANNOT void cd1's entry
    const caddie2: SessionUser = {
      ...caddie1,
      id: "usr-cd-2",
      email: "cd02@dgl.vn",
      employeeId: cd2.id,
      cdCode: cd2.cdCode,
    };
    const cd1Fresh = signFeeForUser(caddie1, {
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    expect(() =>
      voidFeeEntryForUser(caddie2, {
        entryId: cd1Fresh.id,
        reason: "Hủy hộ bạn",
      })
    ).toThrow(/FORBIDDEN/);

    // 5. Department secretary pure role CANNOT self-void even if recordedBy matches
    expect(
      canSelfVoidOwnFeeRecord(secretaryUser, {
        employeeId: cd1.id,
        recordedBy: secretaryUser.id,
        createdAt: new Date().toISOString(),
      })
    ).toBe(false);

    // 6. Locked period blocks even self-void within 10 minutes
    const periodCode = today.slice(0, 7);
    const day = Number(today.slice(8, 10));
    const effectivePeriodCode =
      day >= 26
        ? (() => {
            const dt = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1));
            return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
          })()
        : periodCode;

    setFeePeriodStatusForUser(MASTER_USER, {
      periodCode: effectivePeriodCode,
      status: "locked",
    });
    expect(() =>
      voidFeeEntryForUser(caddie1, {
        entryId: cd1Fresh.id,
        reason: "Hủy trong kỳ đã khóa",
      })
    ).toThrow(/khóa chốt/);
  });

  it("persists CD 10-minute self-void cleanly via SupabaseFeeRepository", async () => {
    const seed = generateSandboxDatabase();
    const cd1 = seed.employees.find((e) => e.cdCode === "01")!;
    const today = getTodayIsoVietnam();
    const caddieUser: SessionUser = {
      id: "usr-cd-01-supa",
      email: "cd01@dgl.vn",
      fullName: cd1.fullName,
      roles: ["caddy_employee"],
      primaryRole: "caddy_employee",
      scopedTeamIds: cd1.teamId ? [cd1.teamId] : [],
      employeeId: cd1.id,
      cdCode: cd1.cdCode,
      mode: "supabase",
    };

    const tables: TableStore = new Map();
    tables.set(
      "teams",
      seed.teams.map((t) => ({
        id: t.id,
        department_id: t.departmentId,
        code: t.code,
        name: t.name,
        team_type: t.teamType,
        lead_employee_id: t.leadEmployeeId,
      }))
    );
    tables.set("employees", seed.employees.map(employeeToRow));
    tables.set("employee_private_details", seed.privateDetails.map(privateDetailsToRow));
    tables.set("fee_periods", []);
    tables.set("fee_entries", []);
    tables.set("audit_logs", []);

    const client: SupabaseLikeClient = {
      from(table: string) {
        return new SimpleFakeQueryBuilder(tables, table);
      },
    };
    const repo = new SupabaseFeeRepository(async () => client);

    const signed = await repo.signFeeForUser(caddieUser, {
      feeDate: today,
      feeCategory: "night",
      holes: 18,
    });
    expect(signed.canVoid).toBe(true);

    const voided = await repo.voidFeeEntryForUser(caddieUser, {
      entryId: signed.id,
      reason: "Bấm trùng lượt",
    });
    expect(voided.isVoided).toBe(true);
    expect((tables.get("fee_entries") ?? [])[0]?.is_voided).toBe(true);
    expect(
      (tables.get("audit_logs") ?? []).some((a) => a.action === "FEE_ENTRY_VOIDED")
    ).toBe(true);
  });

  it("includes hardened Supabase RLS migration 0022 for 10-min self-void with immutability trigger", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/0022_fee_self_void_10min.sql"
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("fee_entries_void_authorized");
    expect(sql).toContain("interval '10 minutes'");
    expect(sql).toContain("recorded_by = auth.uid()");
    expect(sql).toContain("fn_fee_entries_protect_immutable_on_void");
    expect(sql).toContain("OLD.is_voided = true");
  });
});
