import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import {
  listEmployeesForUser,
  resetSandboxDatabase,
  updateEmployeeForUser,
  updateUserAccountForAdmin,
} from "@/lib/data/repository";
import { buildFeePeriodWorkbook } from "@/lib/excel/fees-excel";
import {
  SELF_SIGN_LOOKBACK_DAYS,
  addDaysIso,
  getFeePeriodByKey,
  getFeePeriodForDate,
  getTodayIsoVietnam,
  holesToFeeValue,
  isWithinSelfSignWindow,
} from "@/lib/fees/period";
import {
  getFeePeriodOverviewForUser,
  setFeePeriodStatusForUser,
  signFeeForUser,
  voidFeeEntryForUser,
} from "@/lib/fees/repository";
import {
  canExportFeeWorkbook,
  canManageFeePeriods,
  canSignSelfFee,
  canViewFeeLeaderboard,
  getPermissionScope,
} from "@/lib/rbac/permissions";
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

const ASSISTANT_USER: SessionUser = {
  id: "usr-assistant",
  email: "assistant@edpcaddie.vn",
  fullName: "Đội Hỗ trợ",
  roles: ["caddy_assistant"],
  primaryRole: "caddy_assistant",
  scopedTeamIds: [],
  employeeId: null,
  mode: "sandbox",
};

