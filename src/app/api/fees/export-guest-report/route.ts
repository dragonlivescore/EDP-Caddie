import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getFeeGuestReportFileName } from "@/lib/excel/fee-guest-report-builder";
import { getTodayIsoVietnam } from "@/lib/fees/period";
import { getFeeRepository } from "@/lib/fees/provider";
import { canExportFeeWorkbook } from "@/lib/rbac/permissions";

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!canExportFeeWorkbook(session)) {
    return NextResponse.json(
      { error: "Bạn không có quyền xuất Báo cáo khách hàng hàng ngày." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const today = getTodayIsoVietnam();
    const startDate = (searchParams.get("startDate") || today).trim();
    const endDate = (searchParams.get("endDate") || startDate).trim();
    const teamId = searchParams.get("teamId") || undefined;
    const format = searchParams.get("format");

    const repo = getFeeRepository();
    const rawReport = await repo.getDailyGuestReportForUser(session, {
      startDate,
      endDate,
      teamId,
    });
    const secretaryIds = new Set(
      rawReport.roster
        .filter((r) => r.positionCode === "SECRETARY")
        .map((r) => r.employeeId)
    );
    const report = {
      ...rawReport,
      roster: rawReport.roster.filter((r) => r.positionCode !== "SECRETARY"),
      entries: rawReport.entries.filter((e) => !secretaryIds.has(e.employeeId)),
    };

    const fileName = getFeeGuestReportFileName(
      report.startDate,
      report.endDate
    );

    const auditPeriodKey =
      report.startDate === report.endDate
        ? `guest-report:${report.startDate}`
        : `guest-report:${report.startDate}_${report.endDate}`;

    if (format === "json") {
      await repo.recordFeeExportAudit(session, {
        periodCode: auditPeriodKey,
        teamId: teamId ?? null,
        rowCount:
          report.startDate === report.endDate
            ? Math.max(report.roster.length, report.entries.length)
            : report.entries.length,
      });

      return NextResponse.json(
        {
          data: {
            fileName,
            report,
          },
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    const { buildFeeGuestReportWorkbookBytes } = await import(
      "@/lib/excel/fee-guest-report-builder"
    );
    const bytes = await buildFeeGuestReportWorkbookBytes(report);
    await repo.recordFeeExportAudit(session, {
      periodCode: auditPeriodKey,
      teamId: teamId ?? null,
      rowCount:
        report.startDate === report.endDate
          ? Math.max(report.roster.length, report.entries.length)
          : report.entries.length,
    });

    return new NextResponse(new Uint8Array(bytes), {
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
      err instanceof Error
        ? err.message
        : "Không thể xuất file Báo cáo khách hàng hàng ngày.";
    const status = msg.startsWith("FORBIDDEN") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
