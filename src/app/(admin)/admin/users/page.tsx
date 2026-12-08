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
  const [users, { teams }] = await Promise.all([
    repo.listUsersForAdmin(session),
    repo.getOrgMetadata(),
  ]);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Quản trị Phân quyền RBAC / RLS
        </p>
        <h1 className="text-2xl font-bold text-[#13221d] mt-0.5">
          Quản lý Tài khoản &amp; 7 Vai trò
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Mọi thay đổi vai trò, phạm vi Tổ hoặc trạng thái khóa tài khoản đều được ghi vào Nhật ký Kiểm toán (Audit Log).
        </p>
      </div>

      <UserRolesClient
        users={users}
        teams={teams}
        canManage={canManage}
        isSandboxMode={session.mode === "sandbox"}
      />
    </div>
  );
}
