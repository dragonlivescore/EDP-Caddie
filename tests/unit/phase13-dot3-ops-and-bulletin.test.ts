import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addPenaltySupplementForUser,
  getAdminDashboardStats,
  listAuditLogsForUser,
  listEmployeesForUser,
  loadSandboxDb,
  recordAttendanceMarkForUser,
  recordPenaltyForUser,
  resetSandboxDatabase,
  saveSandboxDb,
} from "@/lib/data/repository";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import { FEE_AUDIT_ACTIONS } from "@/lib/audit/categories";
import { buildFeePeriodWorkbook } from "@/lib/excel/fees-excel";
import {
  buildFeePeriodWorkbookBytes,
  getFeeExportFileName,
} from "@/lib/excel/fees-excel-builder";
import { detectFeeAnomalies } from "@/lib/fees/anomalies";
import { getTodayIsoVietnam } from "@/lib/fees/period";
import {
  getFeePeriodOverviewForUser,
  signFeeForUser,
  voidFeeEntryForUser,
} from "@/lib/fees/repository";
import {
  SandboxAnnouncementRepository,
  filterActiveAnnouncements,
} from "@/lib/announcements/repository";
import { SupabaseAnnouncementRepository } from "@/lib/announcements/supabase-repository";
import { canManageAnnouncements } from "@/lib/rbac/permissions";
import { formatDateTimeVi, formatDateVi } from "@/lib/utils";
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

const SUPERVISOR_T1: SessionUser = {
  id: "usr-sup-1",
  email: "totruong1@edpcaddie.vn",
  fullName: "Tổ trưởng 1",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: [],
  employeeId: "emp-sup-1",
  mode: "sandbox",
};

function makeEntry(overrides: Partial<FeeEntryView>): FeeEntryView {
  return {
    id: overrides.id ?? "ent-1",
    employeeId: overrides.employeeId ?? "emp-1",
    cdCodeSnapshot: overrides.cdCodeSnapshot ?? "01",
    feeDate: overrides.feeDate ?? "2026-12-20",
    feeCategory: overrides.feeCategory ?? "daily",
    holes: overrides.holes ?? 18,
    feeValue: overrides.feeValue ?? 1,
    note: overrides.note ?? null,
    guestName: overrides.guestName ?? null,
    bdcLast4: overrides.bdcLast4 ?? null,
    cartNumber: overrides.cartNumber ?? null,
    recordedBy: overrides.recordedBy ?? "usr-1",
    recordedByName: overrides.recordedByName ?? "CD 01",
    recordedByRole: overrides.recordedByRole ?? "caddy_employee",
    isVoided: overrides.isVoided ?? false,
    voidReason: overrides.voidReason ?? null,
    voidedBy: overrides.voidedBy ?? null,
    voidedAt: overrides.voidedAt ?? null,
    clientRequestId: overrides.clientRequestId ?? null,
    createdAt: overrides.createdAt ?? "2026-12-20T08:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-12-20T08:00:00.000Z",
    employeeCode: overrides.employeeCode ?? "CD001",
    employeeName: overrides.employeeName ?? "Nguyễn Văn A",
    employeeCdCode: overrides.employeeCdCode ?? "01",
    teamCode: overrides.teamCode ?? "T1",
    teamName: overrides.teamName ?? "Tổ 1",
    canVoid: overrides.canVoid ?? false,
    canEdit: overrides.canEdit ?? false,
  };
}

