import { requirePermissionSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { getFeeRepository } from "@/lib/fees/provider";
import {
  SELF_SIGN_LOOKBACK_DAYS,
  addDaysIso,
  getTodayIsoVietnam,
} from "@/lib/fees/period";
import {
  canExportFeeWorkbook,
  canManageFeePeriods,
  canSignSelfFee,
  hasPermission,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { FeeTrackerClient } from "@/components/admin/FeeTrackerClient";

export const dynamic = "force-dynamic";

export default async function AdminFeesPage() {
  const session = await requirePermissionSession("fee_records:read");
  const feeRepo = getFeeRepository();
  const dataRepo = getDataRepository();

  const [initialOverview, employees, { teams }] = await Promise.all([
    feeRepo.getFeePeriodOverviewForUser(session),
    dataRepo.listEmployeesForUser(session),
    dataRepo.getOrgMetadata(),
  ]);

  const activeCaddies = employees
    .filter((e) => e.employmentStatus !== "resigned" && Boolean(e.cdCode))
    .map((e) => ({
      id: e.id,
      cdCode: e.cdCode,
      employeeCode: e.employeeCode,
      fullName: e.fullName,
      teamId: e.teamId,
      teamCode: e.teamCode,
      teamName: e.teamName,
    }));

  const visibleTeams =
    session.primaryRole === "caddy_supervisor" && session.scopedTeamIds.length > 0
      ? teams.filter((t) => session.scopedTeamIds.includes(t.id))
      : teams;

  const canSignAny = hasPermission(session, "fee_records:sign_any");
  const canSignSelf = canSignSelfFee(session);
  const canManagePeriods = canManageFeePeriods(session);
  const canExport = canExportFeeWorkbook(session);
  const isSecretary = session.primaryRole === "department_secretary";

  const todayIso = getTodayIsoVietnam();
  const selfMinDate = addDaysIso(todayIso, -SELF_SIGN_LOOKBACK_DAYS);

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#08634e]">
          Bộ phận Điều hành gôn · Chu kỳ chốt 26 – 25
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#15342d] mt-0.5">
          Ký fee &amp; Tổng hợp Excel 3 bảng
        </h1>
        <p className="text-xs sm:text-sm text-[#536d64] mt-1">
          Vai trò: <strong>{ROLE_META[session.primaryRole].label}</strong> · Quản lý 3 bảng{" "}
          <strong>FEE HÀNG NGÀY</strong> (quy đổi 9–72 hố = 0.5–4 fee),{" "}
          <strong>FEE BOOKING</strong> và <strong>FEE ĐÈN ĐÊM</strong> (mỗi lần ký tính cố định 1 lượt / 18h).
        </p>
      </div>

      <FeeTrackerClient
        initialOverview={initialOverview}
        currentUserId={session.id}
        teams={visibleTeams}
        caddies={activeCaddies}
        canSignAny={canSignAny}
        canSignSelf={canSignSelf}
        canManagePeriods={canManagePeriods}
        canExport={canExport}
        isSecretary={isSecretary}
        selfEmployeeId={session.employeeId}
        selfCdCode={session.cdCode ?? null}
        selfFullName={session.fullName}
        todayIso={todayIso}
        selfMinDate={selfMinDate}
      />
    </div>
  );
}
