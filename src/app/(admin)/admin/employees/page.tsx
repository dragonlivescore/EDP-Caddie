import { requireAdminSession } from "@/lib/auth/session";
import { getOrgMetadata, listEmployeesForUser } from "@/lib/data/repository";
import { hasPermission, ROLE_META } from "@/lib/rbac/permissions";
import { EmployeeDirectoryClient } from "@/components/admin/EmployeeDirectoryClient";

export const dynamic = "force-dynamic";

export default async function AdminEmployeesPage() {
  const session = await requireAdminSession();
  const employees = listEmployeesForUser(session);
  const { teams, positions } = getOrgMetadata();

  const canCreate =
    hasPermission(session, "employees:write") &&
    session.primaryRole !== "caddy_supervisor";
  const canImportExport = hasPermission(session, "employees:import_export");
  const canSeeTotalScore = hasPermission(
    session,
    "assessment_total_score:read"
  );

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Quản trị Nhân sự · Phase 1
        </p>
        <h1 className="text-2xl font-bold text-[#13221d] mt-0.5">
          Danh sách Hồ sơ Caddie ({employees.filter((e) => Boolean(e.bibNumber)).length} Caddie)
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Vai trò hiện tại: <strong>{ROLE_META[session.primaryRole].label}</strong> —{" "}
          {ROLE_META[session.primaryRole].canSeeTotalScoreNote}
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
