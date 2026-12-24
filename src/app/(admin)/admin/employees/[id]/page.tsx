import Link from "next/link";
import { ArrowLeft, Download, FileText, Lock } from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { getIdpRepository } from "@/lib/idp/provider";
import { getTalentRepository } from "@/lib/talent/provider";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { CareerPathCard } from "@/components/portal/CareerPathCard";
import {
  canEditPii,
  canManageTrainingSessions,
  canReadOpsForEmployee,
  hasPermission,
} from "@/lib/rbac/permissions";
import { getCurrentMonthKey } from "@/lib/utils";
import { EmployeeDetailClient } from "@/components/admin/EmployeeDetailClient";

export const dynamic = "force-dynamic";

export default async function AdminEmployeeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireAdminSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const repo = getDataRepository();
  const [detail, { teams, positions }] = await Promise.all([
    repo.getEmployeeDetailForUser(session, id),
    repo.getOrgMetadata(),
  ]);

  if (!detail) {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center space-y-3">
        <Lock className="w-10 h-10 text-stone-400 mx-auto" />
        <h1 className="text-lg font-bold text-[#13221d]">
          Không tìm thấy hồ sơ hoặc vượt phạm vi quyền
        </h1>
        <p className="text-xs text-[#54665f]">
          Hồ sơ này không tồn tại hoặc nằm ngoài Tổ bạn được phân công quản lý.
        </p>
        <Link
          href="/admin/employees"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0f4c3a] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Danh bạ CD
        </Link>
      </div>
    );
  }

  const edpEnabled = isEdpModulesEnabled();
  const currentMonth = getCurrentMonthKey();
  const talentRepo = getTalentRepository();
  const idpRepo = getIdpRepository();
  const [initialOpsStats, careerPath, trainingData] = await Promise.all([
    canReadOpsForEmployee(session, detail.employee)
      ? repo.getOpsStatisticsForUser(session, {
          month: currentMonth,
          employeeId: detail.employee.id,
        })
      : Promise.resolve(null),
    edpEnabled
      ? talentRepo.getCareerPathForUser(session, detail.employee.id)
      : Promise.resolve(null),
    edpEnabled
      ? idpRepo.listTrainingSessionsForUser(session, {
          employeeId: detail.employee.id,
        })
      : Promise.resolve(null),
  ]);

  const rawTab = query.tab;
  const initialTab =
    rawTab === "training" ||
    rawTab === "pii" ||
    rawTab === "history" ||
    rawTab === "reporting" ||
    rawTab === "penalties" ||
    rawTab === "attendance"
      ? rawTab
      : "work";

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/admin/employees"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#54665f] hover:text-[#0f4c3a]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Quay lại Danh bạ CD
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href={`/admin/reports/caddie/${detail.employee.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#e3e8e2] text-xs font-semibold text-[#13221d] hover:bg-stone-50"
          >
            <FileText className="w-3.5 h-3.5 text-[#0f4c3a]" />
            Xem / In Báo cáo A4
          </Link>
          <a
            href={`/api/reports/caddie/${detail.employee.id}/pdf`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44]"
          >
            <Download className="w-3.5 h-3.5" />
            Tải PDF
          </a>
        </div>
      </div>

      <EmployeeDetailClient
        employee={detail.employee}
        history={detail.history}
        reportingLines={detail.reportingLines}
        directReportsCount={detail.directReportsCount}
        teams={teams}
        positions={positions}
        canEditPii={canEditPii(session)}
        canAddHistory={hasPermission(session, "employee_history:write")}
        canManageTrainingSessions={canManageTrainingSessions(session)}
        trainingReports={trainingData?.reports ?? []}
        showTrainingTab={edpEnabled}
        initialTab={initialTab}
        initialOpsStats={initialOpsStats}
        initialOpsMonth={currentMonth}
      />

      {edpEnabled && careerPath && <CareerPathCard profile={careerPath} />}
    </div>
  );
}
