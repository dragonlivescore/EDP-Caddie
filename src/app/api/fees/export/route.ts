import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { buildFeePeriodWorkbook } from "@/lib/excel/fees-excel";
import { getFeeRepository } from "@/lib/fees/provider";
import { canExportFeeWorkbook } from "@/lib/rbac/permissions";

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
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

    const repo = getFeeRepository();
    const overview = await repo.getFeePeriodOverviewForUser(session, {
      periodCode,
      teamId,
      includeVoided: false,
    });

    const buffer = await buildFeePeriodWorkbook(overview);

    await repo.recordFeeExportAudit(session, {
      periodCode: overview.periodCode,
      teamId: teamId ?? null,
      rowCount: overview.byCaddie.length,
    });

    const [yyyy, mm] = overview.periodCode.split("-");
    const fileName = `FEE_THANG_${mm ?? "01"}.${yyyy ?? "2026"}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể xuất file Excel Ký fee";
    const status = msg.startsWith("FORBIDDEN") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
