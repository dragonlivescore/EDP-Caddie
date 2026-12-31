import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  addAoaWorksheet,
  loadExcelJsWorkbook,
  workbookToBuffer,
  worksheetToMatrix,
} from "@/lib/excel/exceljs-helpers";
import {
  buildUsersExportWorkbook,
  buildUsersImportTemplateWorkbook,
  parseAndValidateUsersExcel,
  stripPasswordsFromPreview,
} from "@/lib/excel/users-excel";
import { sanitizeSpreadsheetCell } from "@/lib/excel/credentials-handover-excel";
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

describe("Phase 10 Part 3: Users Excel Export/Template/Import & Formula Safety", () => {
  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  it("sanitizes spreadsheet formula injection characters", () => {
    expect(sanitizeSpreadsheetCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell("+1+1")).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell("-5")).toBe("'-5");
    expect(sanitizeSpreadsheetCell("@cmd")).toBe("'@cmd");
    expect(sanitizeSpreadsheetCell("Nguyễn Văn A")).toBe("Nguyễn Văn A");
  });

  it("exports users workbook without any password column or value", async () => {
    const users = listUsersForAdmin(ADMIN_USER);
    const employees = getRawEmployeesSnapshotForValidation();
    const { teams } = getOrgMetadata();

    const buf = await buildUsersExportWorkbook({ users, employees, teams });
    const wb = await loadExcelJsWorkbook(buf);
    expect(wb.worksheets.map((ws) => ws.name)).toContain("TaiKhoanHeThong");

    const rows = worksheetToMatrix(wb.getWorksheet("TaiKhoanHeThong")!);
    const header = rows[0].map((h) => String(h).toLowerCase());
    expect(header.some((h) => h.includes("mật khẩu") && !h.includes("đổi mk"))).toBe(false);
    expect(JSON.stringify(rows)).not.toContain("Demo@123");
    expect(rows.length).toBe(users.length + 1);
  });

  it("builds template workbook with DanhSachTaiKhoan and HuongDan sheets", async () => {
    const { teams } = getOrgMetadata();
    const buf = await buildUsersImportTemplateWorkbook(teams);
    const wb = await loadExcelJsWorkbook(buf);
    const names = wb.worksheets.map((ws) => ws.name);
    expect(names).toContain("DanhSachTaiKhoan");
    expect(names).toContain("HuongDan");
  });

  it("validates import rows, blocks caddy_master from importing system_admin, and strips passwords in preview", async () => {
    const existingUsers = listUsersForAdmin(ADMIN_USER);
    const employees = getRawEmployeesSnapshotForValidation();
    const { teams } = getOrgMetadata();

    const aoa = [
      [
        "Email (*)",
        "Họ và tên (*)",
        "Mã NV (MSNV)",
        "Mã số CD",
        "Vai trò (*)",
        "Tổ phụ trách (T1..T4)",
        "Trạng thái (active/locked)",
        "Mật khẩu khởi tạo",
      ],
      ["new.valid@edpcaddie.vn", "Người Mới", "", "", "caddy_employee", "", "active", "Dragon@2026"],
      ["bad-email", "Sai Email", "", "", "caddy_employee", "", "active", ""],
      ["escalate@edpcaddie.vn", "Leo Thang", "", "", "system_admin", "", "active", ""],
    ];
    const wb = new ExcelJS.Workbook();
    addAoaWorksheet(wb, "DanhSachTaiKhoan", aoa);
    const buf = await workbookToBuffer(wb);

    const preview = await parseAndValidateUsersExcel(buf, {
      existingUsers,
      employees,
      teams,
      actor: MASTER_USER,
    });

    expect(preview.validInsertCount).toBe(1);
    expect(preview.errorCount).toBe(2);
    expect(preview.rows[2].errors.join(" ")).toMatch(/system_admin/i);

    const safePreview = stripPasswordsFromPreview(preview);
    expect(JSON.stringify(safePreview)).not.toContain("Dragon@2026");
  });
});
