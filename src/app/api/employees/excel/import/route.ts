import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import {
  parseAndValidateEmployeeExcel,
  parseAndValidateHireDateExcel,
} from "@/lib/excel/employees-excel";
import { hasPermission } from "@/lib/rbac/permissions";

const MAX_EXCEL_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB

function isSupportedSpreadsheetBytes(buffer: Buffer, fileName: string): boolean {
  if (buffer.length === 0) return false;
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv")) {
    // Reject binary control bytes in CSV
    const sampleLen = Math.min(buffer.length, 512);
    for (let i = 0; i < sampleLen; i += 1) {
      if (buffer[i] === 0x00) return false;
    }
    return true;
  }
  if (buffer.length < 4) return false;
  // ZIP (.xlsx): 50 4B 03 04 or OLE2 (.xls): D0 CF 11 E0
  const isZip =
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
    (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08);
  const isOle2 =
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0;
  return isZip || isOle2;
}

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  if (!hasPermission(session, "employees:import_export")) {
    return NextResponse.json(
      { error: "Bạn không có quyền Import Excel danh sách nhân sự." },
      { status: 403 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const action = String(formData.get("action") || "preview");
    const rawMode = String(formData.get("mode") || "insert_only");
    const mode =
      rawMode === "hire_date_sync"
        ? "hire_date_sync"
        : rawMode === "upsert"
          ? "upsert"
          : "insert_only";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp Excel (.xlsx hoặc .csv)." },
        { status: 400 }
      );
    }

    if (file.size <= 0) {
      return NextResponse.json(
        { error: "Tệp Excel trống, vui lòng kiểm tra lại." },
        { status: 400 }
      );
    }
    if (file.size > MAX_EXCEL_IMPORT_BYTES) {
      return NextResponse.json(
        { error: "Dung lượng tệp vượt quá giới hạn 5 MB." },
        { status: 400 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (!isSupportedSpreadsheetBytes(buffer, file.name || "")) {
      return NextResponse.json(
        {
          error:
            "Định dạng tệp không hợp lệ. Vui lòng tải lên tệp Excel (.xlsx/.xls) hoặc .csv chuẩn.",
        },
        { status: 400 }
      );
    }
    const repo = getDataRepository();
    const [existing, { teams, positions }] = await Promise.all([
      repo.getRawEmployeesSnapshotForValidation(),
      repo.getOrgMetadata(),
    ]);

    if (mode === "hire_date_sync") {
      const hirePreview = parseAndValidateHireDateExcel(buffer, existing);
      if (action === "preview") {
        return NextResponse.json({ data: hirePreview, mode });
      }
      const updates = hirePreview.rows
        .filter(
          (r) =>
            r.status === "valid_update" &&
            r.matchedEmployeeId &&
            r.hireDateParsed
        )
        .map((r) => ({
          employeeId: r.matchedEmployeeId as string,
          hireDate: r.hireDateParsed as string,
        }));
      if (updates.length === 0) {
        return NextResponse.json(
          {
            error:
              "Không có dòng nào cần cập nhật Ngày vào làm (hãy kiểm tra lại cột 'Ngày vào làm' hoặc các dòng lỗi).",
            data: hirePreview,
          },
          { status: 400 }
        );
      }
      const summary = await repo.bulkSyncHireDatesForUser(
        session,
        updates,
        `Quét Excel (${hirePreview.sheetName ?? "sheet"}) cập nhật Ngày vào làm`
      );
      return NextResponse.json({
        ok: true,
        mode,
        summary: {
          ...summary,
          notFound: hirePreview.notFoundCount,
          errors: hirePreview.errorCount,
        },
        preview: hirePreview,
      });
    }

    const preview = parseAndValidateEmployeeExcel(
      buffer,
      existing,
      teams,
      positions
    );

    if (action === "preview") {
      return NextResponse.json({ data: preview });
    }

    if (preview.errorCount > 0) {
      return NextResponse.json(
        {
          error: `File có ${preview.errorCount} dòng lỗi. Vui lòng sửa toàn bộ lỗi trước khi nhập.`,
          data: preview,
        },
        { status: 400 }
      );
    }

    const rowsToCommit = preview.rows
      .filter((r) => {
        if (!r.parsed) return false;
        if (mode === "insert_only" && r.status === "valid_update") return false;
        return true;
      })
      .map((r) => r.parsed!);

    if (rowsToCommit.length === 0) {
      return NextResponse.json(
        {
          error:
            mode === "insert_only"
              ? "Không có dòng thêm mới hợp lệ (các mã nhân viên đều đã tồn tại — hãy chọn chế độ Cập nhật trùng mã nếu muốn ghi đè thông tin)."
              : "Không có dòng dữ liệu hợp lệ nào trong file.",
        },
        { status: 400 }
      );
    }

    const summary = await repo.bulkImportEmployeesForUser(
      session,
      rowsToCommit,
      mode
    );
    return NextResponse.json({
      ok: true,
      summary,
      preview,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xử lý file Excel" },
      { status: 400 }
    );
  }
}
