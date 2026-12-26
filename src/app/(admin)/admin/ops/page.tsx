import { requirePermissionSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { hasPermission, ROLE_META } from "@/lib/rbac/permissions";
import { getCurrentMonthKey } from "@/lib/utils";
import { OpsTrackerClient } from "@/components/admin/OpsTrackerClient";
import type { ViewTab } from "@/components/admin/ops/types";

export const dynamic = "force-dynamic";

export default async function AdminOpsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requirePermissionSession("ops_records:read");
  const currentMonth = getCurrentMonthKey();
  const resolvedSearchParams = await searchParams;
  const rawTab = resolvedSearchParams?.tab;
  const initialTab: ViewTab =
    rawTab === "penalties" || rawTab === "attendance" || rawTab === "summary"
      ? rawTab
      : "summary";

  const repo = getDataRepository();
  const [initialStats, initialPenaltyList, caddies, { teams }] =
    await Promise.all([
      repo.getOpsStatisticsForUser(session, { month: currentMonth }),
      repo.listPenaltiesForUser(session),
      repo.listEmployeesForUser(session, { onlyCaddies: true }),
      repo.getOrgMetadata(),
    ]);
  const canWrite = hasPermission(session, "ops_records:write");

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Vận hành Bộ phận Caddie
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
          Thống kê Phạt, Xin nghỉ, Đổi ca &amp; Đổi CD phục vụ khách
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Vai trò: <strong>{ROLE_META[session.primaryRole].label}</strong> · Tổng hợp mặc định theo tháng và hỗ trợ tùy chọn khoảng thời gian để làm căn cứ đánh giá cuối tháng / cuối năm.
        </p>
      </div>

      <OpsTrackerClient
        initialStats={initialStats}
        initialPenaltyList={initialPenaltyList}
        initialMonth={currentMonth}
        initialTab={initialTab}
        currentUserId={session.id}
        caddies={caddies}
        teams={teams}
        canWrite={canWrite}
      />
    </div>
  );
}
