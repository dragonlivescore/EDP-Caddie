import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildCredentialsHandoverWorkbook,
} from "@/lib/excel/credentials-handover-excel";
import {
  dateToIsoUtc,
  excelSerialToIsoDate,
  LEGACY_XLS_ERROR_MESSAGE,
  loadExcelJsWorkbook,
  parseCsvToMatrix,
  validateZipStructure,
  workbookToBuffer,
  worksheetToMatrix,
} from "@/lib/excel/exceljs-helpers";
import {
  EXCEL_TEMPLATE_HEADERS,
  parseAndValidateEmployeeExcel,
  parseAndValidateHireDateExcel,
} from "@/lib/excel/employees-excel";
import { parseMonthlyAssessmentExcel } from "@/lib/excel/monthly-assessment-excel";
import { parseAndValidateUsersExcel } from "@/lib/excel/users-excel";
import {
  ensureMonthlyCycleForUser,
  listAssignmentsForCycle,
} from "@/lib/assessments/repository";
import {
  getOrgMetadata,
  getRawEmployeesSnapshotForValidation,
  listUsersForAdmin,
  resetSandboxDatabase,
} from "@/lib/data/repository";
import type { SessionUser } from "@/types/domain";

const ADMIN_USER: SessionUser = {
  id: "usr-admin",
  email: "admin@edpcaddie.vn",
  fullName: "Hoàng Phi Hùng",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  primaryTeamId: null,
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
  primaryTeamId: null,
  employeeId: "emp-cm-1",
  mode: "sandbox",
};

