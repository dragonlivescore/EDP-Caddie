import { requireAdminSession } from "@/lib/auth/session";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { getDataRepository } from "@/lib/data/provider";
import { getIdpRepository } from "@/lib/idp/provider";
import {
  canApproveIdp,
  canManageCourses,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { IdpTrainingHubClient } from "@/components/admin/IdpTrainingHubClient";

export const dynamic = "force-dynamic";

export default async function AdminIdpPage() {
  const session = await requireAdminSession();
  const idpRepo = getIdpRepository();
  const dataRepo = getDataRepository();
  const assessmentRepo = getAssessmentRepository();

  const [idpHub, coursesData, onboarding, employees, { teams }, cycles, frameworks] =
    await Promise.all([
      idpRepo.listIdpHubForUser(session),
      idpRepo.listCoursesAndEnrollmentsForUser(session),
      idpRepo.listOnboardingChecklistsForUser(session),
      dataRepo.listEmployeesForUser(session, { onlyCaddies: true }),
      dataRepo.getOrgMetadata(),
      assessmentRepo.listCyclesForUser(session),
      assessmentRepo.listFrameworksForUser(session),
    ]);

  const activeFramework =
    frameworks.find((f) => f.isActive) ?? frameworks[0] ?? null;
  const competencyGroups = (activeFramework?.groups ?? [])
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
        initialOnboarding={onboarding}
        caddies={employees.map((e) => ({
          id: e.id,
          cdCode: e.cdCode,
          fullName: e.fullName,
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
      />
    </div>
  );
}
