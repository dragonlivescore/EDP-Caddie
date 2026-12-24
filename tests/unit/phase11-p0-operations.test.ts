import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import manifest from "@/app/manifest";
import { middleware } from "@/middleware";
import {
  checkLoginRateLimit,
  clearLoginFailureOnSuccess,
  LOGIN_IP_MAX_FAILURES,
  LOGIN_PAIR_MAX_FAILURES,
  recordLoginFailure,
  resetAllLoginRateLimits,
} from "@/lib/auth/login-rate-limit";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  employeeToRow,
  privateDetailsToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { feeEntryToRow } from "@/lib/fees/supabase-mappers";
import { SupabaseFeeRepository } from "@/lib/fees/supabase-repository";
import { getTodayIsoVietnam } from "@/lib/fees/period";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { FeeEntry, SessionUser } from "@/types/domain";

const POSTGREST_MAX_ROWS = 1000;

type TableStore = Map<string, SqlRow[]>;

interface QueryStats {
  selects: number;
  rangeCalls: number;
  inserts: number;
  updates: number;
}

class PaginatedFakeQueryBuilder implements SupabaseQueryBuilder<SqlRow> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: SqlRow | SqlRow[] | null = null;
  private conflictCols: string[] = ["id"];
  private filters: Array<(row: SqlRow) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private rangeBounds: { from: number; to: number } | null = null;

  constructor(
    private readonly store: TableStore,
    private readonly table: string,
    private readonly stats: Map<string, QueryStats>
  ) {}

  private bump(field: keyof QueryStats) {
    const cur = this.stats.get(this.table) ?? {
      selects: 0,
      rangeCalls: 0,
      inserts: 0,
      updates: 0,
    };
    cur[field] += 1;
    this.stats.set(this.table, cur);
  }

  private getRows(): SqlRow[] {
    if (!this.store.has(this.table)) {
      this.store.set(this.table, []);
    }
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

  order(
    column: string,
    options?: { ascending?: boolean }
  ): SupabaseQueryBuilder<SqlRow> {
    this.orders.push({ column, ascending: options?.ascending ?? true });
    return this;
  }

  limit(count: number): SupabaseQueryBuilder<SqlRow> {
    this.limitCount = count;
    return this;
  }

  range(from: number, to: number): SupabaseQueryBuilder<SqlRow> {
    this.bump("rangeCalls");
    this.rangeBounds = { from, to };
    return this;
  }

  private execute(): SupabaseQueryResult<SqlRow[]> {
    const rows = this.getRows();

    if (this.op === "insert") {
      this.bump("inserts");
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
      this.bump("updates");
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
      this.bump("updates");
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
      const kept: SqlRow[] = [];
      const deleted: SqlRow[] = [];
      for (const row of rows) {
        if (this.filters.every((fn) => fn(row))) deleted.push(row);
        else kept.push(row);
      }
      this.store.set(this.table, kept);
      return { data: deleted, error: null };
    }

    this.bump("selects");
    let result = rows.filter((row) => this.filters.every((fn) => fn(row)));
    if (this.orders.length > 0) {
      result = [...result].sort((a, b) => {
        for (const o of this.orders) {
          const av = a[o.column];
          const bv = b[o.column];
          let cmp = 0;
          if (typeof av === "number" && typeof bv === "number") {
            cmp = av - bv;
          } else {
            cmp = String(av ?? "").localeCompare(String(bv ?? ""));
          }
          if (cmp !== 0) return o.ascending ? cmp : -cmp;
        }
        return 0;
      });
    }

    if (this.rangeBounds) {
      const cappedTo = Math.min(
        this.rangeBounds.to,
        this.rangeBounds.from + POSTGREST_MAX_ROWS - 1
      );
      result = result.slice(this.rangeBounds.from, cappedTo + 1);
    } else if (this.limitCount !== null) {
      result = result.slice(0, Math.min(this.limitCount, POSTGREST_MAX_ROWS));
    } else {
      // Simulate default PostgREST 1,000-row cap
      result = result.slice(0, POSTGREST_MAX_ROWS);
    }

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
    const res = this.execute();
    const first = res.data?.[0] ?? null;
    return Promise.resolve({
      data: first,
      error: first ? null : { message: "No rows found" },
    });
  }

  maybeSingle(): PromiseLike<SupabaseQueryResult<SqlRow>> {
    const res = this.execute();
    return Promise.resolve({
      data: res.data?.[0] ?? null,
      error: null,
    });
  }
}

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  employeeId: "emp-gom-1",
  mode: "supabase",
};

