import type { CredentialHandoverRow } from "@/lib/data/account-admin-service";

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
 * Cột mật khẩu được ghi rõ kiểu text thuần (t: "s", z: "@") KHÔNG thêm dấu nháy đơn để giữ nguyên ký tự '@', '+', '-', '='.
 * Không lưu file này trên máy chủ.
 */
export async function buildCredentialsHandoverWorkbook(
  rows: CredentialHandoverRow[]
): Promise<Uint8Array> {
  const XLSX = await import("xlsx");
  const sheetRows: Array<Array<string | number>> = [
    [
      "CẢNH BÁO BẢO MẬT: Tài liệu chứa mật khẩu tạm thời dùng 1 lần. Vui lòng bàn giao riêng cho từng nhân sự, yêu cầu đổi mật khẩu ngay khi đăng nhập và xóa file sau khi hoàn tất.",
    ],
    [],
    [
      "STT",
      "Email đăng nhập",
      "Mã NV (MSNV)",
      "Mã số CD",
      "Họ và tên",
      "Mật khẩu tạm (1 lần)",
      "Bắt buộc đổi MK",
      "Ghi chú",
    ],
  ];

  rows.forEach((row, idx) => {
    sheetRows.push([
      idx + 1,
      sanitizeSpreadsheetCell(row.email),
      sanitizeSpreadsheetCell(row.employeeCode || ""),
      sanitizeSpreadsheetCell(row.cdCode || ""),
      sanitizeSpreadsheetCell(row.fullName),
      "", // ghi đè bằng text cell nguyên bản phía dưới
      row.mustChangePassword ? "Có" : "Không",
      row.mustChangePassword
        ? "Hệ thống yêu cầu đổi mật khẩu ngay lần đăng nhập tới"
        : "Khuyến nghị đổi mật khẩu sau khi nhận bàn giao",
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  // Ghi nguyên văn mật khẩu dạng string literal (không biến thành công thức và không thêm ký tự ')
  rows.forEach((row, idx) => {
    const addr = XLSX.utils.encode_cell({ r: idx + 3, c: 5 });
    ws[addr] = { t: "s", v: row.temporaryPassword, z: "@" };
  });

  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];
  ws["!cols"] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 14 },
    { wch: 12 },
    { wch: 26 },
    { wch: 22 },
    { wch: 16 },
    { wch: 42 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "BanGiaoMatKhau");
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Uint8Array(out);
}
