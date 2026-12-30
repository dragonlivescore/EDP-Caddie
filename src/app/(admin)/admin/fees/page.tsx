import { requirePermissionSession } from "@/lib/auth/session";
import { getFeeRepository } from "@/lib/fees/provider";
import {
  SELF_SIGN_LOOKBACK_DAYS,
  addDaysIso,
  getFeePeriodByKey,
  getTodayIsoVietnam,
  resolveDefaultFeeSelectedDate,
} from "@/lib/fees/period";
import {
  canExportFeeWorkbook,
  canManageFeePeriods,
  canSignSelfFee,
  canViewFeeLeaderboard,
  getPermissionScope,
  hasPermission,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { FeeTrackerClient } from "@/components/admin/FeeTrackerClient";
import { MyFeeSigningPanel } from "@/components/portal/MyFeeSigningPanel";

export const dynamic = "force-dynamic";

export default async function AdminFeesPage() {
  const session = await requirePermissionSession("fee_records:read");
  const feeRepo = getFeeRepository();
  const feeReadScope = getPermissionScope(session, "fee_records:read");
  const todayIso = getTodayIsoVietnam();
  const selfMinDate = addDaysIso(todayIso, -SELF_SIGN_LOOKBACK_DAYS);
  const defaultSelectedDate = resolveDefaultFeeSelectedDate(
    getFeePeriodByKey(),
    todayIso
  );

  // Team Hỗ trợ (caddy_assistant) và các vai trò chỉ có quyền đọc fee cá nhân:
  // hiển thị đúng giao diện Ký fee cá nhân (3 thẻ số fee cá nhân + form tự ký + lịch sử bản thân).
  if (feeReadScope === "self") {
    const personalOverview = session.employeeId
      ? await feeRepo.getFeePeriodOverviewForUser(session, {
          employeeId: session.employeeId,
          selectedDate: defaultSelectedDate,
        })
      : null;

    return (
      <div className="max-w-5xl mx-auto space-y-4 sm:space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#08634e]">
            Bộ phận Điều hành gôn · Chu kỳ chốt 26 – 25
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-[#15342d] mt-0.5">
            Ký fee cá nhân
          </h1>
          <p className="text-xs sm:text-sm text-[#536d64] mt-1">
            Vai trò: <strong>{ROLE_META[session.primaryRole].label}</strong> · Theo dõi số fee cá nhân, tự ký fee và xem nhật ký ký fee của riêng bạn.
          </p>
        </div>

        {personalOverview && session.employeeId ? (
          <MyFeeSigningPanel
            initialOverview={personalOverview}
            employeeId={session.employeeId}
            currentUserId={session.id}
            cdCode={session.cdCode ?? null}
            fullName={session.fullName}
            canSignSelf={canSignSelfFee(session)}
            canManageFees={false}
            isSecretary={false}
            todayIso={todayIso}
            minDateIso={selfMinDate}
          />
        ) : (
          <div className="bg-white rounded-2xl border border-[#dce9e1] p-6 text-center text-sm text-[#536d64]">
            Tài khoản <strong>{session.fullName}</strong> chưa được liên kết với hồ sơ CD cá nhân để tự ký fee. Vui lòng liên hệ Caddie Master hoặc Quản trị hệ thống để cập nhật liên kết.
          </div>
        )}
      </div>
    );
  }

  const {
    overview: initialOverview,
    teams,
    activeCaddies,
  } = await feeRepo.getFeePageBootstrapForUser(
    session,
    undefined,
    defaultSelectedDate
  );

  const visibleTeams =
    session.primaryRole === "caddy_supervisor" && session.scopedTeamIds.length > 0
      ? teams.filter(
          (t) =>
            session.scopedTeamIds.includes(t.id) ||
            t.teamType === "assistant_squad" ||
            t.code.toUpperCase() === "ASSISTANT_TEAM"
        )
      : teams;

  const canSignAny = hasPermission(session, "fee_records:sign_any");
  const canSignSelf = canSignSelfFee(session);
  const canManagePeriods = canManageFeePeriods(session);
  const canExport = canExportFeeWorkbook(session);
  const canViewLeaderboard = canViewFeeLeaderboard(session);
  const isSecretary = session.primaryRole === "department_secretary";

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
        canViewLeaderboard={canViewLeaderboard}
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