describe("P1-3: ExcelJS consolidation edge cases, security & legacy .xls rejection", () => {
  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  it("converts Excel 1900 serial dates accurately, rounds OOXML 23:59:59.999Z, and rejects fake 1900-02-29", () => {
    expect(excelSerialToIsoDate(1)).toBe("1900-01-01");
    expect(excelSerialToIsoDate(59)).toBe("1900-02-28");
    expect(excelSerialToIsoDate(60)).toBeNull();
    expect(excelSerialToIsoDate(61)).toBe("1900-03-01");
    expect(excelSerialToIsoDate(45366)).toBe("2024-03-15");
    expect(excelSerialToIsoDate(0)).toBeNull();
    expect(excelSerialToIsoDate(-5)).toBeNull();

    // OOXML floating-point rounding drift (23:59:59.999Z -> next day 00:00:00Z)
    expect(dateToIsoUtc(new Date("2024-03-14T23:59:59.999Z"))).toBe("2024-03-15");
    expect(dateToIsoUtc(new Date("2024-03-15T14:30:00.000Z"))).toBe("2024-03-15");
  });

  it("builds credentials handover .xlsx preserving leading formula characters verbatim as text", async () => {
    const bytes = await buildCredentialsHandoverWorkbook([
      {
        userId: "u1",
        email: "cd01@dgl.vn",
        employeeCode: "CD01",
        cdCode: "01",
        fullName: "=FormulaName",
        temporaryPassword: "=@+-Pass123!",
        mustChangePassword: true,
      },
    ]);
    const wb = await loadExcelJsWorkbook(bytes);
    const ws = wb.getWorksheet("BanGiaoMatKhau")!;
    expect(ws).toBeTruthy();

    const row4 = ws.getRow(4);
    expect(row4.getCell(5).value).toBe("'=FormulaName");
    expect(row4.getCell(6).value).toBe("=@+-Pass123!");
    expect(row4.getCell(6).numFmt).toBe("@");
  });

  it("parses UTF-8 BOM CSV (comma, VN Excel semicolon + sep=;, escaped quotes, embedded newlines) & hire-date CSV", async () => {
    const { teams, positions } = getOrgMetadata();
    const existing = getRawEmployeesSnapshotForValidation();
    const csvComma = [
      `\uFEFF${EXCEL_TEMPLATE_HEADERS.join(",")}`,
      '305,"Nguyễn Thị ""Lan"" Anh",CD305,2025-02-10,T1,Full-time,A,CADDIE_A,active,"Tiếng Việt, Tiếng Anh","Vui vẻ,\nChu đáo",Nữ,1998-06-15,0909305305',
    ].join("\r\n");

    const matrix = parseCsvToMatrix(Buffer.from(csvComma, "utf8"));
    expect(matrix).toHaveLength(2);
    expect(matrix[1]?.[1]).toBe('Nguyễn Thị "Lan" Anh');
    expect(matrix[1]?.[9]).toBe("Tiếng Việt, Tiếng Anh");

    const preview = await parseAndValidateEmployeeExcel(
      Buffer.from(csvComma, "utf8"),
      existing,
      teams,
      positions
    );
    expect(preview.errorCount).toBe(0);
    expect(preview.validInsertCount).toBe(1);
    expect(preview.rows[0]?.cdCode).toBe("305");
    expect(preview.rows[0]?.parsed?.languages).toHaveLength(2);
    expect(preview.rows[0]?.parsed?.hireDate).toBe("2025-02-10");

    // VN Excel semicolon CSV with sep=; header & unquoted embedded quote inside a name
    const target = existing.find((e) => e.cdCode && e.employmentStatus !== "resigned")!;
    const vnCsv = [
      "sep=;",
      "MSNV;SỐ CD;HỌ VÀ TÊN;Ngày vào làm",
      `${target.employeeCode};${target.cdCode};Nguyễn "A" Test;18/04/2023`,
    ].join("\r\n");

    const hdPreview = await parseAndValidateHireDateExcel(
      Buffer.from(vnCsv, "utf8"),
      existing
    );
    expect(hdPreview.sheetName).toBe("CSV");
    expect(hdPreview.errorCount).toBe(0);
    expect(hdPreview.rows[0]?.hireDateParsed).toBe("2023-04-18");
  });

  it("skips merged slave cells so merged banners do not fool header detection, and handles leading blank rows & zero-padded numFmt", async () => {
    const { teams, positions } = getOrgMetadata();
    const existing = getRawEmployeesSnapshotForValidation();
    const target = existing.find((e) => e.cdCode && e.employmentStatus !== "resigned")!;

    // 1. Merged banner containing keywords must NOT duplicate across columns or fool header detection
    const hdWb = new ExcelJS.Workbook();
    const hdWs = hdWb.addWorksheet("HR");
    hdWs.addRow(["BẢNG CẬP NHẬT NGÀY VÀO LÀM — HỌ VÀ TÊN — MSNV"]);
    hdWs.mergeCells("A1:D1");
    hdWs.addRow(["MSNV", "SỐ CD", "HỌ VÀ TÊN", "Ngày vào làm"]);
    const dRow = hdWs.addRow([
      target.employeeCode,
      target.cdCode,
      target.fullName,
      new Date(Date.UTC(2023, 8, 25)),
    ]);
    dRow.getCell(4).numFmt = "dd/mm/yyyy";

    const hdBuf = await workbookToBuffer(hdWb);
    const loadedHd = await loadExcelJsWorkbook(hdBuf);
    const hdMatrix = worksheetToMatrix(loadedHd.getWorksheet("HR")!);
    expect(hdMatrix[0]).toEqual(["BẢNG CẬP NHẬT NGÀY VÀO LÀM — HỌ VÀ TÊN — MSNV"]);

    const hdPreview = await parseAndValidateHireDateExcel(hdBuf, existing);
    expect(hdPreview.headerRowNumber).toBe(2);
    expect(hdPreview.errorCount).toBe(0);
    expect(hdPreview.rows[0]?.hireDateParsed).toBe("2023-09-25");

    // 2. Leading blank row + zero-padded phone number cell (numFmt: "0000000000")
    const empWb = new ExcelJS.Workbook();
    const empWs = empWb.addWorksheet("Sheet1");
    empWs.addRow([]); // row 1 blank
    empWs.addRow([...EXCEL_TEMPLATE_HEADERS]); // row 2 headers
    const empRow = empWs.addRow([
      "309",
      "Trần Minh Đức",
      "CD309",
      "2025-03-01",
      "T1",
      "Full-time",
      "B",
      "CADDIE_B",
      "active",
      "Tiếng Việt",
      "",
      "Nam",
      "1999-01-01",
      909123456,
    ]);
    empRow.getCell(14).numFmt = "0000000000";

    const empBuf = await workbookToBuffer(empWb);
    const empPreview = await parseAndValidateEmployeeExcel(
      empBuf,
      existing,
      teams,
      positions
    );
    expect(empPreview.errorCount).toBe(0);
    expect(empPreview.validInsertCount).toBe(1);
    expect(empPreview.rows[0]?.rowNumber).toBe(3);
    expect(empPreview.rows[0]?.parsed?.phone).toBe("0909123456");
  });

  it("reads falsy formula results (0 / false), formula errors, hyperlinks, richText, and blocks Date-coerced passwords", async () => {
    const existingUsers = listUsersForAdmin(ADMIN_USER);
    const employees = getRawEmployeesSnapshotForValidation();
    const { teams } = getOrgMetadata();

    const usersWb = new ExcelJS.Workbook();
    const usersWs = usersWb.addWorksheet("DanhSachTaiKhoan");
    usersWs.addRow([
      "Email (*)",
      "Họ và tên (*)",
      "Mã NV (MSNV)",
      "Mã số CD",
      "Vai trò (*)",
      "Tổ phụ trách (T1..T4)",
      "Trạng thái (active/locked)",
      "Mật khẩu khởi tạo",
    ]);

    // Row 2: hyperlinked email, richText fullName, formula returning false (must parse as locked, NOT active!)
    const r2 = usersWs.addRow([]);
    r2.getCell(1).value = {
      text: "hyperlink.locked@dgl.vn",
      hyperlink: "mailto:hyperlink.locked@dgl.vn",
    };
    r2.getCell(2).value = {
      richText: [{ text: "Nguyễn " }, { text: "Văn Khóa" }],
    };
    r2.getCell(5).value = "caddy_employee";
    r2.getCell(7).value = { formula: "1=2", result: false };

    // Row 3: password cell coerced to Date by Excel + formula error cell
    const r3 = usersWs.addRow([]);
    r3.getCell(1).value = "datepass.user@dgl.vn";
    r3.getCell(2).value = "Lê Date Pass";
    r3.getCell(3).value = { formula: "1/0", result: { error: "#DIV/0!" } };
    r3.getCell(5).value = "caddy_employee";
    r3.getCell(7).value = { formula: "0", result: 0 };
    r3.getCell(8).value = new Date(Date.UTC(2026, 4, 1));

    const usersBuf = await workbookToBuffer(usersWb);
    const usersPreview = await parseAndValidateUsersExcel(usersBuf, {
      existingUsers,
      employees,
      teams,
      actor: ADMIN_USER,
    });

    expect(usersPreview.rows[0]?.status).toBe("valid_insert");
    expect(usersPreview.rows[0]?.email).toBe("hyperlink.locked@dgl.vn");
    expect(usersPreview.rows[0]?.fullName).toBe("Nguyễn Văn Khóa");
    expect(usersPreview.rows[0]?.isActive).toBe(false);

    expect(usersPreview.rows[1]?.status).toBe("error");
    expect(usersPreview.rows[1]?.isActive).toBe(false);
    expect(usersPreview.rows[1]?.errors.join(" ")).toMatch(/kiểu Ngày|Text \(@\)/i);
  });

  it("preserves exact rowNumber across blank rows and catches formula=0 score in monthly assessment Excel", async () => {
    const cycle = ensureMonthlyCycleForUser(MASTER_USER, "2026-12");
    const assignments = listAssignmentsForCycle(MASTER_USER, cycle.id).filter(
      (a) => a.canEditManager
    );
    const cdA = assignments[0]!;
    const cdB = assignments[1]!;

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Đánh giá tháng");
    ws.addRow([
      "Số CD",
      "Mã NV",
      "Ý thức, thái độ (30%)",
      "Nghiệp vụ chuyên môn (30%)",
      "Kỹ năng giao tiếp (10%)",
      "Ngoại ngữ (10%)",
      "Kỷ luật (20%)",
      "Khen thưởng (+5%)",
      "Lý do khen thưởng",
    ]); // Row 1
    ws.addRow([]); // Row 2 blank
    ws.addRow([cdA.cdCode, cdA.employeeCode, 4, 4, 4, 4, 4, "Không", ""]); // Row 3 valid
    ws.addRow([]); // Row 4 blank
    const row5 = ws.addRow([cdB.cdCode, cdB.employeeCode, 0, 4, 4, 4, 4, "Không", ""]); // Row 5 formula=0
    row5.getCell(3).value = { formula: "2-2", result: 0 };

    const buf = await workbookToBuffer(wb);
    const preview = await parseMonthlyAssessmentExcel(buf, assignments);

    expect(preview.validCount).toBe(1);
    expect(preview.errorCount).toBe(1);
    expect(preview.rows[0]?.rowNumber).toBe(3);
    expect(preview.rows[1]?.rowNumber).toBe(5);
    expect(preview.rows[1]?.errors.join(" ")).toMatch(/số nguyên từ 1 đến 5/i);
  });

  it("rejects legacy OLE2 (.xls), corrupted ZIPs, binary CSVs, and forged ZIP bombs safely", async () => {
    const ole2Fake = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const { teams, positions } = getOrgMetadata();
    const employees = getRawEmployeesSnapshotForValidation();
    const existingUsers = listUsersForAdmin(ADMIN_USER);

    await expect(
      parseAndValidateEmployeeExcel(ole2Fake, employees, teams, positions)
    ).rejects.toThrow(LEGACY_XLS_ERROR_MESSAGE);

    await expect(
      parseAndValidateHireDateExcel(ole2Fake, employees)
    ).rejects.toThrow(LEGACY_XLS_ERROR_MESSAGE);

    await expect(
      parseAndValidateUsersExcel(ole2Fake, {
        existingUsers,
        employees,
        teams,
        actor: ADMIN_USER,
      })
    ).rejects.toThrow(LEGACY_XLS_ERROR_MESSAGE);

    await expect(
      parseMonthlyAssessmentExcel(ole2Fake, [])
    ).rejects.toThrow(LEGACY_XLS_ERROR_MESSAGE);

    // Plain text masquerading as .xlsx
    await expect(
      loadExcelJsWorkbook(Buffer.from("not a zip file", "utf8"))
    ).rejects.toThrow(/không phải file Excel/i);

    // Truncated ZIP starting with PK\x03\x04
    await expect(
      loadExcelJsWorkbook(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]))
    ).rejects.toThrow(/không phải file Excel|bị hỏng/i);

    // Binary null bytes masquerading as CSV
    expect(() =>
      parseCsvToMatrix(Buffer.from([0x41, 0x00, 0x42, 0x43]))
    ).toThrow(/không phải file Excel/i);

    // Forged ZIP Central Directory claiming 25 MB uncompressed entry (exceeds 20 MB single-entry limit)
    const forgedZip = Buffer.alloc(4 + 46 + 22);
    forgedZip[0] = 0x50;
    forgedZip[1] = 0x4b;
    forgedZip[2] = 0x03;
    forgedZip[3] = 0x04;
    // Central Directory header at offset 4
    forgedZip.writeUInt32LE(0x02014b50, 4);
    forgedZip.writeUInt32LE(1024, 4 + 20); // compressed = 1 KB
    forgedZip.writeUInt32LE(25 * 1024 * 1024, 4 + 24); // uncompressed = 25 MB
    // EOCD at offset 50
    forgedZip.writeUInt32LE(0x06054b50, 50);
    forgedZip.writeUInt16LE(1, 50 + 10); // 1 entry
    forgedZip.writeUInt32LE(46, 50 + 12); // CD size
    forgedZip.writeUInt32LE(4, 50 + 16); // CD offset
    expect(() => validateZipStructure(forgedZip)).toThrow(/20MB|an toàn/i);
  });
});
