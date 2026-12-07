import { requirePermissionSession } from "@/lib/auth/session";
import {
  getCalibrationOverviewForUser,
  listAssignmentsForCycle,
  listCyclesForUser,
  listFrameworksForUser,
} from "@/lib/assessments/repository";
import { getOrgMetadata } from "@/lib/data/repository";
import {
  canApproveFinalAssessment,
  canCalibrateAssessments,
  canManageAssessmentCycles,
  canManageFrameworks,
  canManageNewCaddieAssessments,
  canUnlockAssessmentCycle,
  hasPermission,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { AssessmentsHubClient } from "@/components/admin/AssessmentsHubClient";

export const dynamic = "force-dynamic";

export default async function AdminAssessmentsPage() {
  const session = await requirePermissionSession("assessments:read");
  const cycles = listCyclesForUser(session);
  const selectedCycleId = cycles[0]?.id || "";
  const assignments = selectedCycleId
    ? listAssignmentsForCycle(session, selectedCycleId)
    : [];
  const canCalibrate = canCalibrateAssessments(session);
  const calibration =
    selectedCycleId && canCalibrate
      ? getCalibrationOverviewForUser(session, selectedCycleId)
      : null;
  const frameworks = listFrameworksForUser(session);
  const { teams } = getOrgMetadata();

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          EDP Core · Phase 3
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
          Khung năng lực &amp; Kỳ Đánh giá 11 bước
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Vai trò: <strong>{ROLE_META[session.primaryRole].label}</strong> · Tự động liên kết dữ liệu Phạt (chính) & Nghỉ/Đổi ca (phụ) vào Nhóm C · CD Master & GOM cùng toàn quyền quản lý và phê duyệt chốt kỳ.
        </p>
      </div>

      <AssessmentsHubClient
        initialCycles={cycles}
        initialSelectedCycleId={selectedCycleId}
        initialAssignments={assignments}
        initialCalibration={calibration}
        initialFrameworks={frameworks}
        teams={teams}
        permissions={{
          canManageCycles: canManageAssessmentCycles(session),
          canManageNewCaddie: canManageNewCaddieAssessments(session),
          canCalibrate,
          canApproveFinal: canApproveFinalAssessment(session),
          canUnlock: canUnlockAssessmentCycle(session),
          canManageFrameworks: canManageFrameworks(session),
          canViewTotalScore: hasPermission(session, "assessment_total_score:read"),
        }}
      />
    </div>
  );
}
