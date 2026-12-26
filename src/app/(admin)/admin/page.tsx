import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Cake,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileClock,
  Globe2,
  Lock,
  ReceiptText,
  ScrollText,
  Users,
} from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { getFeeRepository } from "@/lib/fees/provider";
import { getAnnouncementRepository } from "@/lib/announcements/provider";
import { formatFeeNumber, getTodayIsoVietnam } from "@/lib/fees/period";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { getIdpRepository } from "@/lib/idp/provider";
import { getTalentRepository } from "@/lib/talent/provider";
import {
  isEdpDashboardWidgetsEnabled,
  isEdpModulesEnabled,
} from "@/lib/feature-flags";
import { SelfAssessmentBanner } from "@/components/portal/SelfAssessmentBanner";
import {
  canManageAnnouncements,
  canViewTalent9Box,
  getPermissionScope,
  hasPermission,
  resolveUserPrimaryTeamId,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { ExecutiveDashboardCharts } from "@/components/admin/ExecutiveDashboardCharts";
import { ProfileChangeRequestsPanel } from "@/components/admin/ProfileChangeRequestsPanel";
import { BulletinManagerCard } from "@/components/admin/BulletinManagerCard";
import { FeeExcelExportButton } from "@/components/admin/FeeExcelExportButton";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  formatDateVi,
  getCurrentFeePeriod,
  getVietnamGreeting,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const edpEnabled = isEdpDashboardWidgetsEnabled();
  const edpModulesEnabled = isEdpModulesEnabled();
  const isExecutive9Box = edpEnabled && canViewTalent9Box(session);
  const feePeriod = getCurrentFeePeriod();
  const todayLabel = formatDateVi(getTodayIsoVietnam());
  const greeting = getVietnamGreeting();

  const canReviewProfileRequests = hasPermission(session, "employee_pii:write");
  const canManageBulletin = canManageAnnouncements(session);
  const isSelfFeeOnly = getPermissionScope(session, "fee_records:read") === "self";

  const statsPromise = getDataRepository().getAdminDashboardStats(session);
  const feeOverviewPromise = hasPermission(session, "fee_records:read")
    ? getFeeRepository().getFeePeriodOverviewForUser(session)
    : Promise.resolve(null);
  const pendingProfileRequestsPromise = canReviewProfileRequests
    ? getDataRepository().listProfileChangeRequestsForUser(session, {
        status: "pending",
      })
    : Promise.resolve([]);
  const adminAnnouncementsPromise = canManageBulletin
    ? getAnnouncementRepository().listAllAnnouncementsForAdmin(session)
    : Promise.resolve([]);
  const myAssessmentsPromise =
    edpModulesEnabled && session.employeeId
      ? getAssessmentRepository().listMyAssessmentsForUser(session)
      : Promise.resolve([]);
  const [
    stats,
    feeOverview,
    pendingProfileRequests,
    adminAnnouncements,
    myAssessments,
    activeCycleRes,
    idpHub,
    nineBoxOverview,
    successionOverview,
  ] = edpEnabled
    ? await Promise.all([
        statsPromise,
        feeOverviewPromise,
        pendingProfileRequestsPromise,
        adminAnnouncementsPromise,
        myAssessmentsPromise,
        getAssessmentRepository().getActiveCycleDashboardSnippet(session),
        getIdpRepository().listIdpHubForUser(session),
        isExecutive9Box
          ? getTalentRepository().getNineBoxOverviewForUser(session)
          : Promise.resolve(null),
        isExecutive9Box
          ? getTalentRepository().getSuccessionOverviewForUser(session)
          : Promise.resolve(null),
      ])
    : [
        ...(await Promise.all([
          statsPromise,
          feeOverviewPromise,
          pendingProfileRequestsPromise,
          adminAnnouncementsPromise,
          myAssessmentsPromise,
        ])),
        null,
        null,
        null,
        null,
      ];

  const activeCycleSnippet = activeCycleRes?.cycle ?? null;
  const executiveTalent =
    isExecutive9Box && nineBoxOverview && successionOverview
      ? {
          totalMapped: nineBoxOverview.cards.length,
          boxCounts: nineBoxOverview.boxCounts,
          totalSlots: successionOverview.slots.length,
          zeroCandidateCount: successionOverview.zeroCandidateCount,
          pendingSuccessionApprovals: successionOverview.slots.reduce(
            (acc, slot) =>
              acc + slot.candidates.filter((c) => c.status === "nominated").length,
            0
          ),
        }
      : null;

  const roleMeta = ROLE_META[session.primaryRole];
  const canSeeAnyTotalScore =
    edpEnabled && hasPermission(session, "assessment_total_score:read");
  const canWriteOps = hasPermission(session, "ops_records:write");
  const canExportEmployees = hasPermission(session, "employees:read");
  const isSecretary = session.primaryRole === "department_secretary";

  const activeTeams = stats.byTeam.filter((t) => t.total > 0);
  const emptyT4 = stats.byTeam.find((t) => t.code === "T4" && t.total === 0);
  const displayName = session.fullName.split("(")[0].trim();
  const primaryTeamId = resolveUserPrimaryTeamId(session);
  const primaryTeam = primaryTeamId
    ? stats.byTeam.find((t) => t.teamId === primaryTeamId)
    : null;
  const supervisorTeamName =
    session.primaryRole === "caddy_supervisor"
      ? primaryTeam?.name ?? activeTeams[0]?.name ?? null
      : null;
  const roleBadgeLabel = supervisorTeamName
    ? `${roleMeta.shortLabel} ${supervisorTeamName}`
    : roleMeta.label;
  const totalOpsEvents =
    stats.opsCurrentMonth.penaltyCount +
    stats.opsCurrentMonth.leaveCount +
    stats.opsCurrentMonth.shiftSwapCount +
    stats.opsCurrentMonth.caddieChangeCount;
  const contractsActionCount = stats.contractsExpiring.items.length;
  const visibleBirthdays = stats.birthdaysThisMonth.items.slice(0, 6);
  const extraBirthdayCount =
    stats.birthdaysThisMonth.items.length - visibleBirthdays.length;
  const visibleContracts = stats.contractsExpiring.items.slice(0, 6);
  const extraContractsCount =
    stats.contractsExpiring.items.length - visibleContracts.length;

  return (
    <div className="max-w-6xl mx-auto space-y-4 sm:space-y-5">
      {params.denied && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          Vai trò <strong>{roleMeta.label}</strong> không có quyền truy cập chức năng bạn vừa chọn.
        </div>
      )}

      {edpModulesEnabled && myAssessments.length > 0 && (
        <SelfAssessmentBanner items={myAssessments} />
      )}

      {edpEnabled && idpHub && idpHub.summary.overdueCount > 0 && (
        <Link
          href="/admin/idp"
          className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs hover:bg-red-100/70 transition"
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            Có <strong>{idpHub.summary.overdueCount}</strong> mục tiêu IDP quá hạn cần xử lý (tổng {idpHub.summary.totalGoals} mục tiêu đang theo dõi).
          </span>
          <span className="inline-flex items-center gap-1 font-bold text-red-800">
            Mở IDP &amp; Đào tạo <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </Link>
      )}

      {/* KHỐI 1: HERO BANNER SÂN GOLF (SÁNG RÕ, GỌN GÀNG) */}
      <section className="bg-white rounded-2xl border border-[#dce9e1] overflow-hidden shadow-xs">
        <div className="relative h-32 sm:h-40 lg:h-44 w-full overflow-hidden bg-[#08634e]">
          <img
            src="/images/dragon-golf-course.jpg"
            alt="Toàn cảnh sân Dragon Golf Links"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent pointer-events-none" />
          <span className="absolute top-3 right-3 text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full bg-white/90 text-[#08634e] shadow-xs">
            DRAGON GOLF LINKS
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold text-[#08634e]">
                Bộ phận Điều hành gôn · Hôm nay {todayLabel}
              </p>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#e8f5e7] text-[#15553f]">
                {roleBadgeLabel}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#15342d]">
              {greeting}, {displayName}
            </h1>
            <p className="text-xs sm:text-sm text-[#536d64]">
              Kỳ fee hiện tại:{" "}
              <strong className="font-mono text-[#15342d]">
                {feePeriod.rangeLabel}
              </strong>{" "}
              <span className="text-[#536d64]">({feePeriod.periodLabel})</span>
              {feeOverview && (
                <span className="ml-1.5 text-[#08634e] font-semibold">
                  · {feeOverview.totals.entryCount} lượt ({formatFeeNumber(feeOverview.totals.totalFee)} fee)
                </span>
              )}
            </p>
            <p className="text-xs text-[#536d64]">
              Hôm nay:{" "}
              {feeOverview && (
                <>
                  <strong className="font-mono text-[#08634e]">
                    {feeOverview.totals.todayEntries}
                  </strong>{" "}
                  lượt ký fee ·{" "}
                </>
              )}
              <strong className="font-mono text-[#15342d]">
                {stats.opsCurrentMonth.todayPenalties}
              </strong>{" "}
              phạt ·{" "}
              <strong className="font-mono text-[#15342d]">
                {stats.opsCurrentMonth.todayLeaves}
              </strong>{" "}
              xin nghỉ ·{" "}
              <strong className="font-mono text-[#15342d]">
                {stats.opsCurrentMonth.todaySwaps}
              </strong>{" "}
              đổi ca ·{" "}
              <strong className="font-mono text-violet-800">
                {stats.opsCurrentMonth.todayCaddieChanges}
              </strong>{" "}
              đổi CD
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-3 border-t border-[#edf3ef]">
              {feeOverview && (
                <Link
                  href="/admin/fees"
                  className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold bg-[#08634e] text-white px-4 py-2.5 rounded-xl hover:bg-[#0f4c3a] transition shadow-2xs"
                >
                  <ReceiptText className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {isSecretary
                      ? "Xem Ký fee & Excel"
                      : isSelfFeeOnly
                        ? "Ký fee cá nhân"
                        : "Mở bảng Ký fee"}
                  </span>
                </Link>
              )}
              <Link
                href="/admin/ops"
                className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold bg-[#eaf4ee] text-[#08634e] border border-[#cfe5d8] px-4 py-2.5 rounded-xl hover:bg-[#d8eee1] transition"
              >
                <CalendarClock className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {canWriteOps ? "Đánh dấu Phạt / Nghỉ" : "Xem Phạt / Nghỉ"}
                </span>
              </Link>
              <Link
                href="/admin/employees"
                className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold bg-white text-[#175343] border border-[#cfe5d8] px-3.5 py-2.5 rounded-xl hover:bg-[#f0f7f2] transition"
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Hồ sơ ({stats.totalVisibleCaddies} CD)
                </span>
              </Link>
              {isSecretary ? (
                <FeeExcelExportButton
                  periodCode={feePeriod.periodKey}
                  label="Xuất Excel Fee 3 bảng"
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-bold bg-[#fef9c3] text-[#854d0e] border border-amber-300 px-3.5 py-2.5 rounded-xl hover:bg-amber-100 disabled:opacity-60 transition cursor-pointer"
                />
              ) : (
                canExportEmployees && (
                  <Link
                    href="/api/employees/excel/export"
                    prefetch={false}
                    className="hidden sm:inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-white text-[#175343] border border-[#cfe5d8] px-3.5 py-2.5 rounded-xl hover:bg-[#f0f7f2] transition"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>Xuất Excel Nhân sự</span>
                  </Link>
                )
              )}
          </div>
        </div>
      </section>

      {/* KHỐI 2: 4 THẺ KPI LỚN (2x2 MOBILE / 4 CỘT DESKTOP, CHẠM ĐỂ ĐI THẲNG) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Link
          href="/admin/fees"
          className="bg-white rounded-2xl border border-[#dce9e1] p-4 shadow-2xs hover:border-[#08634e]/40 hover:shadow-xs transition group"
        >
          <div className="w-9 h-9 rounded-xl bg-[#e5f4df] text-[#08634e] flex items-center justify-center">
            <ReceiptText className="w-4.5 h-4.5" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-[#15342d] mt-3">
            {feeOverview?.totals.entryCount ?? 0}
          </p>
          <p className="text-xs sm:text-sm font-semibold text-[#15342d] mt-0.5 group-hover:text-[#08634e]">
            {isSelfFeeOnly ? "Fee cá nhân trong kỳ" : "Lượt ký fee trong kỳ"}
          </p>
          <p className="text-[11px] text-[#536d64] mt-0.5 font-mono">
            Hôm nay: {feeOverview?.totals.todayEntries ?? 0} ·{" "}
            {formatFeeNumber(feeOverview?.totals.totalFee ?? 0)} fee
          </p>
        </Link>

        <Link
          href="/admin/employees"
          className="bg-white rounded-2xl border border-[#dce9e1] p-4 shadow-2xs hover:border-[#08634e]/40 hover:shadow-xs transition group"
        >
          <div className="w-9 h-9 rounded-xl bg-[#e6f3f1] text-[#0f5b4a] flex items-center justify-center">
            <Users className="w-4.5 h-4.5" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-[#15342d] mt-3">
            {stats.totalVisibleCaddies}
          </p>
          <p className="text-xs sm:text-sm font-semibold text-[#15342d] mt-0.5 group-hover:text-[#08634e]">
            Nhân sự trong phạm vi
          </p>
          <p className="text-[11px] text-[#536d64] mt-0.5 font-mono">
            FT {stats.fullTime} · PT {stats.partTime}
          </p>
        </Link>

        <Link
          href="/admin/ops"
          className="bg-white rounded-2xl border border-[#dce9e1] p-4 shadow-2xs hover:border-amber-300 hover:shadow-xs transition group"
        >
          <div className="w-9 h-9 rounded-xl bg-[#fff0cb] text-[#92400e] flex items-center justify-center">
            <CalendarClock className="w-4.5 h-4.5" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-[#15342d] mt-3">
            {totalOpsEvents}
          </p>
          <p className="text-xs sm:text-sm font-semibold text-[#15342d] mt-0.5 group-hover:text-[#92400e]">
            Phạt · Nghỉ · Đổi ca/CD
          </p>
          <p className="text-[11px] text-[#536d64] mt-0.5 font-mono">
            {stats.opsCurrentMonth.caddiesWithAlert > 0 ? (
              <span className="text-[#92400e] font-semibold">
                {stats.opsCurrentMonth.caddiesWithAlert} CD vượt ngưỡng ·{" "}
              </span>
            ) : null}
            P:{stats.opsCurrentMonth.penaltyCount} N:
            {stats.opsCurrentMonth.leaveCount} Đ:
            {stats.opsCurrentMonth.shiftSwapCount} ĐCD:
            {stats.opsCurrentMonth.caddieChangeCount}
            {stats.opsCurrentMonth.guestRequestedChangeCount > 0 ? (
              <span className="text-rose-700 font-semibold">
                {" "}
                (K:{stats.opsCurrentMonth.guestRequestedChangeCount})
              </span>
            ) : null}
          </p>
        </Link>

        <Link
          href={
            contractsActionCount > 0 ? "#contracts-reminders" : "/admin/employees"
          }
          className="bg-white rounded-2xl border border-[#dce9e1] p-4 shadow-2xs hover:border-rose-300 hover:shadow-xs transition group"
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              stats.contractsExpiring.expiredCount > 0
                ? "bg-[#fce7ed] text-[#b91c1c]"
                : contractsActionCount > 0
                  ? "bg-[#ffedcf] text-[#754502]"
                  : "bg-[#ebedff] text-[#3730a3]"
            }`}
          >
            <FileClock className="w-4.5 h-4.5" />
          </div>
          <p
            className={`text-2xl sm:text-3xl font-bold font-mono mt-3 ${
              stats.contractsExpiring.expiredCount > 0
                ? "text-[#b91c1c]"
                : contractsActionCount > 0
                  ? "text-[#754502]"
                  : "text-[#15342d]"
            }`}
          >
            {contractsActionCount}
          </p>
          <p className="text-xs sm:text-sm font-semibold text-[#15342d] mt-0.5 group-hover:text-[#08634e]">
            Hợp đồng cần xử lý
          </p>
          <p className="text-[11px] text-[#536d64] mt-0.5 font-mono">
            {stats.contractsExpiring.totalWithEndDate === 0
              ? "Chưa nhập ngày hết hạn"
              : `Quá hạn ${stats.contractsExpiring.expiredCount} · ≤30ng: ${stats.contractsExpiring.expiringSoonCount}`}
          </p>
        </Link>
      </section>

      {pendingProfileRequests.length > 0 && (
        <ProfileChangeRequestsPanel initialRequests={pendingProfileRequests} />
      )}

      {canManageBulletin && (
        <BulletinManagerCard initialAnnouncements={adminAnnouncements} />
      )}

      {/* KHỐI 3: 3 HỘP NHẮC VIỆC HẰNG NGÀY (CẢNH BÁO, HỢP ĐỒNG & SINH NHẬT) */}
      <section className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Hộp trái: CD cần lưu ý */}
        <div className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#15342d] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#d39b20]" />
              CD cần lưu ý ({stats.opsCurrentMonth.monthLabel})
            </h2>
            <Link
              href="/admin/ops"
              className="text-xs font-semibold text-[#08634e] hover:underline shrink-0"
            >
              Xem tất cả →
            </Link>
          </div>

          {stats.topAlertCaddies.length > 0 ? (
            <div className="space-y-2">
              {stats.topAlertCaddies.map((c) => (
                <Link
                  key={c.employeeId}
                  href={`/admin/employees/${c.employeeId}`}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-amber-200/80 bg-[#fffaf0] hover:bg-amber-50 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CdCodeBadge code={c.cdCode} size="sm" />
                    <div className="min-w-0">
                      <p className="font-bold text-xs sm:text-sm text-[#15342d] truncate">
                        {c.fullName}
                      </p>
                      <p className="text-[11px] text-[#754502] font-medium truncate">
                        {c.alerts.join(" · ")}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-[#536d64] shrink-0">
                    {c.teamName}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center rounded-xl bg-[#f0f7f2] border border-[#dce9e1] py-7 px-4 text-center">
              <CheckCircle2 className="w-7 h-7 text-[#08634e] mb-2" />
              <p className="text-sm font-semibold text-[#15342d]">
                Không có CD vượt ngưỡng trong tháng này
              </p>
              <p className="text-xs text-[#536d64] mt-0.5">
                Đội ngũ đang duy trì chuyên cần và kỷ luật ổn định.
              </p>
            </div>
          )}
        </div>

        {/* Hộp giữa: Hợp đồng sắp hết hạn / quá hạn */}
        <div
          id="contracts-reminders"
          className="scroll-mt-20 bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#15342d] flex items-center gap-2">
              <FileClock className="w-4 h-4 text-[#08634e]" />
              Hợp đồng cần gia hạn
            </h2>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[#f0f7f2] text-[#08634e] font-semibold shrink-0">
              {stats.contractsExpiring.items.length} HĐ
            </span>
          </div>

          {visibleContracts.length > 0 ? (
            <div className="space-y-2">
              {visibleContracts.map((c) => (
                <Link
                  key={c.employeeId}
                  href={`/admin/employees/${c.employeeId}`}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                    c.status === "expired"
                      ? "border-rose-200 bg-rose-50/70 hover:bg-rose-50"
                      : c.status === "expiring_soon"
                        ? "border-amber-200 bg-[#fffaf0] hover:bg-amber-50"
                        : "border-[#dce9e1] bg-[#f8fbf9] hover:bg-[#f0f7f2]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CdCodeBadge
                      code={c.cdCode}
                      fallbackLabel={c.employeeCode}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-xs sm:text-sm text-[#15342d] truncate">
                        {c.fullName}
                      </p>
                      <p className="text-[11px] text-[#536d64] truncate">
                        {c.contractLabel || "Hợp đồng"} · Hết hạn{" "}
                        {formatDateVi(c.contractEndDate)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      c.status === "expired"
                        ? "bg-rose-600 text-white"
                        : c.status === "expiring_soon"
                          ? "bg-amber-200 text-amber-950"
                          : "bg-[#e5f4df] text-[#08634e]"
                    }`}
                  >
                    {c.daysLeft < 0
                      ? `Quá ${Math.abs(c.daysLeft)}ng`
                      : c.daysLeft === 0
                        ? "Hôm nay"
                        : `Còn ${c.daysLeft}ng`}
                  </span>
                </Link>
              ))}
              {extraContractsCount > 0 && (
                <p className="text-[11px] text-[#536d64] text-right pt-0.5">
                  Và {extraContractsCount} hợp đồng khác sắp hết hạn
                </p>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center rounded-xl bg-[#f0f7f2] border border-[#dce9e1] py-7 px-4 text-center">
              <FileClock className="w-7 h-7 text-[#08634e]/70 mb-2" />
              <p className="text-sm font-semibold text-[#15342d]">
                {stats.contractsExpiring.totalWithEndDate === 0
                  ? "Chưa thiết lập ngày hết hạn HĐ"
                  : "Không có hợp đồng sắp hết hạn trong 60 ngày"}
              </p>
              <p className="text-xs text-[#536d64] mt-0.5">
                {stats.contractsExpiring.totalWithEndDate === 0
                  ? "Cập nhật ngày hết hạn trong Hồ sơ nhân sự để nhận nhắc việc tự động."
                  : `Đang theo dõi ${stats.contractsExpiring.totalWithEndDate} hợp đồng có thời hạn.`}
              </p>
            </div>
          )}
        </div>

        {/* Hộp phải: Sinh nhật tháng */}
        <div className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#15342d] flex items-center gap-2">
              <Cake className="w-4 h-4 text-rose-600" />
              Sinh nhật tháng {stats.birthdaysThisMonth.monthNumber}
            </h2>
            <Link
              href="/admin/birthdays"
              className="text-xs font-semibold text-[#08634e] hover:underline shrink-0"
            >
              Xem 12 tháng →
            </Link>
          </div>

          {visibleBirthdays.length > 0 ? (
            <div className="space-y-2">
              {visibleBirthdays.map((b) => (
                <Link
                  key={b.employeeId}
                  href={`/admin/employees/${b.employeeId}`}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                    b.isToday
                      ? "border-rose-200 bg-rose-50/70 hover:bg-rose-50"
                      : "border-[#dce9e1] bg-[#f8fbf9] hover:bg-[#f0f7f2]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CdCodeBadge
                      code={b.cdCode}
                      fallbackLabel={b.employeeCode}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-xs sm:text-sm text-[#15342d] truncate">
                        {b.fullName}
                      </p>
                      <p className="text-[11px] text-[#536d64] truncate">
                        {b.teamName || "Chưa phân tổ"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {b.isToday && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white">
                        Hôm nay 🎂
                      </span>
                    )}
                    <span className="text-xs font-mono font-bold text-[#15342d]">
                      {String(b.day).padStart(2, "0")}/
                      {String(b.month).padStart(2, "0")}
                    </span>
                  </div>
                </Link>
              ))}
              {extraBirthdayCount > 0 && (
                <p className="text-[11px] text-[#536d64] text-right pt-0.5">
                  Và {extraBirthdayCount} nhân sự khác trong tháng{" "}
                  {stats.birthdaysThisMonth.monthNumber}
                </p>
              )}
            </div>
          ) : stats.birthdaysThisMonth.totalWithDob === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center rounded-xl bg-[#f0f7f2] border border-[#dce9e1] py-7 px-4 text-center">
              <Cake className="w-7 h-7 text-[#08634e]/70 mb-2" />
              <p className="text-sm font-semibold text-[#15342d]">
                Chưa có dữ liệu ngày sinh
              </p>
              <p className="text-xs text-[#536d64] mt-0.5">
                {stats.birthdaysThisMonth.missingDobCount} hồ sơ chưa cập nhật ngày tháng năm sinh.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center rounded-xl bg-[#f0f7f2] border border-[#dce9e1] py-7 px-4 text-center">
              <Cake className="w-7 h-7 text-[#08634e]/70 mb-2" />
              <p className="text-sm font-semibold text-[#15342d]">
                Không có nhân sự sinh nhật trong tháng này
              </p>
              {stats.birthdaysThisMonth.missingDobCount > 0 && (
                <p className="text-xs text-[#536d64] mt-0.5">
                  Lưu ý: còn {stats.birthdaysThisMonth.missingDobCount} hồ sơ chưa bổ sung ngày sinh.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* KHỐI 4: TÓM TẮT CƠ CẤU TỔ */}
      <section className="bg-white rounded-2xl border border-[#dce9e1] shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#e8f0eb] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#15342d]">
              Cơ cấu Tổ CD &amp; Tình hình Tháng hiện tại
            </h2>
            <p className="text-xs text-[#536d64]">
              {session.primaryRole === "caddy_supervisor"
                ? "Tổ trưởng chỉ quản lý & xem số liệu của riêng Tổ mình phụ trách."
                : "Ban điều hành: GOM Trần Thị Miên · Caddie Master Nguyễn Hoài Nam."}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/admin/languages"
              className="text-xs font-semibold text-[#08634e] inline-flex items-center gap-1 hover:underline"
            >
              <Globe2 className="w-3.5 h-3.5" />
              Ngoại ngữ
            </Link>
            <Link
              href="/admin/employees"
              className="text-xs font-semibold text-[#08634e] inline-flex items-center gap-1 hover:underline"
            >
              Hồ sơ
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#e8f0eb]">
          {activeTeams.map((t) => (
            <div key={t.code} className="p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-bold text-sm text-[#15342d]">
                  {t.name}{" "}
                  <span className="font-mono text-xs text-[#536d64]">
                    ({t.total} CD)
                  </span>
                </p>
                {canSeeAnyTotalScore && t.avgScore !== null && (
                  <span className="font-mono font-bold text-[#08634e]">
                    TB {t.avgScore.toFixed(2)}/5
                  </span>
                )}
              </div>
              <p className="text-[#536d64]">
                FT <strong>{t.fullTime}</strong> / PT <strong>{t.partTime}</strong> · Hạng A:{" "}
                <strong>{t.gradeA}</strong> · B: <strong>{t.gradeB}</strong> · C:{" "}
                <strong>{t.gradeC}</strong>
              </p>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-semibold">
                  Phạt: {t.penaltyCount} ({t.totalPenaltyDays}ng)
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold">
                  Nghỉ: {t.leaveCount}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 font-semibold">
                  Đổi ca: {t.shiftSwapCount}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-violet-50 text-violet-800 font-semibold">
                  Đổi CD: {t.caddieChangeCount}
                  {t.guestRequestedChangeCount > 0
                    ? ` (K:${t.guestRequestedChangeCount})`
                    : ""}
                </span>
              </div>
            </div>
          ))}
          {emptyT4 && (
            <div className="px-4 py-3 bg-[#f7fbf8] text-[11px] text-[#536d64]">
              Tổ 4: Chưa phân bổ quân số (chờ cơ cấu Tổ trưởng)
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#f0f7f2] text-left text-xs font-semibold text-[#31594c] border-b border-[#dce9e1]">
                <th className="px-5 py-3">Tổ</th>
                <th className="px-3 py-3 text-right">Tổng CD (FT/PT)</th>
                <th className="px-3 py-3 text-right">Hạng A/B/C</th>
                <th className="px-3 py-3 text-right">Phạt (lần/ngày)</th>
                <th className="px-3 py-3 text-right">Xin nghỉ</th>
                <th className="px-3 py-3 text-right">Đổi ca</th>
                <th className="px-3 py-3 text-right">Đổi CD</th>
                {canSeeAnyTotalScore && (
                  <th className="px-5 py-3 text-right">Điểm tổng TB</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e8f0eb] text-xs">
              {stats.byTeam.map((t) => (
                <tr key={t.code} className="hover:bg-[#f6fbf8]">
                  <td className="px-5 py-3.5 font-semibold text-sm text-[#15342d]">
                    {t.name}{" "}
                    <span className="font-mono text-xs text-[#536d64]">({t.code})</span>
                    {t.code === "T4" && t.total === 0 && (
                      <span className="ml-2 text-[10px] font-normal text-[#536d64] bg-[#f0f7f2] px-2 py-0.5 rounded-full">
                        Chờ cơ cấu Tổ trưởng
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono">
                    <span className="font-bold text-sm text-[#15342d]">{t.total}</span>
                    <span className="text-[#536d64] ml-1.5">
                      ({t.fullTime}/{t.partTime})
                    </span>
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono text-[#536d64]">
                    <span className="text-[#a87e29] font-semibold">{t.gradeA}</span> /{" "}
                    <span className="text-[#08634e] font-semibold">{t.gradeB}</span> /{" "}
                    <span>{t.gradeC}</span>
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono">
                    <span className={t.penaltyCount > 0 ? "text-red-700 font-bold" : "text-stone-400"}>
                      {t.penaltyCount} ({t.totalPenaltyDays}ng)
                    </span>
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono">
                    <span className={t.leaveCount > 0 ? "text-amber-800 font-bold" : "text-stone-400"}>
                      {t.leaveCount}
                    </span>
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono">
                    <span className={t.shiftSwapCount > 0 ? "text-sky-800 font-bold" : "text-stone-400"}>
                      {t.shiftSwapCount}
                    </span>
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono">
                    <span className={t.caddieChangeCount > 0 ? "text-violet-800 font-bold" : "text-stone-400"}>
                      {t.caddieChangeCount}
                      {t.guestRequestedChangeCount > 0 && (
                        <span className="text-rose-700 ml-1">
                          (K:{t.guestRequestedChangeCount})
                        </span>
                      )}
                    </span>
                  </td>
                  {canSeeAnyTotalScore && (
                    <td className="px-5 py-3.5 text-right font-mono">
                      {t.avgScore !== null ? (
                        <span className="font-semibold text-[#08634e]">
                          {t.avgScore.toFixed(2)} / 5
                        </span>
                      ) : (
                        <span className="text-[#536d64]">Ngoài phạm vi</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* EDP-ONLY SECTIONS (ẩn khỏi trang Tổng quan để giữ gọn 4 khối vận hành; chỉ bật khi đặt NEXT_PUBLIC_SHOW_EDP_ON_DASHBOARD=true) */}
      {edpEnabled && idpHub && (
        <>
          <ExecutiveDashboardCharts
            opsMonthlyTrend={stats.opsMonthlyTrend}
            actionItems={{
              caddiesWithAlert: stats.opsCurrentMonth.caddiesWithAlert,
              pendingPenaltySupplements: stats.pendingPenaltySupplementsCount,
              idpOverdueCount: idpHub.summary.overdueCount,
              activeCycleDiscrepancy: activeCycleSnippet?.largeDiscrepancyCount ?? 0,
              activeCycleName: activeCycleSnippet?.name ?? null,
            }}
            executiveTalent={executiveTalent}
          />

          {activeCycleSnippet && (
            <div className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#e7f3ee] text-[#08634e]">
                    <ClipboardCheck className="w-3 h-3" /> Kỳ Đánh giá đang mở
                  </span>
                  <span className="text-xs font-mono text-[#536d64]">
                    {activeCycleSnippet.code}
                  </span>
                </div>
                <p className="text-sm font-bold text-[#15342d]">
                  {activeCycleSnippet.name}
                </p>
                <p className="text-xs text-[#536d64]">
                  Tổng phiếu: <strong>{activeCycleSnippet.totalAssignments}</strong> · Tự chấm:{" "}
                  <strong>{activeCycleSnippet.selfSubmittedCount}</strong> · Quản lý đã chấm:{" "}
                  <strong>{activeCycleSnippet.managerSubmittedCount}</strong> · Lệch ≥ 0.75:{" "}
                  <strong className="text-amber-800">
                    {activeCycleSnippet.largeDiscrepancyCount}
                  </strong>
                </p>
              </div>
              <Link
                href="/admin/assessments"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#08634e] text-white text-xs font-bold hover:bg-[#0f4c3a] shrink-0"
              >
                Mở Kỳ Đánh giá
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </>
      )}

      {/* Audit & Governance shortcut */}
      {stats.recentAuditCount !== null && (
        <div className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#f0f7f2] text-[#08634e] flex items-center justify-center shrink-0">
              <ScrollText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#15342d]">
                Nhật ký Thao tác Hệ thống
              </h3>
              <p className="text-xs text-[#536d64] mt-0.5">
                Đang lưu <strong className="font-mono text-[#15342d]">{stats.recentAuditCount}</strong> bản ghi thay đổi hồ sơ, ghi nhận vận hành và phân quyền.
              </p>
            </div>
          </div>
          <Link
            href="/admin/audit-logs"
            className="text-xs font-semibold text-[#08634e] border border-[#08634e]/30 px-4 py-2 rounded-xl hover:bg-[#f0f7f2] self-start sm:self-center"
          >
            Xem Nhật ký →
          </Link>
        </div>
      )}
    </div>
  );
}
