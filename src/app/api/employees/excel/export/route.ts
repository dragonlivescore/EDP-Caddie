import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { buildEmployeeExportWorkbook } from "@/lib/excel/employees-excel";
import { getTodayIsoLocal } from "@/lib/utils";
import { hasPermission } from "@/lib/rbac/permissions";

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  if (!hasPermission(session, "employees:read")) {
    return NextResponse.json(
      { error: "Bạn không có quyền xuất danh sách nhân sự." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const teamId = searchParams.get("teamId") || undefined;
  const idsParam = searchParams.get("ids") || "";
  const selectedIdSet = idsParam
    ? new Set(
        idsParam
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      )
    : null;

  const repo = getDataRepository();
  const visibleEmployees = await repo.listEmployeesForUser(session, { teamId });
  const employees = selectedIdSet
    ? visibleEmployees.filter((e) => selectedIdSet.has(e.id))
    : visibleEmployees;

  const includePii = hasPermission(session, "employee_pii:read");
  const includeTotalScore = hasPermission(
    session,
    "assessment_total_score:read"
  );

  const buffer = await buildEmployeeExportWorkbook(employees, {
    includePii,
    includeTotalScore,
  });

  await repo.appendAuditLog({
    actor: session,
    action: "EXPORT_EXCEL_EMPLOYEES",
    entityType: "employee",
    entityId: "export",
    newData: {
      exportedCount: employees.length,
      includePii,
      includeTotalScore,
      teamFilter: teamId ?? "all",
      selectedIdsCount: selectedIdSet ? selectedIdSet.size : null,
    },
    reason: selectedIdSet
      ? `Xuất danh sách ${employees.length} nhân sự đã chọn ra file Excel (.xlsx)`
      : "Xuất danh sách nhân sự ra file Excel (.xlsx)",
  });

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="EDP_Caddie_DanhSach_${getTodayIsoLocal()}.xlsx"`,
    },
  });
}