function createPaginatedFeeTestClient(entries: FeeEntry[]) {
  const seed = generateSandboxDatabase();
  const tables: TableStore = new Map();
  const stats = new Map<string, QueryStats>();

  tables.set(
    "departments",
    seed.departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description ?? null,
    }))
  );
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
  tables.set(
    "positions",
    seed.positions.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      track: p.track,
      level_order: p.levelOrder,
      is_key_succession_role: p.isKeySuccessionRole,
      is_in_career_path: p.isInCareerPath,
      description: p.description ?? null,
    }))
  );
  tables.set("employees", seed.employees.map(employeeToRow));
  tables.set(
    "employee_private_details",
    seed.privateDetails.map(privateDetailsToRow)
  );
  tables.set("fee_periods", []);
  tables.set("fee_entries", entries.map(feeEntryToRow));
  tables.set("audit_logs", []);

  const client: SupabaseLikeClient = {
    from(table: string) {
      return new PaginatedFakeQueryBuilder(tables, table, stats);
    },
  };

  return { client, tables, stats, seed };
}

describe("Phase 11 — Đợt 1 P0 Operational Reliability Fixes", () => {
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    "NODE_ENV",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ] as const;

  beforeEach(() => {
    resetAllLoginRateLimits();
    const env = process.env as Record<string, string | undefined>;
    for (const k of envKeys) savedEnv[k] = env[k];
  });

  afterEach(() => {
    resetAllLoginRateLimits();
    const env = process.env as Record<string, string | undefined>;
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete env[k];
      else env[k] = savedEnv[k];
    }
  });

  it("P0.1: paginates fee_entries beyond PostgREST 1,000-row cap and filters strictly by period dates", async () => {
    const seed = generateSandboxDatabase();
    const activeCaddies = seed.employees.filter((e) => Boolean(e.cdCode));
    const entries: FeeEntry[] = [];

    // 1,350 entries inside 2026-12 period (2026-11-26 .. 2026-12-25)
    let expectedTotalFee = 0;
    for (let i = 0; i < 1350; i += 1) {
      const emp = activeCaddies[i % activeCaddies.length];
      const day = (i % 25) + 1;
      const holes = i % 3 === 0 ? 27 : 18;
      const feeValue = holes === 27 ? 1.5 : 1;
      expectedTotalFee = Math.round((expectedTotalFee + feeValue) * 100) / 100;
      entries.push({
        id: `fee-dec-${String(i).padStart(4, "0")}`,
        employeeId: emp.id,
        cdCodeSnapshot: emp.cdCode,
        feeDate: `2026-12-${String(day).padStart(2, "0")}`,
        feeCategory: i % 5 === 0 ? "booking" : "daily",
        holes,
        feeValue,
        note: null,
        recordedBy: GOM_USER.id,
        recordedByName: GOM_USER.fullName,
        recordedByRole: "gom",
        isVoided: false,
        voidReason: null,
        voidedBy: null,
        voidedAt: null,
        clientRequestId: null,
        createdAt: `2026-12-10T10:${String(i % 60).padStart(2, "0")}:00.000Z`,
        updatedAt: `2026-12-10T10:${String(i % 60).padStart(2, "0")}:00.000Z`,
      });
    }

    // 200 entries outside 2026-12 (in 2026-11 period)
    for (let i = 0; i < 200; i += 1) {
      const emp = activeCaddies[i % activeCaddies.length];
      entries.push({
        id: `fee-nov-${String(i).padStart(4, "0")}`,
        employeeId: emp.id,
        cdCodeSnapshot: emp.cdCode,
        feeDate: `2026-11-${String((i % 20) + 1).padStart(2, "0")}`,
        feeCategory: "daily",
        holes: 18,
        feeValue: 1,
        note: null,
        recordedBy: GOM_USER.id,
        recordedByName: GOM_USER.fullName,
        recordedByRole: "gom",
        isVoided: false,
        voidReason: null,
        voidedBy: null,
        voidedAt: null,
        clientRequestId: null,
        createdAt: "2026-11-15T10:00:00.000Z",
        updatedAt: "2026-11-15T10:00:00.000Z",
      });
    }

    const { client, stats } = createPaginatedFeeTestClient(entries);
    const repo = new SupabaseFeeRepository(async () => client);

    const overview = await repo.getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
    });

    expect(overview.totals.entryCount).toBe(1350);
    expect(overview.totals.totalFee).toBe(expectedTotalFee);
    expect(overview.entries).toHaveLength(1350);
    expect(stats.get("fee_entries")?.rangeCalls).toBe(2);
  });

  it("P0.1: signFeeForUser and voidFeeEntryForUser perform targeted queries without scanning all fee_entries", async () => {
    const seed = generateSandboxDatabase();
    const targetEmp = seed.employees.find((e) => e.cdCode === "01")!;
    const todayIso = getTodayIsoVietnam();
    const fillerEntries: FeeEntry[] = Array.from({ length: 1100 }, (_, i) => ({
      id: `filler-${i}`,
      employeeId: targetEmp.id,
      cdCodeSnapshot: targetEmp.cdCode,
      feeDate: "2026-12-01",
      feeCategory: "daily",
      holes: 18,
      feeValue: 1,
      note: null,
      recordedBy: GOM_USER.id,
      recordedByName: GOM_USER.fullName,
      recordedByRole: "gom",
      isVoided: false,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      clientRequestId: null,
      createdAt: "2026-12-01T08:00:00.000Z",
      updatedAt: "2026-12-01T08:00:00.000Z",
    }));

    const { client, stats, tables } = createPaginatedFeeTestClient(fillerEntries);
    const repo = new SupabaseFeeRepository(async () => client);

    const created = await repo.signFeeForUser(GOM_USER, {
      cdCode: "01",
      feeDate: todayIso,
      feeCategory: "booking",
      holes: 18,
      note: "Targeted insert test",
      clientRequestId: "req-targeted-001",
    });

    expect(created.feeValue).toBe(1);
    expect(created.teamCode).toBeTruthy();
    expect(created.employeeCdCode).toBe("01");
    expect(stats.get("fee_entries")?.rangeCalls ?? 0).toBe(0);
    expect(stats.get("fee_entries")?.inserts).toBe(1);
    expect(stats.get("audit_logs")?.inserts).toBe(1);
    expect(tables.get("fee_entries")).toHaveLength(1101);

    // Idempotent retry returns the same entry without inserting duplicate
    const retry = await repo.signFeeForUser(GOM_USER, {
      cdCode: "01",
      feeDate: todayIso,
      feeCategory: "booking",
      holes: 18,
      clientRequestId: "req-targeted-001",
    });
    expect(retry.id).toBe(created.id);
    expect(tables.get("fee_entries")).toHaveLength(1101);

    // Targeted void
    const voided = await repo.voidFeeEntryForUser(GOM_USER, {
      entryId: created.id,
      reason: "Ký nhầm số hố",
    });
    expect(voided.isVoided).toBe(true);
    expect(stats.get("fee_entries")?.rangeCalls ?? 0).toBe(0);
    expect(stats.get("fee_entries")?.updates).toBe(1);
    expect(stats.get("audit_logs")?.inserts).toBe(2);

    // Period lock/unlock only touches fee_periods + audit_logs
    const locked = await repo.setFeePeriodStatusForUser(GOM_USER, {
      periodCode: "2026-12",
      status: "locked",
    });
    expect(locked.status).toBe("locked");
    await expect(
      repo.signFeeForUser(GOM_USER, {
        employeeId: targetEmp.id,
        feeDate: "2026-12-10",
        feeCategory: "daily",
        holes: 18,
      })
    ).rejects.toThrow(/khóa chốt/);
  });

  it("P0.2: allows 20+ caddies on shared clubhouse Wi-Fi to mistype once without locking out cd21, while keeping per-account limit", () => {
    expect(LOGIN_IP_MAX_FAILURES).toBe(100);
    const sharedIp = "113.160.10.20";
    const now = 1_700_000_000_000;

    for (let i = 1; i <= 20; i += 1) {
      const id = `cd${String(i).padStart(2, "0")}`;
      recordLoginFailure({ clientIp: sharedIp, identifier: id, now });
    }

    expect(
      checkLoginRateLimit({ clientIp: sharedIp, identifier: "cd21", now })
        .allowed
    ).toBe(true);

    // One successful login of an account WITHOUT prior failure must NOT drain the IP counter
    clearLoginFailureOnSuccess({ clientIp: sharedIp, identifier: "cd21", now });
    // One successful login of an account WITH a prior failure decrements the IP bucket by 1
    clearLoginFailureOnSuccess({ clientIp: sharedIp, identifier: "cd01", now });

    // Per-account limit stays strict at 5 failures
    for (let i = 0; i < LOGIN_PAIR_MAX_FAILURES; i += 1) {
      recordLoginFailure({ clientIp: sharedIp, identifier: "cd99", now });
    }
    expect(
      checkLoginRateLimit({ clientIp: sharedIp, identifier: "cd99", now })
        .allowed
    ).toBe(false);
    expect(
      checkLoginRateLimit({ clientIp: sharedIp, identifier: "cd100", now })
        .allowed
    ).toBe(true);

    // Exhausting IP cap still blocks even with clean-account logins interleaved
    const attackIp = "198.51.100.77";
    for (let i = 0; i < LOGIN_IP_MAX_FAILURES; i += 1) {
      recordLoginFailure({ clientIp: attackIp, identifier: `guess-${i}`, now });
      clearLoginFailureOnSuccess({
        clientIp: attackIp,
        identifier: "attacker-valid-account",
        now,
      });
    }
    expect(
      checkLoginRateLimit({ clientIp: attackIp, identifier: "victim", now })
        .allowed
    ).toBe(false);
  });

  it("P0.3: middleware passes /api/auth/* through and redirects unauthenticated protected routes preserving query string", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    delete env.NEXT_PUBLIC_SUPABASE_URL;
    delete env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const authReq = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
    });
    const authRes = await middleware(authReq);
    expect(authRes.status).toBe(200);
    expect(authRes.headers.get("location")).toBeNull();

    const adminReq = new NextRequest(
      "http://localhost:3000/admin/fees?period=2026-11"
    );
    const adminRes = await middleware(adminReq);
    expect(adminRes.status).toBe(307);
    expect(adminRes.headers.get("location")).toContain(
      "/login?next=%2Fadmin%2Ffees%3Fperiod%3D2026-11"
    );

    const apiFeesReq = new NextRequest("http://localhost:3000/api/fees");
    const apiFeesRes = await middleware(apiFeesReq);
    expect(apiFeesRes.status).toBe(200);
    expect(apiFeesRes.headers.get("location")).toBeNull();
  });

  it("P0.4: sets PWA manifest start_url to '/' so caddies never land on /admin", () => {
    const m = manifest();
    expect(m.start_url).toBe("/");
  });
});
