import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import {
  buildUsersExportWorkbook,
  filterUsersForExport,
} from "@/lib/excel/users-excel";
import { getTodayIsoLocal } from "@/lib/utils";
import { canManageUserAccounts } from "@/lib/rbac/permissions";

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;

  if (!canManageUserAccounts(auth.session)) {
    return NextResponse.json(
      { error: "Chỉ System Admin hoặc Caddie Master mới có quyền xuất danh sách tài khoản." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const role = searchParams.get("role") || undefined;
    const status = searchParams.get("status") || undefined;
    const teamId = searchParams.get("teamId") || undefined;
    const search = searchParams.get("search") || undefined;

    const repo = getDataRepository();
    const [allUsers, employees, { teams }] = await Promise.all([
      repo.listUsersForAdmin(auth.session),
      repo.getRawEmployeesSnapshotForValidation(),
      repo.getOrgMetadata(),
    ]);

    const filteredUsers = filterUsersForExport({
      users: allUsers,
      employees,
      filters: { role, status, teamId, search },
    });

    const buffer = await buildUsersExportWorkbook({
      users: filteredUsers,
      employees,
      teams,
    });

    try {
      await repo.appendAuditLog({
        actor: auth.session,
        action: "ADMIN_EXPORT_USERS",
        entityType: "user",
        entityId: "export",
        oldData: null,
        newData: {
          exportedCount: filteredUsers.length,
          totalCount: allUsers.length,
          filters: {
            role: role || "all",
            status: status || "all",
            teamId: teamId || "all",
            hasSearch: Boolean(search),
          },
        },
        reason: `Xuất danh sách ${filteredUsers.length} tài khoản ra file Excel (.xlsx)`,
      });
    } catch (auditErr) {
      console.warn("[users/export] Audit log failed:", auditErr);
    }

    const fileName = `EDP_Caddie_TaiKhoan_${getTodayIsoLocal()}.xlsx`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Xuất file thất bại.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
