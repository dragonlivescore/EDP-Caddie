import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import {
  getEmployeeDetailForUser,
  getOpsStatisticsForUser,
  getOrgMetadata,
} from "@/lib/data/repository";
import {
  canEditPii,
  canReadOpsForEmployee,
  hasPermission,
} from "@/lib/rbac/permissions";
import { getCurrentMonthKey } from "@/lib/utils";
import { EmployeeDetailClient } from "@/components/admin/EmployeeDetailClient";

export const dynamic = "force-dynamic";

export default async function AdminEmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdminSession();
  const { id } = await params;
  const detail = getEmployeeDetailForUser(session, id);
  const { teams, positions } = getOrgMetadata();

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

  const currentMonth = getCurrentMonthKey();
  const initialOpsStats = canReadOpsForEmployee(session, detail.employee)
    ? getOpsStatisticsForUser(session, {
        month: currentMonth,
        employeeId: detail.employee.id,
      })
    : null;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <Link
        href="/admin/employees"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#54665f] hover:text-[#0f4c3a]"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Quay lại Danh bạ CD
      </Link>

      <EmployeeDetailClient
        employee={detail.employee}
        history={detail.history}
        reportingLines={detail.reportingLines}
        directReportsCount={detail.directReportsCount}
        teams={teams}
        positions={positions}
        canEditPii={canEditPii(session)}
        canAddHistory={hasPermission(session, "employee_history:write")}
        initialOpsStats={initialOpsStats}
        initialOpsMonth={currentMonth}
      />
    </div>
  );
}
