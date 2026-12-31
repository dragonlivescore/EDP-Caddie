import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listEmployeesForUser,
  resetSandboxDatabase,
} from "@/lib/data/repository";
import { getTodayIsoVietnam, addDaysIso } from "@/lib/fees/period";
import { signFeeForUser, voidFeeEntryForUser } from "@/lib/fees/repository";
import { SupabaseFeeRepository } from "@/lib/fees/supabase-repository";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { SqlRow } from "@/lib/data/supabase-mappers";
import { getCdNameSearchRank } from "@/lib/utils";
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

class MiniTableBuilder implements SupabaseQueryBuilder<SqlRow> {
  private filters: Array<(row: SqlRow) => boolean> = [];

  constructor(private readonly rows: SqlRow[]) {}

  select(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }
  insert(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }
  update(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }
  upsert(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }
  delete(): SupabaseQueryBuilder<SqlRow> {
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
  order(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }
  limit(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }
  single(): Promise<SupabaseQueryResult<SqlRow>> {
    const filtered = this.rows.filter((r) => this.filters.every((f) => f(r)));
    return Promise.resolve({ data: filtered[0] ?? null, error: null });
  }
  maybeSingle(): Promise<SupabaseQueryResult<SqlRow>> {
    const filtered = this.rows.filter((r) => this.filters.every((f) => f(r)));
    return Promise.resolve({ data: filtered[0] ?? null, error: null });
  }
  then<TResult1 = SupabaseQueryResult<SqlRow[]>, TResult2 = never>(
    onfulfilled?:
      | ((value: SupabaseQueryResult<SqlRow[]>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    const filtered = this.rows.filter((r) => this.filters.every((f) => f(r)));
    return Promise.resolve({ data: filtered, error: null }).then(
      onfulfilled,
      onrejected
    );
  }
}

describe("CD-first search priority (no employeeCode) & Supabase assistant team filter", () => {
  beforeEach(() => {
    resetSandboxDatabase(GOM_USER);
  });

  it("prioritizes exact CD -> prefix CD -> substring CD -> name match and never matches employeeCode", () => {
    const exactCd = getCdNameSearchRank({ cdCode: "05", fullName: "Nguyễn Văn A" }, "5");
    const prefixCd = getCdNameSearchRank({ cdCode: "52", fullName: "Nguyễn Văn B" }, "5");
    const subCd = getCdNameSearchRank({ cdCode: "15", fullName: "Nguyễn Văn C" }, "5");
    const nameMatch = getCdNameSearchRank({ cdCode: "99", fullName: "Lương Thu Thảo" }, "thao");

    expect(exactCd).toBe(1);
    expect(prefixCd).toBe(2);
    expect(subCd).toBe(3);
    expect(nameMatch).toBe(4);
    expect(exactCd!).toBeLessThan(prefixCd!);
    expect(prefixCd!).toBeLessThan(subCd!);
    expect(subCd!).toBeLessThan(nameMatch!);

    // Searching by employeeCode (e.g. CD0001 / GF000126) MUST NOT match
    const all = listEmployeesForUser(GOM_USER);
    const sample = all.find(
      (e) =>
        Boolean(e.cdCode) &&
        e.employeeCode &&
        !e.employeeCode.includes(e.cdCode!)
    );
    if (sample) {
      const resByEmpCode = listEmployeesForUser(GOM_USER, {
        search: sample.employeeCode,
      });
      expect(resByEmpCode.some((e) => e.id === sample.id)).toBe(false);
    }

    // Searching by synthetic GF code matches nothing
    expect(listEmployeesForUser(GOM_USER, { search: "GF000999" })).toHaveLength(0);
  });

  it("loads user_roles in SupabaseFeeRepository so filtering by ASSISTANT_TEAM includes T3 caddies with caddy_assistant role", async () => {
    const tables: Record<string, SqlRow[]> = {
      departments: [{ id: "dept-1", code: "CADDIE_OPS", name: "Caddie Ops" }],
      teams: [
        {
          id: "team-t3",
          department_id: "dept-1",
          code: "T3",
          name: "Tổ 3",
          team_type: "caddie_squad",
          lead_employee_id: null,
        },
        {
          id: "team-asst",
          department_id: "dept-1",
          code: "ASSISTANT_TEAM",
          name: "Đội Caddie Assistant",
          team_type: "assistant_squad",
          lead_employee_id: null,
        },
      ],
      positions: [
        {
          id: "pos-c",
          code: "CADDIE_C",
          name: "CD Hạng C",
          track: "specialist",
          level_order: 1,
          is_key_succession_role: false,
          is_in_career_path: true,
        },
      ],
      employees: [
        {
          id: "emp-59",
          user_id: "usr-59",
          employee_code: "GF000059",
          cd_code: "59",
          full_name: "Lương Thu Thảo",
          full_name_normalized: "luong thu thao",
          team_id: "team-t3",
          position_id: "pos-c",
          contract_type: "full_time",
          caddie_grade: "C",
          employment_status: "active",
          hire_date: "2024-01-01",
          languages: [],
          personality_tags: [],
          certificates_summary: [],
        },
        {
          id: "emp-60",
          user_id: "usr-60",
          employee_code: "GF000060",
          cd_code: "60",
          full_name: "Nguyễn Thị Lan",
          full_name_normalized: "nguyen thi lan",
          team_id: "team-t3",
          position_id: "pos-c",
          contract_type: "full_time",
          caddie_grade: "C",
          employment_status: "active",
          hire_date: "2024-01-01",
          languages: [],
          personality_tags: [],
          certificates_summary: [],
        },
      ],
      employee_private_details: [],
      user_roles: [
        {
          user_id: "usr-59",
          scope_team_id: null,
          roles: { code: "caddy_assistant" },
        },
        {
          user_id: "usr-60",
          scope_team_id: null,
          roles: { code: "caddy_employee" },
        },
      ],
      fee_entries: [
        {
          id: "fe-59",
          employee_id: "emp-59",
          cd_code_snapshot: "59",
          fee_date: "2026-12-20",
          fee_category: "daily",
          holes: 18,
          fee_value: 1,
          note: null,
          guest_name: "Anh Nam",
          bdc_last4: "4321",
          cart_number: "12",
          recorded_by: "usr-59",
          recorded_by_name: "Lương Thu Thảo",
          recorded_by_role: "caddy_assistant",
          is_voided: false,
          void_reason: null,
          voided_by: null,
          voided_at: null,
          client_request_id: null,
          created_at: "2026-12-20T10:00:00.000Z",
          updated_at: "2026-12-20T10:00:00.000Z",
        },
      ],
      fee_periods: [],
    };

    const fakeClient: SupabaseLikeClient = {
      from(table: string) {
        return new MiniTableBuilder(tables[table] ?? []);
      },
    };

    const repo = new SupabaseFeeRepository(async () => fakeClient);
    const overview = await repo.getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
      teamId: "team-asst",
    });

    expect(overview.byCaddie.map((c) => c.cdCode)).toEqual(["59"]);
    expect(overview.entries.map((e) => e.id)).toEqual(["fe-59"]);
  });

  it("scans same-day cross-caddie duplicate BDC via GET /api/fees?checkBdc without blocking signing", async () => {
    const all = listEmployeesForUser(GOM_USER);
    const cd1 = all.find((e) => Boolean(e.cdCode) && e.teamCode === "T1")!;
    const cd2 = all.find(
      (e) => Boolean(e.cdCode) && e.teamCode === "T1" && e.id !== cd1.id
    )!;
    const today = getTodayIsoVietnam();
    const yesterday = addDaysIso(today, -1);

    const caddie1: SessionUser = {
      id: "usr-bdc-cd1",
      email: "cd1@dgl.vn",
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
      id: "usr-bdc-cd2",
      email: "cd2@dgl.vn",
      fullName: cd2.fullName,
      employeeId: cd2.id,
      cdCode: cd2.cdCode,
    };

    // CD1 signs BDC 7788 today and BDC 9900 yesterday
    const e1 = signFeeForUser(caddie1, {
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
      bdcLast4: "7788",
    });
    signFeeForUser(caddie1, {
      feeDate: yesterday,
      feeCategory: "daily",
      holes: 18,
      bdcLast4: "9900",
    });

    const sessionMod = await import("@/lib/auth/session");
    const spy = vi
      .spyOn(sessionMod, "requireActiveApiSession")
      .mockResolvedValue({ session: caddie2, errorResponse: null });
    try {
      const { GET } = await import("@/app/api/fees/route");

      // Same-day cross-caddie check returns duplicateCount = 1 and only CD code (no PII)
      const resSame = await GET(
        new Request(
          `http://localhost:3000/api/fees?checkBdc=7788&feeDate=${today}`
        )
      );
      expect(resSame.status).toBe(200);
      const bodySame = (await resSame.json()) as {
        data: Record<string, unknown> & {
          duplicateCount: number;
          duplicateCdCodes: string[];
        };
      };
      expect(bodySame.data.duplicateCount).toBe(1);
      expect(bodySame.data.duplicateCdCodes).toEqual([cd1.cdCode]);
      expect(Object.keys(bodySame.data).sort()).toEqual([
        "bdcLast4",
        "duplicateCdCodes",
        "duplicateCount",
        "feeDate",
      ]);

      // Different-day BDC does not count as duplicate
      const resDiffDay = await GET(
        new Request(
          `http://localhost:3000/api/fees?checkBdc=9900&feeDate=${today}`
        )
      );
      const bodyDiffDay = (await resDiffDay.json()) as {
        data: { duplicateCount: number };
      };
      expect(bodyDiffDay.data.duplicateCount).toBe(0);

      // CD2 can still sign with the same BDC while CD1's entry is active (non-blocking)
      const cd2Signed = signFeeForUser(caddie2, {
        feeDate: today,
        feeCategory: "daily",
        holes: 18,
        bdcLast4: "7788",
      });
      expect(cd2Signed.bdcLast4).toBe("7788");

      // Now both CD1 and CD2 have active entries -> duplicateCount = 2
      const resBoth = await GET(
        new Request(
          `http://localhost:3000/api/fees?checkBdc=7788&feeDate=${today}`
        )
      );
      const bodyBoth = (await resBoth.json()) as {
        data: { duplicateCount: number };
      };
      expect(bodyBoth.data.duplicateCount).toBe(2);

      // Voiding CD1's entry reduces duplicateCount to 1, and excluding CD2's entry yields 0
      voidFeeEntryForUser(caddie1, {
        entryId: e1.id,
        reason: "Nhập nhầm số BDC",
      });
      const resAfterVoid = await GET(
        new Request(
          `http://localhost:3000/api/fees?checkBdc=7788&feeDate=${today}`
        )
      );
      const bodyAfterVoid = (await resAfterVoid.json()) as {
        data: { duplicateCount: number };
      };
      expect(bodyAfterVoid.data.duplicateCount).toBe(1);

      const resExcluded = await GET(
        new Request(
          `http://localhost:3000/api/fees?checkBdc=7788&feeDate=${today}&excludeEntryId=${cd2Signed.id}`
        )
      );
      const bodyExcluded = (await resExcluded.json()) as {
        data: { duplicateCount: number };
      };
      expect(bodyExcluded.data.duplicateCount).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });
});
