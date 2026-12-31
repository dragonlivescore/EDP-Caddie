import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import {
  isOle2Buffer,
  isZipBuffer,
  LEGACY_XLS_ERROR_MESSAGE,
} from "@/lib/excel/exceljs-helpers";
import {
  buildMonthlyAssessmentTemplateWorkbook,
  getMonthlyExcelFileName,
  parseMonthlyAssessmentExcel,
} from "@/lib/excel/monthly-assessment-excel";
import { hasPermission } from "@/lib/rbac/permissions";

const MAX_EXCEL_BYTES = 5 * 1024 * 1024; // 5MB

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!hasPermission(session, "assessments:read")) {
    return NextResponse.json(
      { error: "Bạn không có quyền tải file mẫu đánh giá." },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId") || undefined;

    const repo = getAssessmentRepository();
    const { cycle, assignments } = await repo.getCycleWithAssignmentsForUser(
      session,
      id,
      { teamId }
    );

    if (!cycle) {
      return NextResponse.json(
        { error: "Không tìm thấy kỳ đánh giá." },
        { status: 404 }
      );
    }
    if (cycle.cycleType !== "monthly") {
      return NextResponse.json(
        { error: "File mẫu Excel đánh giá nhanh chỉ áp dụng cho kỳ Đánh giá Hàng tháng." },
        { status: 400 }
      );
    }

    // Người có quyền chấm chỉ tải đúng danh sách mình được phép chấm (loại tự chấm & tổ trực hộ)
    const canEval = hasPermission(session, "assessments:evaluate");
    const exportList = canEval
      ? assignments.filter((a) => a.canEditManager)
      : assignments.filter(
          (a) => !(session.employeeId && a.employeeId === session.employeeId)
        );
    const teamCode =
      teamId && teamId !== "all" ? exportList[0]?.teamCode ?? null : null;

    const buffer = await buildMonthlyAssessmentTemplateWorkbook({
      cycle,
      assignments: exportList,
    });
    const filename = getMonthlyExcelFileName(cycle, teamCode);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!hasPermission(session, "assessments:evaluate")) {
    return NextResponse.json(
      { error: "Bạn không có quyền nhập điểm đánh giá hàng loạt." },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const formData = await request.formData();
    const file = formData.get("file");
    const mode = String(formData.get("mode") || "preview");
    const submitRaw = String(formData.get("submit") ?? "true");
    const submit = submitRaw !== "false";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file Excel (.xlsx) cần tải lên." },
        { status: 400 }
      );
    }
    if (file.size === 0) {
      return NextResponse.json(
        { error: "File Excel rỗng." },
        { status: 400 }
      );
    }
    if (file.size > MAX_EXCEL_BYTES) {
      return NextResponse.json(
        { error: "Dung lượng file Excel vượt quá giới hạn 5MB." },
        { status: 400 }
      );
    }
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".xls")) {
      return NextResponse.json(
        { error: LEGACY_XLS_ERROR_MESSAGE },
        { status: 400 }
      );
    }
    if (!lowerName.endsWith(".xlsx")) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ định dạng file Excel (.xlsx)." },
        { status: 400 }
      );
    }

    const repo = getAssessmentRepository();
    const buffer = Buffer.from(await file.arrayBuffer());
    if (isOle2Buffer(buffer)) {
      return NextResponse.json(
        { error: LEGACY_XLS_ERROR_MESSAGE },
        { status: 400 }
      );
    }
    if (!isZipBuffer(buffer)) {
      return NextResponse.json(
        { error: "Nội dung tệp không phải file Excel (.xlsx) hợp lệ." },
        { status: 400 }
      );
    }

    // Nhánh import dùng 1 lần tải snapshot duy nhất (an toàn dưới trần 50 subrequests Cloudflare Workers)
    if (mode === "import") {
      let importResult;
      try {
        importResult = await repo.importMonthlyExcelForUser(session, id, {
          buffer,
          submit,
        });
      } catch (parseErr) {
        return NextResponse.json(
          {
            error:
              parseErr instanceof Error
                ? parseErr.message
                : "Không thể đọc nội dung file Excel.",
          },
          { status: 400 }
        );
      }

      if (!importResult.ok) {
        return NextResponse.json(
          {
            error: importResult.error,
            preview: importResult.preview,
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        data: {
          mode: "import",
          savedCount: importResult.savedCount,
          skippedEmptyCount: importResult.skippedEmptyCount,
          assignments: importResult.assignments,
        },
      });
    }

    const { cycle, assignments } = await repo.getCycleWithAssignmentsForUser(
      session,
      id
    );
    if (!cycle) {
      return NextResponse.json(
        { error: "Không tìm thấy kỳ đánh giá." },
        { status: 404 }
      );
    }
    if (cycle.cycleType !== "monthly") {
      return NextResponse.json(
        { error: "Nhập Excel đánh giá nhanh chỉ áp dụng cho kỳ Đánh giá Hàng tháng." },
        { status: 400 }
      );
    }
    if (cycle.status === "published" || cycle.status === "locked") {
      return NextResponse.json(
        { error: "Kỳ đánh giá tháng đã công bố hoặc đã khóa, không thể nhập Excel." },
        { status: 400 }
      );
    }

    let preview;
    try {
      preview = await parseMonthlyAssessmentExcel(buffer, assignments);
    } catch (parseErr) {
      return NextResponse.json(
        {
          error:
            parseErr instanceof Error
              ? parseErr.message
              : "Không thể đọc nội dung file Excel.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      data: {
        mode: "preview",
        preview: {
          totalDataRows: preview.totalDataRows,
          validCount: preview.validCount,
          skippedEmptyCount: preview.skippedEmptyCount,
          errorCount: preview.errorCount,
          rows: preview.rows.map((r) => ({
            rowNumber: r.rowNumber,
            cdCode: r.cdCode,
            employeeCode: r.employeeCode,
            employeeName: r.employeeName,
            teamName: r.teamName,
            contractLabel: r.contractLabel,
            status: r.status,
            errors: r.errors,
            scores: r.scores,
            bonusAwarded: r.bonusAwarded,
            bonusNote: r.bonusNote,
            generalComment: r.generalComment,
            previewScore: r.previewScore,
          })),
          validItems: preview.errorCount === 0 ? preview.validItems : [],
        },
      },
    });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
