import { requireAdminSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { hasPermission } from "@/lib/rbac/permissions";
import { UserRolesClient } from "@/components/admin/UserRolesClient";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const session = await requireAdminSession();
  const canManage = hasPermission(session, "users:manage");
  const canView = canManage || hasPermission(session, "audit_logs:read");
  if (!canView) {
    redirect("/admin?denied=users");
  }

  const repo = getDataRepository();
  const [users, { teams }, employees] = await Promise.all([
    repo.listUsersForAdmin(session),
    repo.getOrgMetadata(),
    repo.listEmployeesForUser(session),
  ]);

  const employeeCdById: Record<string, string | null> = {};
  const employeeTeamById: Record<string, string | null> = {};
  for (const emp of employees) {
    if (emp.cdCode) {
      employeeCdById[emp.id] = emp.cdCode;
    }
    employeeTeamById[emp.id] = emp.teamId;
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Quản trị Tài khoản
        </p>
        <h1 className="text-2xl font-bold text-[#13221d] mt-0.5">
          Tài khoản &amp; Phân quyền
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Quản lý đa vai trò, phạm vi tổ chính / tổ trực hộ và trạng thái kích hoạt tài khoản.
        </p>
      </div>

      <UserRolesClient
        users={users}
        teams={teams}
        employeeCdById={employeeCdById}
        employeeTeamById={employeeTeamById}
        canManage={canManage}
        isSandboxMode={session.mode === "sandbox"}
      />
    </div>
  );
}
