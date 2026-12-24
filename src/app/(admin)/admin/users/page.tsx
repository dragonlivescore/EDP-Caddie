import { requireAdminSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import {
  canManageSupportTeam,
  canManageUserAccounts,
  canManageUserRoles,
  hasPermission,
} from "@/lib/rbac/permissions";
import { UserRolesClient } from "@/components/admin/UserRolesClient";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const session = await requireAdminSession();
  const canManageRoles = canManageUserRoles(session);
  const canManageAccounts = canManageUserAccounts(session);
  const canManageSupportOnly = !canManageRoles && canManageSupportTeam(session);
  const canView =
    canManageRoles || canManageSupportOnly || hasPermission(session, "audit_logs:read");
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
  const employeeMetaById: Record<
    string,
    {
      id: string;
      employeeCode: string;
      cdCode: string | null;
      fullName: string;
      teamId: string | null;
      employmentStatus: string;
      userId: string | null;
    }
  > = {};
  const unlinkedEmployees: Array<{
    id: string;
    employeeCode: string;
    cdCode: string | null;
    fullName: string;
    teamId: string | null;
  }> = [];

  for (const emp of employees) {
    if (emp.cdCode) {
      employeeCdById[emp.id] = emp.cdCode;
    }
    employeeTeamById[emp.id] = emp.teamId;
    employeeMetaById[emp.id] = {
      id: emp.id,
      employeeCode: emp.employeeCode,
      cdCode: emp.cdCode,
      fullName: emp.fullName,
      teamId: emp.teamId,
      employmentStatus: emp.employmentStatus,
      userId: emp.userId,
    };
    if (!emp.userId && emp.employmentStatus !== "resigned") {
      unlinkedEmployees.push({
        id: emp.id,
        employeeCode: emp.employeeCode,
        cdCode: emp.cdCode,
        fullName: emp.fullName,
        teamId: emp.teamId,
      });
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Quản trị Hệ thống
        </p>
        <h1 className="text-2xl font-bold text-[#13221d] mt-0.5">
          {canManageSupportOnly ? "Bổ nhiệm Team Hỗ trợ" : "Tài khoản & Phân quyền"}
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          {canManageSupportOnly
            ? "Bổ nhiệm hoặc gỡ quyền Team Hỗ trợ (Caddie Assistant) cho nhân sự thuộc tổ phụ trách. Mọi thay đổi được ghi nhận đầy đủ vào Audit Log."
            : "Quản lý danh sách tài khoản, đa vai trò, phạm vi tổ chính / trực hộ, reset mật khẩu bảo mật (chỉ ghi đè — không đọc mật khẩu cũ), nhập/xuất Excel và kiểm tra đồng bộ nhân sự."}
        </p>
      </div>

      <UserRolesClient
        users={users}
        teams={teams}
        employeeCdById={employeeCdById}
        employeeTeamById={employeeTeamById}
        employeeMetaById={employeeMetaById}
        unlinkedEmployees={unlinkedEmployees}
        canManageRoles={canManageRoles}
        canManageAccounts={canManageAccounts}
        canManageSupportOnly={canManageSupportOnly}
        isSystemAdmin={session.roles.includes("system_admin")}
        currentUserId={session.id}
        isSandboxMode={session.mode === "sandbox"}
      />
    </div>
  );
}
