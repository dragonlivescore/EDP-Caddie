import Link from "next/link";
import { ArrowLeft, Clock } from "lucide-react";
import { requirePermissionSession } from "@/lib/auth/session";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { getCurrentMonthlyPeriodKey } from "@/lib/assessments/monthly-period";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { getDataRepository } from "@/lib/data/provider";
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
import { SelfAssessmentBanner } from "@/components/portal/SelfAssessmentBanner";

export const dynamic = "force-dynamic";

export default async function AdminAssessmentsPage() {
  const session = await requirePermissionSession("assessments:read");
  if (!isEdpModulesEnabled()) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#dce9e1] p-8 text-center space-y-3 shadow-xs">
        <Clock className="w-10 h-10 text-[#08634e] mx-auto" />
        <h1 className="text-lg font-bold text-[#15342d]">
          Phân hệ Đánh giá &amp; Phát triển đang tạm ẩn
        </h1>
        <p className="text-xs sm:text-sm text-[#536d64]">
          Hệ thống hiện ưu tiên vận hành Ký fee, Hồ sơ nhân sự và Phạt – Nghỉ – Đổi ca. Phân hệ Đánh giá Năng lực sẽ được mở lại ở giai đoạn sau.
        </p>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-bold px-4 py-2.5 rounded-xl bg-[#08634e] text-white hover:bg-[#0f4c3a] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Tổng quan
        </Link>
      </div>
    );
  }
  const assessmentRepo = getAssessmentRepository();
  const dataRepo = getDataRepository();
  const currentMonthlyPeriodKey = getCurrentMonthlyPeriodKey();

  // Tự động khởi tạo kỳ đánh giá hàng tháng hiện tại (26 tháng trước → 25 tháng sau) cho quản lý
  const isEmployeeOnly =
    session.roles.length > 0 &&
    session.roles.every((r) => r === "caddy_employee");
  let initialMonthlyCycle = null;
  if (!isEmployeeOnly) {
    try {
      initialMonthlyCycle = await assessmentRepo.ensureMonthlyCycleForUser(
        session,
        currentMonthlyPeriodKey
      );
    } catch {
      // Fallback sang danh sách kỳ sẵn có nếu không tạo được tự động
    }
  }

  const [cycles, frameworks, { teams }, myAssessments] = await Promise.all([
    assessmentRepo.listCyclesForUser(session),
    assessmentRepo.listFrameworksForUser(session),
    dataRepo.getOrgMetadata(),
    session.employeeId
      ? assessmentRepo.listMyAssessmentsForUser(session)
      : Promise.resolve([]),
  ]);
  const selectedCycleId =
    initialMonthlyCycle?.id ||
    cycles.find((c) => c.cycleType === "monthly")?.id ||
    cycles[0]?.id ||
    "";
  const canCalibrate = canCalibrateAssessments(session);
  const [assignments, calibration] = selectedCycleId
    ? await Promise.all([
        assessmentRepo.listAssignmentsForCycle(session, selectedCycleId),
        canCalibrate
          ? assessmentRepo.getCalibrationOverviewForUser(session, selectedCycleId)
          : Promise.resolve(null),
      ])
    : [[], null];

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Quản trị Đánh giá Năng lực
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
          Đánh giá Hàng tháng (26 → 25) &amp; Đánh giá Định kỳ / CD Mới
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Vai trò: <strong>{ROLE_META[session.primaryRole].label}</strong> · Đánh giá tháng tự động (6 nhóm) quyết định số sao hồ sơ Caddie; đối chiếu trực tiếp Phạt, Nghỉ, Đổi ca, Đổi CD.
        </p>
      </div>

      {myAssessments.length > 0 && (
        <SelfAssessmentBanner items={myAssessments} />
      )}

      <AssessmentsHubClient
        initialCycles={cycles}
        initialSelectedCycleId={selectedCycleId}
        initialMonthlyPeriodKey={initialMonthlyCycle?.periodKey || currentMonthlyPeriodKey}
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
