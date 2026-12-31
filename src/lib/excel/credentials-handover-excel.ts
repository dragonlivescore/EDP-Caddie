import type { CredentialHandoverRow } from "@/lib/data/account-admin-service";
import {
  resolveExcelJsWorkbookCtor,
  workbookToUint8Array,
} from "@/lib/excel/exceljs-helpers";

export function sanitizeSpreadsheetCell(value: unknown): string {
  const s = value == null ? "" : String(value);
  if (!s) return "";
  if (/^\s*[=+\-@\t\r\n]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

/**
 * Tạo file Excel (.xlsx) bàn giao mật khẩu tạm 1 lần (an toàn dùng ở cả client lẫn server).
 * Cột mật khẩu được ghi rõ kiểu chuỗi thuần (numFmt: "@") KHÔNG thêm dấu nháy đơn để giữ nguyên ký tự '@', '+', '-', '='.
 * Không lưu file này trên máy chủ.
 */
export async function buildCredentialsHandoverWorkbook(
  rows: CredentialHandoverRow[]
): Promise<Uint8Array> {
  const Workbook = await resolveExcelJsWorkbookCtor();
  const wb = new Workbook();
  const ws = wb.addWorksheet("BanGiaoMatKhau");

  ws.addRow([
    "CẢNH BÁO BẢO MẬT: Tài liệu chứa mật khẩu tạm thời dùng 1 lần. Vui lòng bàn giao riêng cho từng nhân sự, yêu cầu đổi mật khẩu ngay khi đăng nhập và xóa file sau khi hoàn tất.",
  ]);
  ws.mergeCells("A1:H1");
  ws.addRow([]);
  ws.addRow([
    "STT",
    "Email đăng nhập",
    "Mã NV (MSNV)",
    "Mã số CD",
    "Họ và tên",
    "Mật khẩu tạm (1 lần)",
    "Bắt buộc đổi MK",
    "Ghi chú",
  ]);

  rows.forEach((row, idx) => {
    const addedRow = ws.addRow([
      idx + 1,
      sanitizeSpreadsheetCell(row.email),
      sanitizeSpreadsheetCell(row.employeeCode || ""),
      sanitizeSpreadsheetCell(row.cdCode || ""),
      sanitizeSpreadsheetCell(row.fullName),
      String(row.temporaryPassword ?? ""),
      row.mustChangePassword ? "Có" : "Không",
      row.mustChangePassword
        ? "Hệ thống yêu cầu đổi mật khẩu ngay lần đăng nhập tới"
        : "Khuyến nghị đổi mật khẩu sau khi nhận bàn giao",
    ]);
    // Ghi nguyên văn mật khẩu dạng text thuần (ExcelJS lưu chuỗi literal, không biến thành công thức)
    const passwordCell = addedRow.getCell(6);
    passwordCell.value = String(row.temporaryPassword ?? "");
    passwordCell.numFmt = "@";
  });

  const colWidths = [6, 28, 14, 12, 26, 22, 16, 42];
  colWidths.forEach((width, idx) => {
    ws.getColumn(idx + 1).width = width;
  });

  return workbookToUint8Array(wb);
}
