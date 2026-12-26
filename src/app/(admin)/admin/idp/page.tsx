import Link from "next/link";
import { ArrowLeft, Clock } from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { getDataRepository } from "@/lib/data/provider";
import { getIdpRepository } from "@/lib/idp/provider";
import {
  canApproveIdp,
  canManageCourses,
  canManageTrainingSessions,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { IdpTrainingHubClient } from "@/components/admin/IdpTrainingHubClient";

export const dynamic = "force-dynamic";

export default async function AdminIdpPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; focusEmployee?: string }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  if (!isEdpModulesEnabled()) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#dce9e1] p-8 text-center space-y-3 shadow-xs">
        <Clock className="w-10 h-10 text-[#08634e] mx-auto" />
        <h1 className="text-lg font-bold text-[#15342d]">
          Phân hệ Đánh giá &amp; Phát triển đang tạm ẩn
        </h1>
        <p className="text-xs sm:text-sm text-[#536d64]">
          Hệ thống hiện ưu tiên vận hành Ký fee, Hồ sơ nhân sự và Phạt – Nghỉ – Đổi ca. Phân hệ IDP &amp; Đào tạo sẽ được mở lại ở giai đoạn sau.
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
  const idpRepo = getIdpRepository();
  const dataRepo = getDataRepository();
  const assessmentRepo = getAssessmentRepository();

  const [
    idpHub,
    coursesData,
    trainingSessions,
    onboarding,
    employees,
    { teams },
    cycles,
    frameworks,
  ] = await Promise.all([
    idpRepo.listIdpHubForUser(session),
    idpRepo.listCoursesAndEnrollmentsForUser(session),
    idpRepo.listTrainingSessionsForUser(session),
    idpRepo.listOnboardingChecklistsForUser(session),
    dataRepo.listEmployeesForUser(session, { onlyCaddies: true }),
    dataRepo.getOrgMetadata(),
    assessmentRepo.listCyclesForUser(session),
    assessmentRepo.listFrameworksForUser(session),
  ]);

  const rawTab = params.tab;
  const initialTab: "sessions" | "courses" | "idp" | "onboarding" =
    rawTab === "courses" || rawTab === "idp" || rawTab === "onboarding"
      ? rawTab
      : "sessions";

  // Chọn đúng Khung 3 nhóm cốt lõi (bỏ Nhóm 4 & không lấy nhầm khung đánh giá tháng)
  const activeFramework =
    frameworks.find(
      (f) =>
        f.isActive &&
        f.frameworkScope !== "monthly" &&
        f.scoringMode !== "group_direct"
    ) ??
    frameworks.find((f) => f.isActive) ??
    frameworks[0] ??
    null;
  const competencyGroups = (activeFramework?.groups ?? [])
    .filter((g) => g.isActive !== false && !g.isBonus)
    .slice()
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((g) => ({
      code: g.code,
      name: g.name,
      weightPercent: g.weightPercent,
      description: g.description,
      criteria: g.criteria
        .slice()
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((c) => ({
          code: c.code,
          name: c.name,
          description: c.description,
        })),
    }));

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Phát triển Năng lực &amp; Đào tạo
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
          Kế hoạch IDP, Mentor, Khóa học &amp; Onboarding CD Mới
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Vai trò: <strong>{ROLE_META[session.primaryRole].label}</strong> · Theo
          dõi kế hoạch phát triển cá nhân (IDP), ghép Mentor và checklist hội nhập CD mới.
        </p>
      </div>

      <IdpTrainingHubClient
        initialIdpHub={idpHub}
        initialCourses={coursesData.courses}
        initialEnrollments={coursesData.enrollments}
        initialTrainingSessions={trainingSessions}
        initialOnboarding={onboarding}
        caddies={employees.map((e) => ({
          id: e.id,
          cdCode: e.cdCode,
          fullName: e.fullName,
          teamId: e.teamId,
          teamCode: e.teamCode,
        }))}
        teams={teams}
        cycles={cycles.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          status: c.status,
        }))}
        competencyGroups={competencyGroups}
        canApprove={canApproveIdp(session)}
        canManageCourses={canManageCourses(session)}
        canManageSessions={canManageTrainingSessions(session)}
        initialTab={initialTab}
        focusEmployeeId={params.focusEmployee || undefined}
      />
    </div>
  );
}
