import { requirePermissionSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { LanguageMatrixClient } from "@/components/admin/LanguageMatrixClient";

export const dynamic = "force-dynamic";

export default async function AdminLanguagesPage() {
  const session = await requirePermissionSession("employees:read");
  const repo = getDataRepository();
  const [employees, { teams }] = await Promise.all([
    repo.listEmployeesForUser(session),
    repo.getOrgMetadata(),
  ]);

  const visibleTeams =
    session.primaryRole === "caddy_supervisor" && session.scopedTeamIds.length > 0
      ? teams.filter((t) => session.scopedTeamIds.includes(t.id))
      : teams;

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#08634e]">
          Bộ phận Điều hành gôn · Điều phối khách quốc tế
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#15342d] mt-0.5">
          Bảng Ngoại ngữ 4 thứ tiếng (Anh · Trung · Hàn · Nhật)
        </h1>
        <p className="text-xs sm:text-sm text-[#536d64] mt-1">
          Lọc nhanh Caddie theo ngôn ngữ phục vụ khách VIP / Booking quốc tế và cập nhật trình độ ngay trên bảng.
        </p>
      </div>

      <LanguageMatrixClient initialEmployees={employees} teams={visibleTeams} />
    </div>
  );
}
