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
  addDaysIso,
  getRemainingSelfVoidMinutes,
  getTodayIsoVietnam,
  isWithinSelfVoidWindow,
} from "@/lib/fees/period";
import {
  setFeePeriodStatusForUser,
  signFeeForUser,
  updateFeeEntryForUser,
  voidFeeEntryForUser,
} from "@/lib/fees/repository";
import { SupabaseFeeRepository } from "@/lib/fees/supabase-repository";
import {
  canSelfEditOwnFeeRecord,
  canSelfVoidOwnFeeRecord,
} from "@/lib/rbac/permissions";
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

describe("Phase 12 — Đợt 2: CD tự sửa / hủy nhầm 15 phút & UX Caddie", () => {
  beforeEach(() => {
    resetSandboxDatabase(GOM_USER);
  });

  it("validates exact 15-minute self-void/self-edit window boundaries and remaining minutes", () => {
    expect(SELF_VOID_WINDOW_MINUTES).toBe(15);
    const createdMs = Date.parse("2026-12-24T08:00:00.000Z");
    const createdIso = "2026-12-24T08:00:00.000Z";

    expect(isWithinSelfVoidWindow(createdIso, createdMs)).toBe(true);
    expect(getRemainingSelfVoidMinutes(createdIso, createdMs)).toBe(15);

    expect(isWithinSelfVoidWindow(createdIso, createdMs + 5 * 60_000)).toBe(true);
    expect(getRemainingSelfVoidMinutes(createdIso, createdMs + 5 * 60_000)).toBe(10);

    // Exactly 15:00 -> allowed (1 min remaining display)
    expect(isWithinSelfVoidWindow(createdIso, createdMs + SELF_VOID_WINDOW_MS)).toBe(true);
    expect(getRemainingSelfVoidMinutes(createdIso, createdMs + SELF_VOID_WINDOW_MS)).toBe(1);

    // 15:01 -> expired
    expect(isWithinSelfVoidWindow(createdIso, createdMs + SELF_VOID_WINDOW_MS + 1000)).toBe(false);
    expect(getRemainingSelfVoidMinutes(createdIso, createdMs + SELF_VOID_WINDOW_MS + 1000)).toBe(0);

    // Invalid / missing timestamp -> rejected
    expect(isWithinSelfVoidWindow(null, createdMs)).toBe(false);
    expect(isWithinSelfVoidWindow("not-a-date", createdMs)).toBe(false);
  });

  it("enforces 3-layer RBAC for 15-minute self-void: own sign OK, expired blocked, proxy-sign blocked, locked blocked, secretary blocked", () => {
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
    expect(voidAudit?.reason).toContain("15 phút");

    // 2. Expired after 15 min 1 sec -> blocked with clear message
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
        reason: "Bấm nhầm sau 16 phút",
      })
    ).toThrow(/15 phút/);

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

  it("persists CD 15-minute self-void cleanly via SupabaseFeeRepository", async () => {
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

  it("supports editing fee entries within 15-min window for CD and anytime for managers, with strict RBAC & lock checks", () => {
    const all = listEmployeesForUser(GOM_USER);
    const cd1 = all.find((e) => Boolean(e.cdCode) && e.teamCode === "T1")!;
    const cd2 = all.find(
      (e) => Boolean(e.cdCode) && e.teamCode === "T1" && e.id !== cd1.id
    )!;
    const today = getTodayIsoVietnam();
    const yesterday = addDaysIso(today, -1);
    const tooOldDate = addDaysIso(today, -10);

    const caddie1: SessionUser = {
      id: "usr-cd-edit-1",
      email: "cdedit01@dgl.vn",
      fullName: cd1.fullName,
      roles: ["caddy_employee"],
      primaryRole: "caddy_employee",
      scopedTeamIds: cd1.teamId ? [cd1.teamId] : [],
      employeeId: cd1.id,
      cdCode: cd1.cdCode,
      mode: "sandbox",
    };

    const caddie2: SessionUser = {
      ...caddie1,
      id: "usr-cd-edit-2",
      email: "cdedit02@dgl.vn",
      employeeId: cd2.id,
      cdCode: cd2.cdCode,
    };

    const secretaryUser: SessionUser = {
      id: "usr-sec-edit-1",
      email: "thuky@dgl.vn",
      fullName: "Thư ký Bộ phận",
      roles: ["department_secretary"],
      primaryRole: "department_secretary",
      scopedTeamIds: [],
      employeeId: cd1.id,
      cdCode: cd1.cdCode,
      mode: "sandbox",
    };

    // 1. CD self-signs and edits all fields within 15 minutes
    const signed = signFeeForUser(caddie1, {
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
      guestName: "Mr. Old",
      bdcLast4: "1111",
      cartNumber: "01",
      note: "Ghi chú cũ",
    });
    expect(signed.canEdit).toBe(true);

    const edited = updateFeeEntryForUser(caddie1, {
      entryId: signed.id,
      feeDate: yesterday,
      feeCategory: "booking_night",
      holes: 36,
      guestName: "Mr. New",
      bdcLast4: "2468",
      cartNumber: "B12",
      note: "Đã sửa lại đúng thông tin",
    });
    expect(edited.feeDate).toBe(yesterday);
    expect(edited.feeCategory).toBe("booking_night");
    expect(edited.holes).toBe(36);
    expect(edited.feeValue).toBe(2);
    expect(edited.guestName).toBe("Mr. New");
    expect(edited.bdcLast4).toBe("2468");
    expect(edited.cartNumber).toBe("B12");
    expect(edited.note).toBe("Đã sửa lại đúng thông tin");
    expect(edited.createdAt).toBe(signed.createdAt);

    const audits = listAuditLogsForUser(GOM_USER, { limit: 20 });
    const editAudit = audits.find(
      (a) => a.action === "FEE_ENTRY_UPDATED" && a.entityId === signed.id
    );
    expect(editAudit).toBeTruthy();
    expect(editAudit?.reason).toContain("15 phút");

    // 2. CD cannot move feeDate outside 7-day lookback window or to a future date
    expect(() =>
      updateFeeEntryForUser(caddie1, {
        entryId: signed.id,
        feeDate: tooOldDate,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/7 ngày/);

    expect(() =>
      updateFeeEntryForUser(caddie1, {
        entryId: signed.id,
        feeDate: addDaysIso(today, 1),
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/tương lai/);

    // 3. Another CD or caddy_assistant cannot edit cd1's entry
    expect(() =>
      updateFeeEntryForUser(caddie2, {
        entryId: signed.id,
        feeDate: today,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/FORBIDDEN/);

    const assistantUser: SessionUser = {
      id: "usr-asst-edit-1",
      email: "asst@dgl.vn",
      fullName: "Hỗ trợ 1",
      roles: ["caddy_assistant"],
      primaryRole: "caddy_assistant",
      scopedTeamIds: [],
      employeeId: cd2.id,
      cdCode: cd2.cdCode,
      mode: "sandbox",
    };
    expect(() =>
      updateFeeEntryForUser(assistantUser, {
        entryId: signed.id,
        feeDate: today,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/FORBIDDEN/);

    // 3b. CD cannot edit a proxy-signed entry by Master even within 15 minutes
    const proxyEntry = signFeeForUser(MASTER_USER, {
      employeeId: cd1.id,
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    expect(() =>
      updateFeeEntryForUser(caddie1, {
        entryId: proxyEntry.id,
        feeDate: today,
        feeCategory: "booking",
        holes: 18,
      })
    ).toThrow(/FORBIDDEN/);

    // 3c. Supervisor can edit in-scope team entry (even past 15m & >7d), but blocked on out-of-scope team
    const cdOtherTeam = all.find((e) => Boolean(e.cdCode) && e.teamCode === "T2")!;
    const supervisorT1: SessionUser = {
      id: "usr-sup-t1",
      email: "tl1@dgl.vn",
      fullName: "Tổ trưởng T1",
      roles: ["caddy_supervisor"],
      primaryRole: "caddy_supervisor",
      scopedTeamIds: cd1.teamId ? [cd1.teamId] : [],
      employeeId: null,
      cdCode: null,
      mode: "sandbox",
    };
    const otherTeamEntry = signFeeForUser(MASTER_USER, {
      employeeId: cdOtherTeam.id,
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    expect(() =>
      updateFeeEntryForUser(supervisorT1, {
        entryId: otherTeamEntry.id,
        feeDate: today,
        feeCategory: "booking",
        holes: 18,
      })
    ).toThrow(/FORBIDDEN/);

    const supEdited = updateFeeEntryForUser(supervisorT1, {
      entryId: proxyEntry.id,
      feeDate: tooOldDate,
      feeCategory: "night",
      holes: 27,
    });
    expect(supEdited.feeDate).toBe(tooOldDate);
    expect(supEdited.feeCategory).toBe("night");
    expect(supEdited.holes).toBe(27);

    // 4. Pure secretary cannot self-edit
    expect(
      canSelfEditOwnFeeRecord(secretaryUser, {
        employeeId: cd1.id,
        recordedBy: secretaryUser.id,
        createdAt: new Date().toISOString(),
      })
    ).toBe(false);

    // 5. After 15 min 1 sec -> CD blocked, but MASTER_USER can still edit
    const db = loadSandboxDb();
    const row = db.feeEntries.find((e) => e.id === signed.id)!;
    row.createdAt = new Date(Date.now() - SELF_VOID_WINDOW_MS - 1000).toISOString();
    saveSandboxDb(db);

    expect(() =>
      updateFeeEntryForUser(caddie1, {
        entryId: signed.id,
        feeDate: today,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/15 phút/);

    const masterEdited = updateFeeEntryForUser(MASTER_USER, {
      entryId: signed.id,
      feeDate: today,
      feeCategory: "booking",
      holes: 27,
      guestName: "VIP Guest",
      bdcLast4: "9876",
      cartNumber: "09",
      note: "Master sửa giúp",
    });
    expect(masterEdited.holes).toBe(27);
    expect(masterEdited.feeValue).toBe(1.5);
    expect(masterEdited.feeCategory).toBe("booking");

    // 6. Voided entry cannot be edited even by MASTER_USER
    voidFeeEntryForUser(MASTER_USER, {
      entryId: signed.id,
      reason: "Hủy thử kiểm tra",
    });
    expect(() =>
      updateFeeEntryForUser(MASTER_USER, {
        entryId: signed.id,
        feeDate: today,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/đã bị hủy/);

    // 7. Locked period blocks edit (both editing inside locked period and moving into a locked period)
    const freshEntry = signFeeForUser(caddie1, {
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    const prevLockedDate = "2025-11-10";
    setFeePeriodStatusForUser(MASTER_USER, {
      periodCode: "2025-11",
      status: "locked",
    });
    expect(() =>
      updateFeeEntryForUser(MASTER_USER, {
        entryId: freshEntry.id,
        feeDate: prevLockedDate,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/khóa chốt/);

    const day = Number(today.slice(8, 10));
    const effectivePeriodCode =
      day >= 26
        ? (() => {
            const dt = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1));
            return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
          })()
        : today.slice(0, 7);
    setFeePeriodStatusForUser(MASTER_USER, {
      periodCode: effectivePeriodCode,
      status: "locked",
    });
    expect(() =>
      updateFeeEntryForUser(caddie1, {
        entryId: freshEntry.id,
        feeDate: today,
        feeCategory: "booking",
        holes: 18,
      })
    ).toThrow(/khóa chốt/);
  });

  it("persists fee edit cleanly via SupabaseFeeRepository and includes migration 0034", async () => {
    const seed = generateSandboxDatabase();
    const cd1 = seed.employees.find((e) => e.cdCode === "01")!;
    const today = getTodayIsoVietnam();
    const yesterday = addDaysIso(today, -1);
    const caddieUser: SessionUser = {
      id: "usr-cd-01-edit-supa",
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
      feeCategory: "daily",
      holes: 18,
    });
    expect(signed.canEdit).toBe(true);

    const updated = await repo.updateFeeEntryForUser(caddieUser, {
      entryId: signed.id,
      feeDate: yesterday,
      feeCategory: "booking_night",
      holes: 27,
      guestName: "Anh Hùng",
      bdcLast4: "4321",
      cartNumber: "08",
      note: "Sửa lại ngày & booking",
    });

    expect(updated.feeDate).toBe(yesterday);
    expect(updated.feeCategory).toBe("booking_night");
    expect(updated.holes).toBe(27);
    expect(updated.feeValue).toBe(1.5);
    const persisted = (tables.get("fee_entries") ?? [])[0];
    expect(persisted?.fee_date).toBe(yesterday);
    expect(persisted?.fee_category).toBe("booking_night");
    expect(persisted?.holes).toBe(27);
    expect(persisted?.fee_value).toBe(1.5);
    expect(persisted?.guest_name).toBe("Anh Hùng");
    expect(persisted?.bdc_last4).toBe("4321");
    expect(persisted?.cart_number).toBe("08");
    expect(
      (tables.get("audit_logs") ?? []).some((a) => a.action === "FEE_ENTRY_UPDATED")
    ).toBe(true);

    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/0034_fee_edit_and_15min_window.sql"
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("fee_entries_void_authorized");
    expect(sql).toContain("interval '15 minutes'");
    expect(sql).toContain("NEW.fee_value := ROUND(NEW.holes::numeric / 18.0, 2)");
    expect(sql).toContain("NEW.id IS DISTINCT FROM OLD.id");
    expect(sql).toContain("NEW.created_at IS DISTINCT FROM OLD.created_at");
  });
});
