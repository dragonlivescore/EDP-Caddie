import { beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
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

  it("exports users workbook without any password column or value", () => {
    const users = listUsersForAdmin(ADMIN_USER);
    const employees = getRawEmployeesSnapshotForValidation();
    const { teams } = getOrgMetadata();

    const buf = buildUsersExportWorkbook({ users, employees, teams });
    const wb = XLSX.read(buf, { type: "buffer" });
    expect(wb.SheetNames).toContain("TaiKhoanHeThong");

    const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets["TaiKhoanHeThong"], {
      header: 1,
    });
    const header = rows[0].map((h) => String(h).toLowerCase());
    expect(header.some((h) => h.includes("mật khẩu") && !h.includes("đổi mk"))).toBe(false);
    expect(JSON.stringify(rows)).not.toContain("Demo@123");
    expect(rows.length).toBe(users.length + 1);
  });

  it("builds template workbook with DanhSachTaiKhoan and HuongDan sheets", () => {
    const { teams } = getOrgMetadata();
    const buf = buildUsersImportTemplateWorkbook(teams);
    const wb = XLSX.read(buf, { type: "buffer" });
    expect(wb.SheetNames).toContain("DanhSachTaiKhoan");
    expect(wb.SheetNames).toContain("HuongDan");
  });

  it("validates import rows, blocks caddy_master from importing system_admin, and strips passwords in preview", () => {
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
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DanhSachTaiKhoan");
    const buf = Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));

    const preview = parseAndValidateUsersExcel(buf, {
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
