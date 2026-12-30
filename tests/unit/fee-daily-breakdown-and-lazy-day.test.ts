import { beforeEach, describe, expect, it } from "vitest";
import {
  listEmployeesForUser,
  resetSandboxDatabase,
} from "@/lib/data/repository";
import { detectFeeAnomalies } from "@/lib/fees/anomalies";
import {
  getFeePeriodByKey,
  isBackdatedFeeSign,
  resolveDefaultFeeSelectedDate,
} from "@/lib/fees/period";
import {
  getFeeDayEntriesForUser,
  getFeePeriodOverviewForUser,
  signFeeForUser,
} from "@/lib/fees/repository";
import { SupabaseFeeRepository } from "@/lib/fees/supabase-repository";
import type { SqlRow } from "@/lib/data/supabase-mappers";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { FeeEntryView, SessionUser } from "@/types/domain";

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

describe("Daily Fee Breakdown (26->25), Lazy Single-Day Loading, Backdate Indicator & Same-Day BDC Scope", () => {
  beforeEach(() => {
    resetSandboxDatabase(GOM_USER);
  });

  it("computes accurate per-day byDate stats and scopes entries to selectedDate while keeping full period totals", () => {
    const all = listEmployeesForUser(GOM_USER);
    const cd1 = all.find((e) => e.teamCode === "T1" && Boolean(e.cdCode))!;
    const cd2 = all.find(
      (e) => e.teamCode === "T1" && Boolean(e.cdCode) && e.id !== cd1.id
    )!;

    // Day 1: 2026-12-20 -> cd1 (18h daily = 1 fee) + cd2 (36h booking = 2 daily fee, 1 booking)
    signFeeForUser(GOM_USER, {
      employeeId: cd1.id,
      feeDate: "2026-12-20",
      feeCategory: "daily",
      holes: 18,
      bdcLast4: "4455",
    });
    signFeeForUser(GOM_USER, {
      employeeId: cd2.id,
      feeDate: "2026-12-20",
      feeCategory: "booking",
      holes: 36,
      bdcLast4: "7788",
    });

    // Day 2: 2026-12-21 -> cd1 (9h night = 0.5 daily fee, 1 night)
    signFeeForUser(GOM_USER, {
      employeeId: cd1.id,
      feeDate: "2026-12-21",
      feeCategory: "night",
      holes: 9,
      bdcLast4: "4455", // Same BDC on a DIFFERENT feeDate -> NOT duplicate
    });

    // Scoped to 2026-12-21 only (hides 2026-12-20 entries by default)
    const day21Overview = getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
      selectedDate: "2026-12-21",
    });

    expect(day21Overview.selectedDate).toBe("2026-12-21");
    expect(day21Overview.entries).toHaveLength(1);
    expect(day21Overview.entries[0]?.feeDate).toBe("2026-12-21");

    // Period totals & byDate still reflect ALL days in period
    expect(day21Overview.totals.dailyFee).toBe(3.5);
    expect(day21Overview.totals.bookingFee).toBe(1);
    expect(day21Overview.totals.nightFee).toBe(1);

    expect(day21Overview.byDate["2026-12-20"]).toMatchObject({
      feeDate: "2026-12-20",
      caddieCount: 2,
      entryCount: 2,
      totalHoles: 54,
      dailyFee: 3,
      bookingEntries: 1,
      bookingFee: 1,
      nightEntries: 0,
      nightFee: 0,
    });
    expect(day21Overview.byDate["2026-12-21"]).toMatchObject({
      feeDate: "2026-12-21",
      caddieCount: 1,
      entryCount: 1,
      totalHoles: 9,
      dailyFee: 0.5,
      bookingEntries: 0,
      bookingFee: 0,
      nightEntries: 1,
      nightFee: 1,
    });

    // Switching to 2026-12-20 via lightweight getFeeDayEntriesForUser returns only day 20 entries
    const day20Only = getFeeDayEntriesForUser(GOM_USER, {
      periodCode: "2026-12",
      feeDate: "2026-12-20",
    });
    expect(day20Only.selectedDate).toBe("2026-12-20");
    expect(day20Only.entries).toHaveLength(2);
    expect(day20Only.entries.every((e) => e.feeDate === "2026-12-20")).toBe(true);

    // Merged view (selectedDate: "all") returns all 3 entries and does NOT flag BDC 4455 across 2 different days
    const mergedOverview = getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
      selectedDate: "all",
    });
    expect(mergedOverview.selectedDate).toBeNull();
    expect(mergedOverview.entries).toHaveLength(3);
    const anomalies = detectFeeAnomalies(mergedOverview.entries);
    expect(anomalies.duplicateBdcCount).toBe(0);
  });

  it("resolves default selected date to today in active period and detects backdated signs in Vietnam timezone", () => {
    const dec2026 = getFeePeriodByKey("2026-12"); // 2026-11-26 .. 2026-12-25
    expect(resolveDefaultFeeSelectedDate(dec2026, "2026-12-10")).toBe("2026-12-10");
    expect(resolveDefaultFeeSelectedDate(dec2026, "2026-12-27")).toBe("2026-12-25");
    expect(resolveDefaultFeeSelectedDate(dec2026, "2026-11-01")).toBe("2026-11-26");

    // Signed at 2026-12-27 08:00 VN (01:00 UTC) for feeDate 2026-12-26 -> backdated = true
    expect(isBackdatedFeeSign("2026-12-26", "2026-12-27T01:00:00.000Z")).toBe(true);
    // Signed at 2026-12-27 00:30 VN (2026-12-26T17:30:00Z) for feeDate 2026-12-27 -> NOT backdated
    expect(isBackdatedFeeSign("2026-12-27", "2026-12-26T17:30:00.000Z")).toBe(false);
    // Signed at 2026-12-27 00:30 VN (2026-12-26T17:30:00Z) for feeDate 2026-12-26 -> backdated = true
    expect(isBackdatedFeeSign("2026-12-26", "2026-12-26T17:30:00.000Z")).toBe(true);

    // Two entries signed at the EXACT same timestamp (createdAt) on 2026-12-27,
    // one backdated to 2026-12-26 and one for 2026-12-27, with the SAME BDC "9999":
    // MUST NOT be flagged as duplicate BDC because feeDate differs!
    const baseEntry: Omit<FeeEntryView, "id" | "feeDate"> = {
      employeeId: "emp-1",
      cdCodeSnapshot: "01",
      feeCategory: "daily",
      holes: 18,
      feeValue: 1,
      note: null,
      guestName: null,
      bdcLast4: "9999",
      cartNumber: null,
      recordedBy: "usr-1",
      recordedByName: "CD 01",
      recordedByRole: "caddy_employee",
      isVoided: false,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      clientRequestId: null,
      createdAt: "2026-12-27T10:00:00.000Z",
      updatedAt: "2026-12-27T10:00:00.000Z",
      employeeCode: "CD001",
      employeeName: "CD 01",
      employeeCdCode: "01",
      teamCode: "T1",
      teamName: "Tổ 1",
      canVoid: false,
      canEdit: false,
    };
    const report = detectFeeAnomalies([
      { ...baseEntry, id: "a", feeDate: "2026-12-26" },
      { ...baseEntry, id: "b", feeDate: "2026-12-27" },
    ]);
    expect(report.duplicateBdcCount).toBe(0);
  });

  it("uses lightweight 7-column summary query for non-selected days and single-day query for getFeeDayEntriesForUser on Supabase", async () => {
    const feeQueries: Array<{
      selectCols: string;
      filters: Array<{ op: string; col: string; val: unknown }>;
    }> = [];

    const tables: Record<string, SqlRow[]> = {
      teams: [
        {
          id: "team-t1",
          department_id: "dept-1",
          code: "T1",
          name: "Tổ 1",
          team_type: "caddie_squad",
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
          id: "emp-1",
          user_id: "usr-1",
          employee_code: "CD001",
          cd_code: "01",
          full_name: "Nguyễn Văn A",
          full_name_normalized: "nguyen van a",
          team_id: "team-t1",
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
      user_roles: [],
      fee_periods: [],
      fee_entries: [
        {
          id: "fe-20",
          employee_id: "emp-1",
          cd_code_snapshot: "01",
          fee_date: "2026-12-20",
          fee_category: "daily",
          holes: 18,
          fee_value: 1,
          note: "Ngày 20",
          guest_name: "Khách A",
          bdc_last4: "1234",
          cart_number: "05",
          recorded_by: "usr-1",
          recorded_by_name: "Nguyễn Văn A",
          recorded_by_role: "caddy_employee",
          is_voided: false,
          void_reason: null,
          voided_by: null,
          voided_at: null,
          client_request_id: null,
          created_at: "2026-12-20T09:00:00.000Z",
          updated_at: "2026-12-20T09:00:00.000Z",
        },
        {
          id: "fe-21",
          employee_id: "emp-1",
          cd_code_snapshot: "01",
          fee_date: "2026-12-21",
          fee_category: "booking",
          holes: 27,
          fee_value: 1.5,
          note: "Ngày 21",
          guest_name: "Khách B",
          bdc_last4: "5678",
          cart_number: "09",
          recorded_by: "usr-1",
          recorded_by_name: "Nguyễn Văn A",
          recorded_by_role: "caddy_employee",
          is_voided: false,
          void_reason: null,
          voided_by: null,
          voided_at: null,
          client_request_id: null,
          created_at: "2026-12-21T10:00:00.000Z",
          updated_at: "2026-12-21T10:00:00.000Z",
        },
      ],
    };

    class TrackingBuilder implements SupabaseQueryBuilder<SqlRow> {
      private selectCols = "*";
      private filters: Array<{ op: string; col: string; val: unknown }> = [];
      constructor(private readonly table: string) {}
      select(cols?: string) {
        this.selectCols = cols ?? "*";
        return this;
      }
      insert() { return this; }
      update() { return this; }
      upsert() { return this; }
      delete() { return this; }
      eq(col: string, val: unknown) { this.filters.push({ op: "eq", col, val }); return this; }
      neq(col: string, val: unknown) { this.filters.push({ op: "neq", col, val }); return this; }
      in(col: string, vals: unknown[]) { this.filters.push({ op: "in", col, val: vals }); return this; }
      is(col: string, val: unknown) { this.filters.push({ op: "is", col, val }); return this; }
      gte(col: string, val: unknown) { this.filters.push({ op: "gte", col, val }); return this; }
      lte(col: string, val: unknown) { this.filters.push({ op: "lte", col, val }); return this; }
      order() { return this; }
      limit() { return this; }
      private exec(): SupabaseQueryResult<SqlRow[]> {
        if (this.table === "fee_entries") {
          feeQueries.push({
            selectCols: this.selectCols,
            filters: [...this.filters],
          });
        }
        const rows = (tables[this.table] ?? []).filter((r) =>
          this.filters.every((f) => {
            if (f.op === "eq") return r[f.col] === f.val;
            if (f.op === "neq") return r[f.col] !== f.val;
            if (f.op === "gte") return String(r[f.col] ?? "") >= String(f.val);
            if (f.op === "lte") return String(r[f.col] ?? "") <= String(f.val);
            return true;
          })
        );
        return { data: rows, error: null };
      }
      then<T1 = SupabaseQueryResult<SqlRow[]>, T2 = never>(
        onf?: ((v: SupabaseQueryResult<SqlRow[]>) => T1 | PromiseLike<T1>) | null,
        onr?: ((reason: unknown) => T2 | PromiseLike<T2>) | null
      ): PromiseLike<T1 | T2> {
        return Promise.resolve(this.exec()).then(onf, onr);
      }
      single() { const r = this.exec(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); }
      maybeSingle() { const r = this.exec(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); }
    }

    const fakeClient: SupabaseLikeClient = {
      from: (table: string) => new TrackingBuilder(table),
    };
    const repo = new SupabaseFeeRepository(async () => fakeClient);

    // 1. Bootstrap with selectedDate = 2026-12-21 splits into detail (*) for day 21 + light summary for other days
    const boot = await repo.getFeePageBootstrapForUser(
      GOM_USER,
      "2026-12",
      "2026-12-21"
    );
    expect(boot.overview.entries.map((e) => e.id)).toEqual(["fe-21"]);
    expect(boot.overview.totals.dailyFee).toBe(2.5);
    expect(boot.overview.byDate["2026-12-20"]?.dailyFee).toBe(1);
    expect(boot.overview.byDate["2026-12-21"]?.dailyFee).toBe(1.5);
    expect(
      feeQueries.some(
        (q) =>
          q.selectCols !== "*" &&
          q.filters.some((f) => f.op === "neq" && f.col === "fee_date" && f.val === "2026-12-21")
      )
    ).toBe(true);

    // 2. Switching day via getFeeDayEntriesForUser issues ONLY 1 single-day query on fee_entries
    feeQueries.length = 0;
    const day20 = await repo.getFeeDayEntriesForUser(GOM_USER, {
      periodCode: "2026-12",
      feeDate: "2026-12-20",
    });
    expect(day20.entries.map((e) => e.id)).toEqual(["fe-20"]);
    expect(feeQueries).toHaveLength(1);
    expect(feeQueries[0]?.filters).toEqual(
      expect.arrayContaining([
        { op: "gte", col: "fee_date", val: "2026-12-20" },
        { op: "lte", col: "fee_date", val: "2026-12-20" },
      ])
    );
  });
});
