import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getFeeExportFileName } from "@/lib/excel/fees-excel-builder";
import { getFeeRepository } from "@/lib/fees/provider";
import { canExportFeeWorkbook } from "@/lib/rbac/permissions";

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  if (!canExportFeeWorkbook(session)) {
    return NextResponse.json(
      { error: "Bạn không có quyền xuất file Excel bảng tổng hợp Ký fee." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const periodCode = searchParams.get("periodCode") || undefined;
    const teamId = searchParams.get("teamId") || undefined;
    const format = searchParams.get("format");

    const repo = getFeeRepository();
    const overview = await repo.getFeePeriodOverviewForUser(session, {
      periodCode,
      teamId,
      includeVoided: false,
    });
    const exportByCaddie = overview.byCaddie.filter(
      (row) => row.positionCode !== "SECRETARY"
    );

    const fileName = getFeeExportFileName(overview.periodCode);

    // Chế độ JSON nhẹ cho Client-side ExcelJS: tránh quá tải CPU/RAM trên Cloudflare Workers (Error 1102)
    if (format === "json") {
      await repo.recordFeeExportAudit(session, {
        periodCode: overview.periodCode,
        teamId: teamId ?? null,
        rowCount: exportByCaddie.length,
      });

      return NextResponse.json(
        {
          data: {
            fileName,
            overview: {
              periodCode: overview.periodCode,
              dates: overview.dates,
              byCaddie: exportByCaddie,
            },
          },
        },
        {
          status: 200,
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const { buildFeePeriodWorkbook } = await import("@/lib/excel/fees-excel");
    const buffer = await buildFeePeriodWorkbook({
      ...overview,
      byCaddie: exportByCaddie,
    });

    await repo.recordFeeExportAudit(session, {
      periodCode: overview.periodCode,
      teamId: teamId ?? null,
      rowCount: exportByCaddie.length,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể xuất file Excel Ký fee";
    const status = msg.startsWith("FORBIDDEN") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
