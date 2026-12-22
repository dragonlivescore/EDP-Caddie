import { requirePermissionSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { buildBirthdaysYearOverview } from "@/lib/hr/ops-insights";
import { BirthdaysYearClient } from "@/components/admin/BirthdaysYearClient";

export const dynamic = "force-dynamic";

export default async function AdminBirthdaysPage() {
  const session = await requirePermissionSession("employees:read");
  const repo = getDataRepository();
  const [employees, { teams }] = await Promise.all([
    repo.listEmployeesForUser(session),
    repo.getOrgMetadata(),
  ]);

  const overview = buildBirthdaysYearOverview(employees);
  const visibleTeams =
    session.primaryRole === "caddy_supervisor" && session.scopedTeamIds.length > 0
      ? teams.filter((t) => session.scopedTeamIds.includes(t.id))
      : teams;

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#08634e]">
          Bộ phận Điều hành gôn · Chăm sóc nhân sự
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#15342d] mt-0.5">
          Lịch Sinh nhật 12 tháng
        </h1>
        <p className="text-xs sm:text-sm text-[#536d64] mt-1">
          Tra cứu nhanh danh sách sinh nhật nhân sự toàn bộ phận theo từng tháng và theo dõi các hồ sơ còn thiếu ngày sinh.
        </p>
      </div>

      <BirthdaysYearClient overview={overview} teams={visibleTeams} />
    </div>
  );
}
