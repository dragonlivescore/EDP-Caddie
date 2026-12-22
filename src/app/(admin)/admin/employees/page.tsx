import { requireAdminSession } from "@/lib/auth/session";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { getDataRepository } from "@/lib/data/provider";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import {
  canCreateEmployee,
  canManageAssessmentCycles,
  canManageNewCaddieAssessments,
  getPermissionScope,
  hasPermission,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { EmployeeDirectoryClient } from "@/components/admin/EmployeeDirectoryClient";
import { ProfileChangeRequestsPanel } from "@/components/admin/ProfileChangeRequestsPanel";

export const dynamic = "force-dynamic";

export default async function AdminEmployeesPage() {
  const session = await requireAdminSession();
  const repo = getDataRepository();
  const edpEnabled = isEdpModulesEnabled();
  const canBulkTransfer = getPermissionScope(session, "employees:write") === "all";
  const canManagePeriodic = canManageAssessmentCycles(session);
  const canManageNewCaddie = canManageNewCaddieAssessments(session);
  const canBulkAssignCycle = edpEnabled && (canManagePeriodic || canManageNewCaddie);
  const canReviewProfileRequests = hasPermission(session, "employees:write");

  const [employees, { teams, positions }, cycles, profileRequests] =
    await Promise.all([
      repo.listEmployeesForUser(session),
      repo.getOrgMetadata(),
      canBulkAssignCycle
        ? getAssessmentRepository().listCyclesForUser(session)
        : Promise.resolve([]),
      canReviewProfileRequests
        ? repo.listProfileChangeRequestsForUser(session)
        : Promise.resolve([]),
    ]);

  const assignableCycles = cycles
    .filter((c) => {
      if (c.status === "locked") return false;
      if (c.cycleType === "new_caddie_onboarding") return canManageNewCaddie;
      return canManagePeriodic;
    })
    .map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      cycleType: c.cycleType,
      status: c.status,
    }));

  const canCreate = canCreateEmployee(session);
  const canImportExport = hasPermission(session, "employees:import_export");
  const canSeeTotalScore =
    edpEnabled && hasPermission(session, "assessment_total_score:read");

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Quản trị Nhân sự Bộ phận Caddie
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
          Danh bạ Caddie ({employees.filter((e) => Boolean(e.cdCode)).length} CD)
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Quản lý hồ sơ theo Mã số CD · Vai trò:{" "}
          <strong>{ROLE_META[session.primaryRole].label}</strong>.
        </p>
      </div>

      {canReviewProfileRequests && (
        <ProfileChangeRequestsPanel initialRequests={profileRequests} />
      )}

      <EmployeeDirectoryClient
        initialEmployees={employees}
        teams={teams}
        positions={positions}
        canCreate={canCreate}
        canImportExport={canImportExport}
        canSeeTotalScore={canSeeTotalScore}
        canBulkTransfer={canBulkTransfer}
        canBulkAssignCycle={canBulkAssignCycle}
        assignableCycles={assignableCycles}
      />
    </div>
  );
}