function createMissingTableSupabaseClient(errorCode: "42P01" | "PGRST205"): SupabaseLikeClient {
  const err = {
    code: errorCode,
    message:
      errorCode === "PGRST205"
        ? "Could not find the table 'public.announcements' in the schema cache"
        : 'relation "public.announcements" does not exist',
  };
  const makeBuilder = (): SupabaseQueryBuilder<Record<string, unknown>> => {
    const b: SupabaseQueryBuilder<Record<string, unknown>> = {
      select: () => b,
      insert: () => b,
      update: () => b,
      upsert: () => b,
      delete: () => b,
      eq: () => b,
      neq: () => b,
      in: () => b,
      is: () => b,
      gte: () => b,
      lte: () => b,
      order: () => b,
      limit: () => b,
      single: () => Promise.resolve({ data: null, error: err }),
      maybeSingle: () => Promise.resolve({ data: null, error: err }),
      then<TResult1 = SupabaseQueryResult<Record<string, unknown>[]>, TResult2 = never>(
        onfulfilled?:
          | ((value: SupabaseQueryResult<Record<string, unknown>[]>) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
      ) {
        return Promise.resolve({ data: null, error: err }).then(onfulfilled, onrejected);
      },
    };
    return b;
  };
  return {
    from: () => makeBuilder(),
  };
}

describe("Phase 13 — Đợt 3: Excel CA LV, Anomaly Detection, System Alerts, Dashboard Đổi CD & Bảng tin", () => {
  beforeEach(() => {
    resetSandboxDatabase(GOM_USER);
  });

  it("computes Excel CA LV with COUNT formula deduplicating multiple shifts on the same day", async () => {
    const cd = listEmployeesForUser(GOM_USER).find((e) => Boolean(e.cdCode))!;
    // 2 lượt cùng ngày 2026-12-10 + 1 lượt ngày 2026-12-11 => CA LV = 2
    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-10",
      feeCategory: "daily",
      holes: 18,
    });
    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-10",
      feeCategory: "night",
      holes: 9,
    });
    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-11",
      feeCategory: "booking",
      holes: 18,
    });

    const overview = getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
    });
    const buffer = await buildFeePeriodWorkbook(overview);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);

    const dailySheet = wb.getWorksheet("FEE HÀNG NGÀY")!;
    const bookingSheet = wb.getWorksheet("FEE BOOKING")!;
    const nightSheet = wb.getWorksheet("FEE ĐÈN ĐÊM")!;
    const rowIdx =
      overview.byCaddie.findIndex((r) => r.employeeId === cd.id) + 3;
    const lastDataRow = overview.byCaddie.length + 2;
    const footerRowNum = lastDataRow + 2;

    expect(dailySheet.getRow(rowIdx).getCell(39).value).toMatchObject({
      formula: `COUNT(H${rowIdx}:AK${rowIdx})`,
      result: 2,
    });
    expect(bookingSheet.getRow(rowIdx).getCell(39).value).toMatchObject({
      formula: `COUNT(H${rowIdx}:AK${rowIdx})`,
      result: 1,
    });
    expect(nightSheet.getRow(rowIdx).getCell(39).value).toMatchObject({
      formula: `COUNT(H${rowIdx}:AK${rowIdx})`,
      result: 1,
    });
    expect(dailySheet.getRow(footerRowNum).getCell(39).value).toMatchObject({
      formula: `SUBTOTAL(9,AM3:AM${lastDataRow})`,
      result: 2,
    });
  });

  it("detects duplicate_bdc (same day) and high_daily_fee (>=3 fee/day), ignores 10-min back-to-back 2-fee signs and voided entries", () => {
    const entries: FeeEntryView[] = [
      // Back-to-back 2 fees within 5 minutes (end-of-day signing): MUST NOT be flagged
      makeEntry({
        id: "eod-1",
        employeeId: "e-eod",
        feeDate: "2026-12-20",
        holes: 18,
        feeValue: 1,
        bdcLast4: "1001",
        createdAt: "2026-12-20T17:00:00.000Z",
      }),
      makeEntry({
        id: "eod-2",
        employeeId: "e-eod",
        feeDate: "2026-12-20",
        holes: 18,
        feeValue: 1,
        bdcLast4: "1002",
        createdAt: "2026-12-20T17:02:00.000Z",
      }),
      // 2.5 fee/day (45 holes): below 3 fee threshold -> MUST NOT be flagged
      makeEntry({
        id: "ok-25-1",
        employeeId: "e-ok25",
        feeDate: "2026-12-20",
        holes: 27,
        feeValue: 1.5,
        createdAt: "2026-12-20T07:00:00.000Z",
      }),
      makeEntry({
        id: "ok-25-2",
        employeeId: "e-ok25",
        feeDate: "2026-12-20",
        holes: 18,
        feeValue: 1,
        createdAt: "2026-12-20T12:00:00.000Z",
      }),
      // Duplicate BDC on same feeDate across two caddies -> FLAGGED
      makeEntry({
        id: "bdc-1",
        employeeId: "e-bdc-a",
        feeDate: "2026-12-20",
        holes: 18,
        feeValue: 1,
        bdcLast4: "8899",
        createdAt: "2026-12-20T09:00:00.000Z",
      }),
      makeEntry({
        id: "bdc-2",
        employeeId: "e-bdc-b",
        feeDate: "2026-12-20",
        holes: 18,
        feeValue: 1,
        bdcLast4: "8899",
        createdAt: "2026-12-20T14:00:00.000Z",
      }),
      // Same BDC on a DIFFERENT feeDate -> NOT flagged
      makeEntry({
        id: "bdc-other-day",
        employeeId: "e-bdc-c",
        feeDate: "2026-12-21",
        holes: 18,
        feeValue: 1,
        bdcLast4: "8899",
        createdAt: "2026-12-21T09:00:00.000Z",
      }),
      // >= 3 fee/day (36 + 18 = 54 holes = 3 fee) -> FLAGGED
      makeEntry({
        id: "high-1",
        employeeId: "e-high",
        feeDate: "2026-12-20",
        holes: 36,
        feeValue: 2,
        createdAt: "2026-12-20T06:00:00.000Z",
      }),
      makeEntry({
        id: "high-2",
        employeeId: "e-high",
        feeDate: "2026-12-20",
        holes: 18,
        feeValue: 1,
        createdAt: "2026-12-20T15:00:00.000Z",
      }),
      // Voided entry with same BDC & high holes must be ignored
      makeEntry({
        id: "void-1",
        employeeId: "e-ok25",
        feeDate: "2026-12-20",
        holes: 54,
        feeValue: 3,
        bdcLast4: "1001",
        isVoided: true,
        createdAt: "2026-12-20T09:01:00.000Z",
      }),
    ];

    const report = detectFeeAnomalies(entries);
    expect(report.duplicateBdcCount).toBe(2);
    expect(report.duplicateBdcGroupsCount).toBe(1);
    expect(report.highDailyFeeDaysCount).toBe(1);
    expect(report.byEntryId["bdc-1"]?.reasons).toContain("duplicate_bdc");
    expect(report.byEntryId["bdc-2"]?.reasons).toContain("duplicate_bdc");
    expect(report.byEntryId["bdc-1"]?.bdcLast4).toBe("8899");
    expect(report.byEntryId["high-1"]?.reasons).toContain("high_daily_fee");
    expect(report.byEntryId["high-1"]?.dailyTotalFee).toBe(3);
    expect(report.byEntryId["high-1"]?.dailyTotalHoles).toBe(54);
    expect(report.byEntryId["eod-1"]).toBeUndefined();
    expect(report.byEntryId["eod-2"]).toBeUndefined();
    expect(report.byEntryId["ok-25-1"]).toBeUndefined();
    expect(report.byEntryId["bdc-other-day"]).toBeUndefined();
    expect(report.byEntryId["void-1"]).toBeUndefined();
  });

  it("sends automated system_alert notifications for proxy-sign, void, penalty, and supplement — never self-alerts", () => {
    const db = loadSandboxDb();
    const cd = db.employees.find((e) => Boolean(e.cdCode) && Boolean(e.userId))!;
    const cdUser: SessionUser = {
      id: cd.userId!,
      email: "cd@edpcaddie.vn",
      fullName: cd.fullName,
      roles: ["caddy_employee"],
      primaryRole: "caddy_employee",
      scopedTeamIds: [],
      employeeId: cd.id,
      cdCode: cd.cdCode,
      mode: "sandbox",
    };
    const today = getTodayIsoVietnam();
    const initialNotifCount = db.notifications.length;

    // 1) Self-sign -> NO notification
    const selfEntry = signFeeForUser(cdUser, {
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    expect(loadSandboxDb().notifications.length).toBe(initialNotifCount);

    // 2) Self-void -> NO notification
    voidFeeEntryForUser(cdUser, {
      entryId: selfEntry.id,
      reason: "Bấm nhầm số hố",
    });
    expect(loadSandboxDb().notifications.length).toBe(initialNotifCount);

    // 3) Proxy-sign -> info system_alert
    const proxyEntry = signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: today,
      feeCategory: "booking",
      holes: 18,
    });
    let notifs = loadSandboxDb().notifications.filter(
      (n) => n.userId === cd.userId && n.type === "system_alert"
    );
    expect(notifs.some((n) => n.dedupeKey === `fee-proxy-sign:${proxyEntry.id}` && n.severity === "info")).toBe(true);

    // 4) Manager void -> warning system_alert
    voidFeeEntryForUser(MASTER_USER, {
      entryId: proxyEntry.id,
      reason: "Nhập nhầm ngày phục vụ",
    });
    notifs = loadSandboxDb().notifications.filter(
      (n) => n.userId === cd.userId && n.type === "system_alert"
    );
    expect(notifs.some((n) => n.dedupeKey === `fee-void:${proxyEntry.id}` && n.severity === "warning")).toBe(true);

    // 5) New penalty -> urgent system_alert
    const pen = recordPenaltyForUser(MASTER_USER, {
      employeeId: cd.id,
      incidentDate: today,
      violationContent: "Đi muộn ca làm việc",
      penaltyMode: "days",
      penaltyDays: 1,
    });
    notifs = loadSandboxDb().notifications.filter(
      (n) => n.userId === cd.userId && n.type === "system_alert"
    );
    expect(notifs.some((n) => n.dedupeKey === `penalty-new:${pen.id}` && n.severity === "urgent" && n.linkUrl === "/my-profile?tab=ops")).toBe(true);

    // 6) Penalty supplement -> warning system_alert
    const updatedPen = addPenaltySupplementForUser(MASTER_USER, pen.id, {
      supplementMode: "days",
      additionalPenaltyDays: 1,
      reason: "Tái phạm trong tuần, tăng thêm 1 ngày phạt",
    });
    const suppId = updatedPen.supplements[0]?.id;
    notifs = loadSandboxDb().notifications.filter(
      (n) => n.userId === cd.userId && n.type === "system_alert"
    );
    expect(notifs.some((n) => n.dedupeKey === `penalty-supp:${suppId}` && n.severity === "warning")).toBe(true);
  });

  it("exposes todayCaddieChanges and per-team caddie change counts in AdminDashboardStats", () => {
    const db = loadSandboxDb();
    const cdT1 = db.employees.find((e) => Boolean(e.cdCode) && e.teamId === db.teams.find((t) => t.code === "T1")?.id)!;
    const today = getTodayIsoVietnam();
    recordAttendanceMarkForUser(GOM_USER, {
      employeeId: cdT1.id,
      markType: "caddie_change_guest",
      markDate: today,
      note: "Khách yêu cầu đổi CD giữa hố 9",
    });

    const stats = getAdminDashboardStats(GOM_USER);
    expect(stats.opsCurrentMonth.todayCaddieChanges).toBeGreaterThanOrEqual(1);
    const t1 = stats.byTeam.find((t) => t.code === "T1")!;
    expect(t1.caddieChangeCount).toBeGreaterThanOrEqual(1);
    expect(t1.guestRequestedChangeCount).toBeGreaterThanOrEqual(1);
  });

  it("enforces bulletin board RBAC, active filtering, missing-table fallback, and SQL migration 0023", async () => {
    expect(canManageAnnouncements(GOM_USER)).toBe(true);
    expect(canManageAnnouncements(MASTER_USER)).toBe(true);
    expect(canManageAnnouncements(SUPERVISOR_T1)).toBe(false);

    const repo = new SandboxAnnouncementRepository();
    await expect(
      repo.createAnnouncementForUser(SUPERVISOR_T1, {
        title: "Không có quyền",
        content: "Thử đăng tin bằng tài khoản tổ trưởng",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    const activePost = await repo.createAnnouncementForUser(GOM_USER, {
      title: "Lịch giải đấu thứ Bảy",
      content: "Toàn bộ CD có mặt trước 05:30.",
      priority: "important",
      isPinned: true,
      expiresAt: "2099-12-31T23:59:59.000Z",
    });
    const expiredPost = await repo.createAnnouncementForUser(MASTER_USER, {
      title: "Tin đã hết hạn",
      content: "Thông báo cũ không nên hiển thị.",
      priority: "normal",
      isPinned: true,
      expiresAt: "2020-01-01T00:00:00.000Z",
    });
    const unpinnedPost = await repo.createAnnouncementForUser(MASTER_USER, {
      title: "Tin nháp bỏ ghim",
      content: "Chưa ghim lên bảng tin CD.",
      priority: "normal",
      isPinned: false,
    });

    const filtered = filterActiveAnnouncements(
      [activePost, expiredPost, unpinnedPost],
      "2026-12-24T00:00:00.000Z"
    );
    expect(filtered.map((x) => x.id)).toEqual([activePost.id]);

    const activeFromRepo = await repo.listActiveAnnouncements(
      "2026-12-24T00:00:00.000Z"
    );
    expect(activeFromRepo.some((x) => x.id === activePost.id)).toBe(true);
    expect(activeFromRepo.some((x) => x.id === expiredPost.id)).toBe(false);
    expect(activeFromRepo.some((x) => x.id === unpinnedPost.id)).toBe(false);

    // Graceful missing-table fallback in Supabase mode (42P01 and PGRST205)
    const sb42 = new SupabaseAnnouncementRepository(async () =>
      createMissingTableSupabaseClient("42P01")
    );
    const sbPgrst = new SupabaseAnnouncementRepository(async () =>
      createMissingTableSupabaseClient("PGRST205")
    );
    expect(await sb42.listActiveAnnouncements()).toEqual([]);
    expect(await sb42.listAllAnnouncementsForAdmin(GOM_USER)).toEqual([]);
    expect(await sbPgrst.listActiveAnnouncements()).toEqual([]);
    await expect(
      sbPgrst.createAnnouncementForUser(GOM_USER, {
        title: "Test missing table",
        content: "Nội dung kiểm tra lỗi thiếu migration",
      })
    ).rejects.toThrow(/0023_announcements_bulletin\.sql/);

    // Verify SQL migration file exists and sets RLS + trigger
    const sqlPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "0023_announcements_bulletin.sql"
    );
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("create table if not exists public.announcements");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("force row level security");
    expect(sql).toContain("app.has_any_role");
    expect(sql).not.toContain("public.has_any_role");
    expect(sql).toContain("new.created_by_name := old.created_by_name");
    expect(sql).toContain("expires_at is null or expires_at >= now()");
    expect(sql).toContain("announcements_select_visible");
    expect(sql).toContain("announcements_insert_admin");
    expect(sql).toContain("announcements_update_admin");
    expect(sql).toContain("announcements_delete_admin");
    expect(sql).toContain("security invoker");
    expect(sql).toContain("set search_path = public");

    // Ensure old sandbox snapshots without announcements array don't crash
    const db = loadSandboxDb() as unknown as Record<string, unknown>;
    delete db.announcements;
    saveSandboxDb(db as unknown as ReturnType<typeof loadSandboxDb>);
    expect(await repo.listActiveAnnouncements()).toEqual([]);
  });

  it("builds identical 3-sheet Excel bytes via client-side builder without Node Buffer", async () => {
    const cd = listEmployeesForUser(GOM_USER).find((e) => Boolean(e.cdCode))!;
    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-10",
      feeCategory: "booking_night",
      holes: 18,
    });

    const overview = getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
      includeVoided: false,
    });
    expect(getFeeExportFileName(overview.periodCode)).toBe("FEE_THANG_12.2026.xlsx");

    const bytes = await buildFeePeriodWorkbookBytes({
      periodCode: overview.periodCode,
      dates: overview.dates,
      byCaddie: overview.byCaddie,
    });
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBeGreaterThan(2000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "FEE HÀNG NGÀY",
      "FEE BOOKING",
      "FEE ĐÈN ĐÊM",
    ]);

    const rowIdx =
      overview.byCaddie.findIndex((r) => r.employeeId === cd.id) + 3;
    expect(wb.getWorksheet("FEE HÀNG NGÀY")!.getRow(rowIdx).getCell(38).value).toMatchObject({
      formula: `SUM(H${rowIdx}:AK${rowIdx})`,
      result: 1,
    });
    expect(wb.getWorksheet("FEE HÀNG NGÀY")!.getRow(rowIdx).getCell(39).value).toMatchObject({
      formula: `COUNT(H${rowIdx}:AK${rowIdx})`,
      result: 1,
    });
  });

  it("counts every booking and night entry as flat 1 (18h) while keeping hole-based multiplier on daily fee", async () => {
    const cd = listEmployeesForUser(GOM_USER).find((e) => Boolean(e.cdCode))!;
    // 2 lượt Booking trong cùng 1 ngày 2026-12-10 (36h + 9h):
    // - FEE HÀNG NGÀY ngày 10/12 = 2 + 0.5 = 2.5
    // - FEE BOOKING ngày 10/12 = 1 + 1 = 2 (nhập 2 lần = 2 lượt)
    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-10",
      feeCategory: "booking",
      holes: 36,
    });
    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-10",
      feeCategory: "booking",
      holes: 9,
    });
    // 1 lượt Đèn đêm 27h ngày 2026-12-11 -> daily +1.5, night +1
    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-11",
      feeCategory: "night",
      holes: 27,
    });
    // 1 lượt Booking + Đèn đêm 54h ngày 2026-12-12 -> daily +3, booking +1, night +1
    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-12",
      feeCategory: "booking_night",
      holes: 54,
    });

    const overview = getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
      includeVoided: false,
    });
    const row = overview.byCaddie.find((r) => r.employeeId === cd.id)!;

    expect(overview.totals.dailyFee).toBe(7); // 2 + 0.5 + 1.5 + 3
    expect(overview.totals.bookingEntries).toBe(3);
    expect(overview.totals.bookingFee).toBe(3); // 1 + 1 + 1
    expect(overview.totals.nightEntries).toBe(2);
    expect(overview.totals.nightFee).toBe(2); // 1 + 1

    expect(row.dailyByDate["2026-12-10"]).toBe(2.5);
    expect(row.dailyByDate["2026-12-11"]).toBe(1.5);
    expect(row.dailyByDate["2026-12-12"]).toBe(3);
    expect(row.dailyTotal).toBe(7);

    expect(row.bookingByDate["2026-12-10"]).toBe(2);
    expect(row.bookingByDate["2026-12-12"]).toBe(1);
    expect(row.bookingTotal).toBe(3);

    expect(row.nightByDate["2026-12-11"]).toBe(1);
    expect(row.nightByDate["2026-12-12"]).toBe(1);
    expect(row.nightTotal).toBe(2);

    const bytes = await buildFeePeriodWorkbookBytes({
      periodCode: overview.periodCode,
      dates: overview.dates,
      byCaddie: overview.byCaddie,
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    );
    const rowIdx =
      overview.byCaddie.findIndex((r) => r.employeeId === cd.id) + 3;
    // 2026-12-10 -> col 22, 2026-12-11 -> col 23, 2026-12-12 -> col 24
    expect(wb.getWorksheet("FEE HÀNG NGÀY")!.getRow(rowIdx).getCell(38).value).toMatchObject({
      result: 7,
    });
    expect(wb.getWorksheet("FEE BOOKING")!.getRow(rowIdx).getCell(22).value).toBe(2);
    expect(wb.getWorksheet("FEE BOOKING")!.getRow(rowIdx).getCell(38).value).toMatchObject({
      result: 3,
    });
    expect(wb.getWorksheet("FEE BOOKING")!.getRow(rowIdx).getCell(39).value).toMatchObject({
      result: 2, // 2 active booking days (10/12 and 12/12)
    });
    expect(wb.getWorksheet("FEE ĐÈN ĐÊM")!.getRow(rowIdx).getCell(23).value).toBe(1);
    expect(wb.getWorksheet("FEE ĐÈN ĐÊM")!.getRow(rowIdx).getCell(24).value).toBe(1);
    expect(wb.getWorksheet("FEE ĐÈN ĐÊM")!.getRow(rowIdx).getCell(38).value).toMatchObject({
      result: 2,
    });
  });

  it("formats timestamps in Asia/Ho_Chi_Minh (UTC+7) regardless of server timezone", () => {
    // 07:15 UTC = 14:15 GMT+7 (same day)
    expect(formatDateTimeVi("2026-12-25T07:15:00.000Z")).toBe("14:15 25/12/2026");
    // 20:30 UTC = 03:30 GMT+7 next day
    expect(formatDateTimeVi("2026-12-25T20:30:00.000Z")).toBe("03:30 26/12/2026");
    expect(formatDateVi("2026-12-25T20:30:00.000Z")).toBe("26/12/2026");
    // Pure YYYY-MM-DD stays unchanged
    expect(formatDateVi("2026-12-25")).toBe("25/12/2026");
  });

  it("separates fee audit logs from system audit logs in both sandbox and Supabase SQL filters", async () => {
    const cd = listEmployeesForUser(GOM_USER).find((e) => Boolean(e.cdCode))!;
    const today = getTodayIsoVietnam();

    signFeeForUser(MASTER_USER, {
      employeeId: cd.id,
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    recordPenaltyForUser(MASTER_USER, {
      employeeId: cd.id,
      incidentDate: today,
      violationContent: "Đi muộn kiểm tra audit tab",
      penaltyMode: "days",
      penaltyDays: 1,
    });

    const systemLogs = listAuditLogsForUser(GOM_USER, { category: "system" });
    const feeLogs = listAuditLogsForUser(GOM_USER, { category: "fees" });
    const allLogs = listAuditLogsForUser(GOM_USER);

    expect(feeLogs.length).toBeGreaterThanOrEqual(1);
    expect(feeLogs.every((l) => (FEE_AUDIT_ACTIONS as readonly string[]).includes(l.action))).toBe(true);
    expect(systemLogs.some((l) => l.action === "RECORD_PENALTY")).toBe(true);
    expect(systemLogs.some((l) => (FEE_AUDIT_ACTIONS as readonly string[]).includes(l.action))).toBe(false);
    expect(allLogs.length).toBe(systemLogs.length + feeLogs.length);
    // Mismatched category + action returns empty
    expect(
      listAuditLogsForUser(GOM_USER, { category: "system", action: "FEE_ENTRY_SIGNED" })
    ).toEqual([]);
    expect(
      listAuditLogsForUser(GOM_USER, { category: "fees", action: "RECORD_PENALTY" })
    ).toEqual([]);
    // Searching by cdCode stored in newData works on the fee tab
    if (cd.cdCode) {
      const feeByCd = listAuditLogsForUser(GOM_USER, {
        category: "fees",
        search: cd.cdCode,
      });
      expect(feeByCd.some((l) => l.action === "FEE_ENTRY_SIGNED")).toBe(true);
    }

    // Verify Supabase query builder receives SQL-level filters so fee noise can't crowd out system logs
    const recordedCalls: Array<{ op: string; col: string; val: unknown }> = [];
    const mockClient: SupabaseLikeClient = {
      from: () => {
        const b: SupabaseQueryBuilder<Record<string, unknown>> = {
          select: () => b,
          insert: () => b,
          update: () => b,
          upsert: () => b,
          delete: () => b,
          eq: (col, val) => {
            recordedCalls.push({ op: "eq", col, val });
            return b;
          },
          neq: (col, val) => {
            recordedCalls.push({ op: "neq", col, val });
            return b;
          },
          in: (col, val) => {
            recordedCalls.push({ op: "in", col, val });
            return b;
          },
          is: () => b,
          gte: () => b,
          lte: () => b,
          order: () => b,
          limit: () => b,
          single: () => Promise.resolve({ data: null, error: null }),
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
          then: (onfulfilled, onrejected) =>
            Promise.resolve({ data: [], error: null }).then(onfulfilled, onrejected),
        };
        return b;
      },
    };
    const sbRepo = new SupabaseDataRepository(async () => mockClient);

    await sbRepo.listAuditLogsForUser(GOM_USER, { category: "system", limit: 150 });
    expect(recordedCalls.filter((c) => c.op === "neq" && c.col === "action").map((c) => c.val)).toEqual(
      [...FEE_AUDIT_ACTIONS]
    );

    recordedCalls.length = 0;
    await sbRepo.listAuditLogsForUser(GOM_USER, { category: "fees", limit: 150 });
    expect(recordedCalls).toEqual([
      { op: "in", col: "action", val: [...FEE_AUDIT_ACTIONS] },
    ]);

    // Contradictory category + action short-circuits without hitting Supabase
    recordedCalls.length = 0;
    const emptyMismatch = await sbRepo.listAuditLogsForUser(GOM_USER, {
      category: "system",
      action: "FEE_ENTRY_SIGNED",
    });
    expect(emptyMismatch).toEqual([]);
    expect(recordedCalls).toEqual([]);

    // Unauthorized direct repo call throws FORBIDDEN before querying Supabase
    await expect(
      sbRepo.listAuditLogsForUser(SUPERVISOR_T1, {
        category: "system",
        action: "FEE_ENTRY_SIGNED",
      })
    ).rejects.toThrow(/FORBIDDEN/);
  });
});
