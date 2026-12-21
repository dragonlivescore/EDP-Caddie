import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import {
  parseAndValidateEmployeeExcel,
  parseAndValidateHireDateExcel,
} from "@/lib/excel/employees-excel";
import { hasPermission } from "@/lib/rbac/permissions";

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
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

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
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
