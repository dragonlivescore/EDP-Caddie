import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import { loadSandboxDb, resetSandboxDatabase } from "@/lib/data/repository";
import {
  buildFeeGuestReportWorkbookBytes,
  getFeeGuestReportFileName,
} from "@/lib/excel/fee-guest-report-builder";
import {
  getDailyGuestReportForUser,
  signFeeForUser,
  validateGuestReportDateRange,
} from "@/lib/fees/repository";
import type { SessionUser } from "@/types/domain";

const ADMIN_USER: SessionUser = {
  id: "usr-admin",
  email: "admin@edpcaddie.vn",
  fullName: "Admin Hệ thống",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  employeeId: null,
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

describe("Daily Guest Report Excel Export (Báo cáo khách hàng hàng ngày)", () => {
  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  it("validates date ranges and rejects invalid or overly long ranges", () => {
    expect(validateGuestReportDateRange("2026-12-26", "2026-12-26")).toEqual({
      startDate: "2026-12-26",
      endDate: "2026-12-26",
    });
    expect(() =>
      validateGuestReportDateRange("2026-12-27", "2026-12-26")
    ).toThrow(/lớn hơn/);
    expect(() =>
      validateGuestReportDateRange("2026-02-30", "2026-03-01")
    ).toThrow(/không tồn tại/);
    expect(() =>
      validateGuestReportDateRange("2026-01-01", "2026-06-01")
    ).toThrow(/tối đa 93 ngày/);
  });

  it("exports single-day workbook matching template columns with guest, BDC, cart, and round tags", async () => {
    const db = loadSandboxDb();
    const caddie = db.employees.find(
      (e) => e.cdCode && e.employmentStatus !== "resigned"
    )!;

    // Sign 2 rounds on the same day for the same caddie
    signFeeForUser(MASTER_USER, {
      employeeId: caddie.id,
      feeDate: "2026-12-26",
      feeCategory: "daily",
      holes: 18,
      guestName: "Anh Minh",
      bdcLast4: "0429",
      cartNumber: "B12",
      note: "Flight sáng",
    });
    signFeeForUser(MASTER_USER, {
      employeeId: caddie.id,
      feeDate: "2026-12-26",
      feeCategory: "booking_night",
      holes: 18,
      guestName: "Mr. Kim",
      bdcLast4: "9988",
      cartNumber: "A05",
      note: null,
    });

    const report = getDailyGuestReportForUser(MASTER_USER, {
      startDate: "2026-12-26",
      endDate: "2026-12-26",
    });
    expect(report.entries).toHaveLength(2);
    expect(getFeeGuestReportFileName("2026-12-26", "2026-12-26")).toBe(
      "Bao_cao_khach_hang_26-12-2026.xlsx"
    );

    const bytes = await buildFeeGuestReportWorkbookBytes(report);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);

    const sheet = wb.getWorksheet("26-12-2026");
    expect(sheet).toBeDefined();
    expect(sheet!.hasMerges).toBe(false);

    // Exact 8 header columns
    const headerRow = sheet!.getRow(2);
    expect(headerRow.getCell(1).value).toBe("HỌ TÊN");
    expect(headerRow.getCell(2).value).toBe("SỐ CD");
    expect(headerRow.getCell(3).value).toBe("TÊN KHÁCH");
    expect(headerRow.getCell(4).value).toBe("SỐ ID");
    expect(headerRow.getCell(5).value).toBe("SỐ XE");
    expect(headerRow.getCell(6).value).toBe("SỐ HỐ");
    expect(headerRow.getCell(7).value).toBe("GHI CHÚ");
    expect(headerRow.getCell(8).value).toBe("KÝ TÊN");

    // Find the 2 rows belonging to our caddie
    const matchedRows: ExcelJS.Row[] = [];
    sheet!.eachRow((row, rowNumber) => {
      if (rowNumber >= 3 && row.getCell(1).value === caddie.fullName) {
        matchedRows.push(row);
      }
    });
    expect(matchedRows).toHaveLength(2);

    // Row 1: Anh Minh
    expect(matchedRows[0].getCell(3).value).toBe("Anh Minh");
    expect(matchedRows[0].getCell(4).value).toBe("0429");
    expect(matchedRows[0].getCell(5).value).toBe("B12");
    expect(matchedRows[0].getCell(6).value).toBe(18);
    expect(matchedRows[0].getCell(7).value).toBe("Flight sáng");
    expect(matchedRows[0].getCell(8).value).toBe("");

    // Row 2: Mr. Kim (2nd round + Booking + Fee đèn)
    expect(matchedRows[1].getCell(3).value).toBe("Mr. Kim");
    expect(matchedRows[1].getCell(4).value).toBe("9988");
    expect(matchedRows[1].getCell(5).value).toBe("A05");
    expect(matchedRows[1].getCell(6).value).toBe(18);
    expect(matchedRows[1].getCell(7).value).toBe("Fee 2 · Booking · Fee đèn");
    expect(matchedRows[1].getCell(8).value).toBe("");
  });

  it("exports multi-day range with NGÀY column and respects date bounds", async () => {
    const db = loadSandboxDb();
    const caddie = db.employees.find(
      (e) => e.cdCode && e.employmentStatus !== "resigned"
    )!;

    signFeeForUser(MASTER_USER, {
      employeeId: caddie.id,
      feeDate: "2026-12-24",
      feeCategory: "booking",
      holes: 18,
      guestName: "Khách 24",
      bdcLast4: "1111",
      cartNumber: "01",
    });
    signFeeForUser(MASTER_USER, {
      employeeId: caddie.id,
      feeDate: "2026-12-26",
      feeCategory: "night",
      holes: 9,
      guestName: "Khách 26",
      bdcLast4: "2222",
      cartNumber: "02",
    });

    const report = getDailyGuestReportForUser(MASTER_USER, {
      startDate: "2026-12-24",
      endDate: "2026-12-26",
    });
    expect(report.entries).toHaveLength(2);
    expect(getFeeGuestReportFileName("2026-12-24", "2026-12-26")).toBe(
      "Bao_cao_khach_hang_24-12-2026_den_26-12-2026.xlsx"
    );

    const bytes = await buildFeeGuestReportWorkbookBytes(report);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);

    const sheet = wb.getWorksheet("Báo cáo khách hàng");
    expect(sheet).toBeDefined();
    expect(sheet!.getRow(2).getCell(1).value).toBe("NGÀY");
    expect(sheet!.getRow(2).getCell(2).value).toBe("HỌ TÊN");
    expect(sheet!.getRow(2).getCell(8).value).toBe("GHI CHÚ");
    expect(sheet!.getRow(2).getCell(9).value).toBe("KÝ TÊN");
    expect(sheet!.getRow(3).getCell(1).value).toBe("24/12/2026");
    expect(sheet!.getRow(3).getCell(4).value).toBe("Khách 24");
    expect(sheet!.getRow(3).getCell(9).value).toBe("");
    expect(sheet!.getRow(4).getCell(1).value).toBe("26/12/2026");
    expect(sheet!.getRow(4).getCell(4).value).toBe("Khách 26");
    expect(sheet!.getRow(4).getCell(8).value).toBe("Fee đèn");
    expect(sheet!.getRow(4).getCell(9).value).toBe("");
  });

  it("excludes SECRETARY rows and their fee entries from single-day and multi-day guest reports", async () => {
    const db = loadSandboxDb();
    const secretaryPosition = db.positions.find((p) => p.code === "SECRETARY");
    const secretary = secretaryPosition
      ? db.employees.find(
          (e) =>
            e.positionId === secretaryPosition.id &&
            e.employmentStatus !== "resigned"
        )
      : undefined;
    const caddie = db.employees.find(
      (e) =>
        e.cdCode &&
        e.positionId !== secretaryPosition?.id &&
        e.employmentStatus !== "resigned"
    )!;
    const caddiePos = db.positions.find((p) => p.id === caddie.positionId);
    const caddieTeam = db.teams.find((t) => t.id === caddie.teamId);

    const syntheticSecretaryId = secretary?.id ?? "emp-synthetic-secretary";
    const syntheticSecretaryName = secretary?.fullName ?? "Thư Ký Test";

    const baseRoster = [
      {
        employeeId: syntheticSecretaryId,
        fullName: syntheticSecretaryName,
        cdCode: secretary?.cdCode ?? "35",
        employeeCode: secretary?.employeeCode ?? "GF000126",
        positionCode: "SECRETARY",
        teamCode: null,
      },
      {
        employeeId: caddie.id,
        fullName: caddie.fullName,
        cdCode: caddie.cdCode,
        employeeCode: caddie.employeeCode,
        positionCode: caddiePos?.code ?? "CADDIE",
        teamCode: caddieTeam?.code ?? null,
      },
    ];
    const baseEntries = [
      {
        id: "entry-sec-1",
        employeeId: syntheticSecretaryId,
        feeDate: "2026-12-26",
        feeCategory: "daily" as const,
        holes: 18 as const,
        feeValue: 1,
        guestName: "Khách Thư Ký",
        bdcLast4: "0001",
        cartNumber: "01",
        note: null,
        recordedByName: "Caddie Master",
        createdAt: "2026-12-26T08:00:00.000Z",
      },
      {
        id: "entry-cd-1",
        employeeId: caddie.id,
        feeDate: "2026-12-26",
        feeCategory: "daily" as const,
        holes: 18 as const,
        feeValue: 1,
        guestName: "Khách Caddie",
        bdcLast4: "0002",
        cartNumber: "02",
        note: null,
        recordedByName: "Caddie Master",
        createdAt: "2026-12-26T08:05:00.000Z",
      },
    ];

    // Single-day check
    const singleBytes = await buildFeeGuestReportWorkbookBytes({
      startDate: "2026-12-26",
      endDate: "2026-12-26",
      roster: baseRoster,
      entries: baseEntries,
    });
    const singleWb = new ExcelJS.Workbook();
    await singleWb.xlsx.load(Buffer.from(singleBytes) as unknown as ArrayBuffer);
    const singleSheet = singleWb.getWorksheet("26-12-2026")!;
    const singleNames: unknown[] = [];
    singleSheet.eachRow((row, rowNumber) => {
      if (rowNumber >= 3) singleNames.push(row.getCell(1).value);
    });
    expect(singleNames).toEqual([caddie.fullName]);

    // Multi-day check
    const multiBytes = await buildFeeGuestReportWorkbookBytes({
      startDate: "2026-12-25",
      endDate: "2026-12-26",
      roster: baseRoster,
      entries: baseEntries,
    });
    const multiWb = new ExcelJS.Workbook();
    await multiWb.xlsx.load(Buffer.from(multiBytes) as unknown as ArrayBuffer);
    const multiSheet = multiWb.getWorksheet("Báo cáo khách hàng")!;
    const multiNames: unknown[] = [];
    multiSheet.eachRow((row, rowNumber) => {
      if (rowNumber >= 3) multiNames.push(row.getCell(2).value);
    });
    expect(multiNames).toEqual([caddie.fullName]);
  });
});
