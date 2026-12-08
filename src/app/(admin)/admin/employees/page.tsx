import { requireAdminSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import {
  canCreateEmployee,
  hasPermission,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { EmployeeDirectoryClient } from "@/components/admin/EmployeeDirectoryClient";

export const dynamic = "force-dynamic";

export default async function AdminEmployeesPage() {
  const session = await requireAdminSession();
  const repo = getDataRepository();
  const [employees, { teams, positions }] = await Promise.all([
    repo.listEmployeesForUser(session),
    repo.getOrgMetadata(),
  ]);

  const canCreate = canCreateEmployee(session);
  const canImportExport = hasPermission(session, "employees:import_export");
  const canSeeTotalScore = hasPermission(
    session,
    "assessment_total_score:read"
  );

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Quản trị Nhân sự Nội bộ · Hợp nhất HR
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
          Danh bạ CD ({employees.filter((e) => Boolean(e.cdCode)).length} CD)
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Mã số CD hiển thị nổi bật trước Họ tên (định dạng 03, 78, 212) · Vai trò:{" "}
          <strong>{ROLE_META[session.primaryRole].label}</strong>.
        </p>
      </div>

      <EmployeeDirectoryClient
        initialEmployees={employees}
        teams={teams}
        positions={positions}
        canCreate={canCreate}
        canImportExport={canImportExport}
        canSeeTotalScore={canSeeTotalScore}
      />
    </div>
  );
}
