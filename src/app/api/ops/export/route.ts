import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { buildOpsStatisticsWorkbook } from "@/lib/excel/ops-excel";
import { hasPermission } from "@/lib/rbac/permissions";

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  if (!hasPermission(session, "ops_records:read")) {
    return NextResponse.json(
      { error: "Bạn không có quyền xuất báo cáo thống kê Phạt, Nghỉ, Đổi ca." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const repo = getDataRepository();
  const stats = await repo.getOpsStatisticsForUser(session, {
    month: searchParams.get("month") || undefined,
    fromDate: searchParams.get("fromDate") || undefined,
    toDate: searchParams.get("toDate") || undefined,
    teamId: searchParams.get("teamId") || undefined,
    employeeId:
      session.primaryRole === "caddy_employee"
        ? session.employeeId || undefined
        : searchParams.get("employeeId") || undefined,
    search: searchParams.get("search") || undefined,
  });

  const buffer = await buildOpsStatisticsWorkbook(stats);

  await repo.appendAuditLog({
    actor: session,
    action: "EXPORT_EXCEL_OPS",
    entityType: "ops_statistics",
    entityId: `${stats.fromDate}_${stats.toDate}`,
    newData: {
      fromDate: stats.fromDate,
      toDate: stats.toDate,
      caddiesCount: stats.byCaddie.length,
      penaltyCount: stats.totals.penaltyCount,
      totalPenaltyDays: stats.totals.totalPenaltyDays,
      leaveCount: stats.totals.leaveCount,
      shiftSwapCount: stats.totals.shiftSwapCount,
      guestRequestedChangeCount: stats.totals.guestRequestedChangeCount,
      selfRequestedChangeCount: stats.totals.selfRequestedChangeCount,
    },
    reason: `Xuất Excel thống kê Phạt – Xin nghỉ – Đổi ca – Đổi CD (${stats.fromDate} → ${stats.toDate})`,
  });

  const safeFrom = stats.fromDate.replace(/[^A-Za-z0-9._-]/g, "");
  const safeTo = stats.toDate.replace(/[^A-Za-z0-9._-]/g, "");
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="EDP_ThongKe_Phat_Nghi_DoiCa_${safeFrom}_den_${safeTo}.xlsx"`,
    },
  });
}