describe("Phase 8 — Module Ký fee (26–25, RBAC 3 lớp, 7-day window, Lock & Excel 3 sheets)", () => {
  beforeEach(() => {
    resetSandboxDatabase(GOM_USER);
  });

  it("converts 9–72 holes accurately to 0.5–4.0 fee values and rejects invalid holes", () => {
    expect(holesToFeeValue(9)).toBe(0.5);
    expect(holesToFeeValue(18)).toBe(1);
    expect(holesToFeeValue(27)).toBe(1.5);
    expect(holesToFeeValue(36)).toBe(2);
    expect(holesToFeeValue(45)).toBe(2.5);
    expect(holesToFeeValue(54)).toBe(3);
    expect(holesToFeeValue(63)).toBe(3.5);
    expect(holesToFeeValue(72)).toBe(4);

    expect(() => holesToFeeValue(0)).toThrow();
    expect(() => holesToFeeValue(12)).toThrow();
    expect(() => holesToFeeValue(81)).toThrow();
  });

  it("resolves 26–25 fee periods across 30/31-day months, Feb 28/29 leap years, and year wrap", () => {
    const dec2026 = getFeePeriodByKey("2026-12");
    expect(dec2026.startDate).toBe("2026-11-26");
    expect(dec2026.endDate).toBe("2026-12-25");
    // Nov has 30 days: 26..30 (5 days) + 1..25 (25 days) = 30 days
    expect(dec2026.dates).toHaveLength(30);
    expect(dec2026.dates[0]).toEqual({ iso: "2026-11-26", day: 26, isPrevMonth: true });
    expect(dec2026.dates[4]).toEqual({ iso: "2026-11-30", day: 30, isPrevMonth: true });
    expect(dec2026.dates[5]).toEqual({ iso: "2026-12-01", day: 1, isPrevMonth: false });
    expect(dec2026.dates[29]).toEqual({ iso: "2026-12-25", day: 25, isPrevMonth: false });

    // Non-leap Feb 2026 (28 days): 26, 27, 28 (3 days) + 25 days = 28 days
    const mar2026 = getFeePeriodByKey("2026-03");
    expect(mar2026.dates).toHaveLength(28);
    // Leap Feb 2028 (29 days): 26, 27, 28, 29 (4 days) + 25 days = 29 days
    const mar2028 = getFeePeriodByKey("2028-03");
    expect(mar2028.dates).toHaveLength(29);

    // Year rollover: Dec 26 belongs to next year's Jan period
    expect(getFeePeriodForDate("2026-12-25").periodCode).toBe("2026-12");
    expect(getFeePeriodForDate("2026-12-26").periodCode).toBe("2027-01");
    expect(getFeePeriodForDate("2027-01-05").periodCode).toBe("2027-01");
  });

  it("enforces the 7-day lookback window and blocks future dates for Caddie self-signing", () => {
    expect(SELF_SIGN_LOOKBACK_DAYS).toBe(7);
    const today = "2026-12-15";

    expect(isWithinSelfSignWindow("2026-12-15", today).ok).toBe(true);
    expect(isWithinSelfSignWindow("2026-12-08", today).ok).toBe(true); // exactly -7 days
    expect(isWithinSelfSignWindow("2026-12-07", today).ok).toBe(false); // -8 days
    expect(isWithinSelfSignWindow("2026-12-16", today).ok).toBe(false); // tomorrow
  });

  it("enforces Caddie self-sign rules: own CD only, <=7 days, no self-void, and idempotent clientRequestId", () => {
    const all = listEmployeesForUser(GOM_USER);
    const cd1 = all.find((e) => Boolean(e.cdCode) && e.teamCode === "T1")!;
    const cd2 = all.find(
      (e) => Boolean(e.cdCode) && e.teamCode === "T1" && e.id !== cd1.id
    )!;

    const caddieUser: SessionUser = {
      id: "usr-cd-1",
      email: "cd1@edpcaddie.vn",
      fullName: cd1.fullName,
      roles: ["caddy_employee"],
      primaryRole: "caddy_employee",
      scopedTeamIds: cd1.teamId ? [cd1.teamId] : [],
      employeeId: cd1.id,
      cdCode: cd1.cdCode,
      mode: "sandbox",
    };

    const today = getTodayIsoVietnam();
    const sixDaysAgo = addDaysIso(today, -6);
    const eightDaysAgo = addDaysIso(today, -8);
    const tomorrow = addDaysIso(today, 1);

    expect(canSignSelfFee(caddieUser)).toBe(true);
    expect(canExportFeeWorkbook(caddieUser)).toBe(false);

    // Self-sign today & 6 days ago succeeds
    const entry1 = signFeeForUser(caddieUser, {
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
      note: "Flight sáng",
      clientRequestId: "req-unique-001",
    });
    expect(entry1.feeValue).toBe(1);
    // Đợt 2: CD được phép tự hủy nhầm lượt chính mình ký trong vòng 10 phút
    expect(entry1.canVoid).toBe(true);

    // Duplicate clientRequestId is idempotent (returns same entry, no duplicate)
    const entry1Retry = signFeeForUser(caddieUser, {
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
      clientRequestId: "req-unique-001",
    });
    expect(entry1Retry.id).toBe(entry1.id);

    const entry2 = signFeeForUser(caddieUser, {
      feeDate: sixDaysAgo,
      feeCategory: "booking",
      holes: 27,
    });
    expect(entry2.feeValue).toBe(1.5);

    // Self-sign > 7 days ago or tomorrow is rejected
    expect(() =>
      signFeeForUser(caddieUser, {
        feeDate: eightDaysAgo,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/7 ngày/);
    expect(() =>
      signFeeForUser(caddieUser, {
        feeDate: tomorrow,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/tương lai/);

    // Cannot sign for another CD
    expect(() =>
      signFeeForUser(caddieUser, {
        employeeId: cd2.id,
        feeDate: today,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/FORBIDDEN/);

    // Cannot void entry recorded by someone else (Master/Supervisor/Assistant)
    const masterEntry = signFeeForUser(MASTER_USER, {
      employeeId: cd1.id,
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    expect(() =>
      voidFeeEntryForUser(caddieUser, {
        entryId: masterEntry.id,
        reason: "Thử hủy lượt quản lý ký hộ",
      })
    ).toThrow(/FORBIDDEN/);

    // CAN self-void own entry within 10 minutes
    const selfVoided = voidFeeEntryForUser(caddieUser, {
      entryId: entry1.id,
      reason: "Chọn nhầm số hố",
    });
    expect(selfVoided.isVoided).toBe(true);
  });

  it("blocks department_secretary from self-signing, signing others, or voiding while allowing full read & export", () => {
    const all = listEmployeesForUser(GOM_USER);
    const sampleCd = all.find((e) => Boolean(e.cdCode))!;
    const today = getTodayIsoVietnam();

    const secretaryWithCd: SessionUser = {
      id: "usr-sec-1",
      email: "thuky@edpcaddie.vn",
      fullName: "Phạm Thị Phương",
      roles: ["department_secretary"],
      primaryRole: "department_secretary",
      scopedTeamIds: [],
      employeeId: sampleCd.id,
      cdCode: sampleCd.cdCode,
      mode: "sandbox",
    };

    // Secretary CANNOT self-sign even with an employeeId & cdCode
    expect(canSignSelfFee(secretaryWithCd)).toBe(false);
    expect(canExportFeeWorkbook(secretaryWithCd)).toBe(true);
    expect(canManageFeePeriods(secretaryWithCd)).toBe(false);

    expect(() =>
      signFeeForUser(secretaryWithCd, {
        employeeId: sampleCd.id,
        feeDate: today,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/FORBIDDEN/);

    // Secretary CAN read whole department overview
    const signedByMaster = signFeeForUser(MASTER_USER, {
      employeeId: sampleCd.id,
      feeDate: today,
      feeCategory: "night",
      holes: 9,
    });
    const overview = getFeePeriodOverviewForUser(secretaryWithCd);
    expect(overview.totals.dailyEntries).toBe(1);
    expect(overview.totals.dailyFee).toBe(0.5);
    expect(overview.totals.nightEntries).toBe(1);
    // Đèn đêm & Booking luôn tính cố định 1 lượt (18h)/lần ký (kể cả chọn 9h/27h/36h)
    expect(overview.totals.nightFee).toBe(1);
    expect(overview.entries[0].canVoid).toBe(false);

    // Secretary CANNOT void
    expect(() =>
      voidFeeEntryForUser(secretaryWithCd, {
        entryId: signedByMaster.id,
        reason: "Thư ký thử hủy",
      })
    ).toThrow(/FORBIDDEN/);

    // Once department_secretary role is removed and replaced with caddy_employee, self-sign works
    const restoredCaddie: SessionUser = {
      ...secretaryWithCd,
      roles: ["caddy_employee"],
      primaryRole: "caddy_employee",
    };
    expect(canSignSelfFee(restoredCaddie)).toBe(true);
    const selfSigned = signFeeForUser(restoredCaddie, {
      feeDate: today,
      feeCategory: "daily",
      holes: 18,
    });
    expect(selfSigned.feeValue).toBe(1);
  });

  it("enforces Team Supervisor scope, Assistant self-only fee rules, Assistant team filter, Leaderboard RBAC, Period Lock, and mid-period CD code change", () => {
    const all = listEmployeesForUser(GOM_USER);
    const t1Emp = all.find((e) => e.teamCode === "T1" && Boolean(e.cdCode))!;
    const t2Emp = all.find(
      (e) => e.teamCode === "T2" && Boolean(e.cdCode) && Boolean(e.userId)
    )!;
    const t2OtherEmp = all.find(
      (e) =>
        e.teamCode === "T2" &&
        Boolean(e.cdCode) &&
        e.id !== t2Emp.id
    )!;

    // Appoint t2Emp (who belongs to T2) to caddy_assistant role
    updateUserAccountForAdmin(
      GOM_USER,
      t2Emp.userId!,
      { roles: ["caddy_employee", "caddy_assistant"] },
      "Bổ nhiệm Team Hỗ trợ test"
    );

    const assistantLinkedUser: SessionUser = {
      id: t2Emp.userId!,
      email: "assistant-t2@edpcaddie.vn",
      fullName: t2Emp.fullName,
      roles: ["caddy_employee", "caddy_assistant"],
      primaryRole: "caddy_assistant",
      scopedTeamIds: [],
      employeeId: t2Emp.id,
      cdCode: t2Emp.cdCode,
      mode: "sandbox",
    };

    const supT1: SessionUser = {
      id: "usr-sup-t1",
      email: "sup1@edpcaddie.vn",
      fullName: "Tổ trưởng Tổ 1",
      roles: ["caddy_supervisor"],
      primaryRole: "caddy_supervisor",
      scopedTeamIds: t1Emp.teamId ? [t1Emp.teamId] : [],
      primaryTeamId: t1Emp.teamId,
      employeeId: null,
      mode: "sandbox",
    };

    // Leaderboard visibility: Tổ trưởng trở lên thấy, Assistant / Thư ký / CD không thấy
    expect(canViewFeeLeaderboard(GOM_USER)).toBe(true);
    expect(canViewFeeLeaderboard(MASTER_USER)).toBe(true);
    expect(canViewFeeLeaderboard(supT1)).toBe(true);
    expect(canViewFeeLeaderboard(assistantLinkedUser)).toBe(false);
    expect(
      canViewFeeLeaderboard({
        roles: ["department_secretary"],
      })
    ).toBe(false);
    expect(
      canViewFeeLeaderboard({
        roles: ["caddy_trainer"],
      })
    ).toBe(false);

    // Supervisor T1 can sign for T1 (even older than 7 days in open period)
    const oldDate = "2026-12-02";
    const e1 = signFeeForUser(supT1, {
      employeeId: t1Emp.id,
      feeDate: oldDate,
      feeCategory: "daily",
      holes: 18,
    });
    // Same day second round -> sums cleanly to 1 + 0.5 = 1.5
    const e2 = signFeeForUser(supT1, {
      employeeId: t1Emp.id,
      feeDate: oldDate,
      feeCategory: "daily",
      holes: 9,
    });

    // Supervisor T1 CANNOT sign for T2
    expect(() =>
      signFeeForUser(supT1, {
        employeeId: t2Emp.id,
        feeDate: oldDate,
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/FORBIDDEN/);

    // Assistant (Team Hỗ trợ): self-only fee scope, cannot export, cannot proxy-sign others
    expect(getPermissionScope(assistantLinkedUser, "fee_records:read")).toBe("self");
    expect(canSignSelfFee(assistantLinkedUser)).toBe(true);
    expect(canExportFeeWorkbook(assistantLinkedUser)).toBe(false);

    expect(() =>
      signFeeForUser(assistantLinkedUser, {
        employeeId: t2OtherEmp.id,
        feeDate: getTodayIsoVietnam(),
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/FORBIDDEN/);

    expect(() =>
      signFeeForUser(ASSISTANT_USER, {
        employeeId: t2Emp.id,
        feeDate: oldDate,
        feeCategory: "booking",
        holes: 36,
      })
    ).toThrow(/FORBIDDEN/);

    // Assistant CAN self-sign own fee today and ONLY sees own fee entries & summary
    const today = getTodayIsoVietnam();
    const asstSelfEntry = signFeeForUser(assistantLinkedUser, {
      feeDate: today,
      feeCategory: "booking",
      holes: 18,
    });
    const asstOverview = getFeePeriodOverviewForUser(assistantLinkedUser);
    expect(asstOverview.byCaddie).toHaveLength(1);
    expect(asstOverview.byCaddie[0]?.employeeId).toBe(t2Emp.id);
    expect(asstOverview.byCaddie[0]?.dailyTotal).toBe(1);
    expect(asstOverview.entries.every((x) => x.employeeId === t2Emp.id)).toBe(true);

    // Assistant CANNOT void Supervisor's entry, CAN self-void own entry within 10 minutes
    expect(() =>
      voidFeeEntryForUser(assistantLinkedUser, {
        entryId: e1.id,
        reason: "Hỗ trợ thử hủy của Tổ trưởng",
      })
    ).toThrow(/FORBIDDEN/);

    // Filter by "Đội Caddie Assistant" (team-assistant) MUST include t2Emp (who is in T2 with caddy_assistant role)
    const assistantTeamOverview = getFeePeriodOverviewForUser(GOM_USER, {
      teamId: "team-assistant",
    });
    expect(
      assistantTeamOverview.byCaddie.some((r) => r.employeeId === t2Emp.id)
    ).toBe(true);
    expect(
      assistantTeamOverview.entries.some((e) => e.id === asstSelfEntry.id)
    ).toBe(true);

    const voidedAsst = voidFeeEntryForUser(assistantLinkedUser, {
      entryId: asstSelfEntry.id,
      reason: "Tự hủy nhầm lượt của bản thân",
    });
    expect(voidedAsst.isVoided).toBe(true);

    // Mid-period CD code change: fees stay aggregated under same employeeId
    updateEmployeeForUser(GOM_USER, t1Emp.id, { cdCode: "988" }, "Đổi số CD giữa kỳ");
    const overviewAfterCdChange = getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
    });
    const row = overviewAfterCdChange.byCaddie.find(
      (r) => r.employeeId === t1Emp.id
    )!;
    expect(row.cdCode).toBe("988");
    expect(row.dailyByDate[oldDate]).toBe(1.5);
    expect(row.dailyTotal).toBe(1.5);

    // Period lock blocks all signing and voiding
    const locked = setFeePeriodStatusForUser(MASTER_USER, {
      periodCode: "2026-12",
      status: "locked",
    });
    expect(locked.status).toBe("locked");

    expect(() =>
      signFeeForUser(GOM_USER, {
        employeeId: t1Emp.id,
        feeDate: "2026-12-10",
        feeCategory: "daily",
        holes: 18,
      })
    ).toThrow(/khóa chốt/);

    expect(() =>
      voidFeeEntryForUser(GOM_USER, {
        entryId: e2.id,
        reason: "Thử hủy trong kỳ đã khóa",
      })
    ).toThrow(/khóa chốt/);

    // Unlocking requires a reason >= 3 chars
    expect(() =>
      setFeePeriodStatusForUser(GOM_USER, {
        periodCode: "2026-12",
        status: "open",
        reason: "",
      })
    ).toThrow(/lý do/);

    const unlocked = setFeePeriodStatusForUser(GOM_USER, {
      periodCode: "2026-12",
      status: "open",
      reason: "Bổ sung lượt đèn đêm ngày 24",
    });
    expect(unlocked.status).toBe("open");
  });

  it("exports an ExcelJS 3-sheet workbook matching the exact Dragon Golf Links template", async () => {
    const all = listEmployeesForUser(GOM_USER);
    const cd = all.find((e) => e.teamCode === "T1" && Boolean(e.cdCode))!;

    signFeeForUser(GOM_USER, {
      employeeId: cd.id,
      feeDate: "2026-11-26",
      feeCategory: "daily",
      holes: 18,
    });
    signFeeForUser(GOM_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-05",
      feeCategory: "daily",
      holes: 27,
    });
    signFeeForUser(GOM_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-10",
      feeCategory: "booking",
      holes: 36,
    });
    signFeeForUser(GOM_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-20",
      feeCategory: "night",
      holes: 9,
    });
    // Đồng thời đánh dấu cả Booking + Đèn đêm (18 hố = 1 fee)
    signFeeForUser(GOM_USER, {
      employeeId: cd.id,
      feeDate: "2026-12-21",
      feeCategory: "booking_night",
      holes: 18,
    });

    const overview = getFeePeriodOverviewForUser(GOM_USER, {
      periodCode: "2026-12",
      includeVoided: false,
    });
    const syntheticSecretaryRow = {
      employeeId: "emp-synthetic-secretary",
      employeeCode: "GF000126",
      fullName: "Phạm Thị Phương (Thư ký)",
      cdCode: "35",
      teamId: null,
      teamCode: null,
      teamName: null,
      gender: "Nữ",
      positionCode: "SECRETARY",
      positionName: "Thư ký Bộ phận",
      contractType: "full_time" as const,
      dailyByDate: { "2026-12-05": 1 },
      dailyTotal: 1,
      bookingByDate: { "2026-12-10": 1 },
      bookingTotal: 1,
      nightByDate: { "2026-12-20": 1 },
      nightTotal: 1,
      grandTotal: 1,
      totalHoles: 18,
      entryCount: 1,
    };
    const overviewWithSecretary = {
      ...overview,
      byCaddie: [syntheticSecretaryRow, ...overview.byCaddie],
    };
    const exportByCaddie = overviewWithSecretary.byCaddie.filter(
      (r) => r.positionCode !== "SECRETARY"
    );
    const buffer = await buildFeePeriodWorkbook(overviewWithSecretary);

    const parsed = new ExcelJS.Workbook();
    await parsed.xlsx.load(buffer as unknown as ArrayBuffer);

    expect(parsed.worksheets.map((ws) => ws.name)).toEqual([
      "FEE HÀNG NGÀY",
      "FEE BOOKING",
      "FEE ĐÈN ĐÊM",
    ]);

    const dailySheet = parsed.getWorksheet("FEE HÀNG NGÀY")!;
    const bookingSheet = parsed.getWorksheet("FEE BOOKING")!;
    const nightSheet = parsed.getWorksheet("FEE ĐÈN ĐÊM")!;

    // Row 1 title
    expect(dailySheet.getCell("A1").value).toBe("TỔNG FEE HÀNG NGÀY THÁNG 12/2026");
    expect(bookingSheet.getCell("A1").value).toBe("TỔNG FEE BOOKING THÁNG 12/2026");
    expect(nightSheet.getCell("A1").value).toBe("TỔNG FEE ĐÈN ĐÊM THÁNG 12/2026");

    // Frozen panes (7 left cols, 2 top rows)
    expect(dailySheet.views[0]).toMatchObject({
      state: "frozen",
      xSplit: 7,
      ySplit: 2,
    });

    // Headers: 7 base cols + 30 date cols (26..30, 1..25) => TỔNG at col 38, CA LV at col 39
    expect(dailySheet.getRow(2).getCell(8).value).toBe(26);
    expect(dailySheet.getRow(2).getCell(13).value).toBe(1);
    expect(dailySheet.getRow(2).getCell(37).value).toBe(25);
    expect(dailySheet.getRow(2).getCell(38).value).toBe("TỔNG");
    expect(dailySheet.getRow(2).getCell(39).value).toBe("CA LV");

    // FEE BOOKING has extra column "off t5" at col 40
    expect(bookingSheet.getRow(2).getCell(40).value).toBe("off t5");

    // Find our caddie's row and verify live SUM formula + yellow fill + values
    const rowIdx =
      exportByCaddie.findIndex((r) => r.employeeId === cd.id) + 3;
    expect(rowIdx).toBeGreaterThanOrEqual(3);

    // Secretary rows (even with active fees) must be completely excluded from all 3 sheets
    for (const ws of [dailySheet, bookingSheet, nightSheet]) {
      let foundSecretary = false;
      ws.eachRow((row, rowNumber) => {
        if (
          rowNumber >= 3 &&
          row.getCell(2).value === syntheticSecretaryRow.employeeCode
        ) {
          foundSecretary = true;
        }
      });
      expect(foundSecretary).toBe(false);
    }

    // Sheet 1 (FEE HÀNG NGÀY) = tổng fee trong ngày (1 + 1.5 + 2 + 0.5 + 1 = 6)
    const dailyTotalCell = dailySheet.getRow(rowIdx).getCell(38);
    expect(dailyTotalCell.value).toMatchObject({
      formula: `SUM(H${rowIdx}:AK${rowIdx})`,
      result: 6,
    });
    expect(
      (dailyTotalCell.fill as ExcelJS.FillPattern | undefined)?.fgColor?.argb
    ).toBe("FFFFFF00");
    // ExcelJS omits built-in default "General" numFmt (id 0) on readback as undefined
    expect([undefined, "General"]).toContain(dailyTotalCell.numFmt);

    // Đợt 3: Cột CA LV (col 39 = AM) tự điền công thức COUNT(...) & hàng TỔNG CỘNG dùng SUBTOTAL(9,...)
    const dailyCaLvCell = dailySheet.getRow(rowIdx).getCell(39);
    expect(dailyCaLvCell.value).toMatchObject({
      formula: `COUNT(H${rowIdx}:AK${rowIdx})`,
    });
    expect(dailyCaLvCell.numFmt).toBe("0");
    const lastDataRow = exportByCaddie.length + 2;
    const footerRowNum = lastDataRow + 2;
    expect(dailySheet.getRow(footerRowNum).getCell(39).value).toMatchObject({
      formula: `SUBTOTAL(9,AM3:AM${lastDataRow})`,
    });

    // Không có bất kỳ merged cell nào để Excel sort & filter cột Số CD mượt mà
    expect(dailySheet.hasMerges).toBe(false);
    expect(bookingSheet.hasMerges).toBe(false);
    expect(nightSheet.hasMerges).toBe(false);

    // Cột E (Số CD) lưu dạng số để Excel sort theo số học 01, 02...140
    if (cd.cdCode && /^\d+$/.test(cd.cdCode)) {
      expect(typeof dailySheet.getRow(rowIdx).getCell(5).value).toBe("number");
    }

    // Verify dailySheet includes booking (10/12 -> col 22), night (20/12 -> col 32), and booking_night (21/12 -> col 33)
    expect(dailySheet.getRow(rowIdx).getCell(22).value).toBe(2);
    expect([undefined, "General"]).toContain(dailySheet.getRow(rowIdx).getCell(22).numFmt);
    expect(dailySheet.getRow(rowIdx).getCell(32).value).toBe(0.5);
    expect([undefined, "General"]).toContain(dailySheet.getRow(rowIdx).getCell(32).numFmt);
    expect(dailySheet.getRow(rowIdx).getCell(33).value).toBe(1);
    expect([undefined, "General"]).toContain(dailySheet.getRow(footerRowNum).getCell(22).numFmt);
    expect([undefined, "General"]).toContain(dailySheet.getRow(footerRowNum).getCell(38).numFmt);

    // Sheet 2 (FEE BOOKING) & Sheet 3 (FEE ĐÈN ĐÊM): mỗi lần ký luôn tính cố định = 1 lượt (18h)
    // Booking: 10/12 (36h -> 1) + 21/12 (18h -> 1) => tổng = 2
    const bookingTotalCell = bookingSheet.getRow(rowIdx).getCell(38);
    expect(bookingTotalCell.value).toMatchObject({ result: 2 });
    expect(bookingSheet.getRow(rowIdx).getCell(8).value).toBeNull();
    expect(bookingSheet.getRow(rowIdx).getCell(22).value).toBe(1);
    expect([undefined, "General"]).toContain(bookingSheet.getRow(rowIdx).getCell(22).numFmt);
    expect(bookingSheet.getRow(rowIdx).getCell(33).value).toBe(1);

    // Đèn đêm: 20/12 (9h -> 1) + 21/12 (18h -> 1) => tổng = 2
    const nightTotalCell = nightSheet.getRow(rowIdx).getCell(38);
    expect(nightTotalCell.value).toMatchObject({ result: 2 });
    expect(nightSheet.getRow(rowIdx).getCell(32).value).toBe(1);
    expect(nightSheet.getRow(rowIdx).getCell(33).value).toBe(1);
  });
});
