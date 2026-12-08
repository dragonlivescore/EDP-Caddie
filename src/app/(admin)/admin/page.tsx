import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  CalendarOff,
  ClipboardCheck,
  FileSpreadsheet,
  Gavel,
  Lock,
  ScrollText,
  ShieldCheck,
  Users,
} from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { getIdpRepository } from "@/lib/idp/provider";
import { getTalentRepository } from "@/lib/talent/provider";
import {
  canViewTalent9Box,
  hasPermission,
  ROLE_META,
} from "@/lib/rbac/permissions";
import { ExecutiveDashboardCharts } from "@/components/admin/ExecutiveDashboardCharts";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { formatPenaltyDays } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const isExecutive9Box = canViewTalent9Box(session);

  const [stats, activeCycleRes, idpHub, nineBoxOverview, successionOverview] =
    await Promise.all([
      getDataRepository().getAdminDashboardStats(session),
      getAssessmentRepository().getActiveCycleDashboardSnippet(session),
      getIdpRepository().listIdpHubForUser(session),
      isExecutive9Box
        ? getTalentRepository().getNineBoxOverviewForUser(session)
        : Promise.resolve(null),
      isExecutive9Box
        ? getTalentRepository().getSuccessionOverviewForUser(session)
        : Promise.resolve(null),
    ]);
  const activeCycleSnippet = activeCycleRes.cycle;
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
  const canSeeAnyTotalScore = hasPermission(
    session,
    "assessment_total_score:read"
  );
  const canWriteOps = hasPermission(session, "ops_records:write");

  return (
    <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
      {params.denied && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          Vai trò <strong>{roleMeta.label}</strong> không có quyền truy cập chức năng bạn vừa chọn.
        </div>
      )}

      {idpHub.summary.overdueCount > 0 && (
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

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
            {isExecutive9Box
              ? "Trung tâm Điều hành · EDP Caddie"
              : "Quản trị Nội bộ · EDP Caddie"}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
            Tổng quan Đội ngũ CD
          </h1>
          <p className="text-xs sm:text-sm text-[#54665f] mt-1">
            Xin chào <strong>{session.fullName.split("(")[0].trim()}</strong> ({roleMeta.shortLabel}) · {stats.opsCurrentMonth.monthLabel}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <Link
            href="/admin/ops"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-bold bg-[#0f4c3a] text-[#f6e2b3] px-3.5 py-2.5 rounded-xl hover:bg-[#145a44] transition"
          >
            <CalendarClock className="w-4 h-4" />
            {canWriteOps ? "Đánh dấu Phạt/Nghỉ" : "Thống kê Phạt/Nghỉ"}
          </Link>
          <Link
            href="/admin/assessments"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-white border border-[#d6ddd5] text-[#13221d] px-3.5 py-2.5 rounded-xl hover:bg-stone-50 transition"
          >
            <ClipboardCheck className="w-4 h-4 text-[#0f4c3a]" />
            Đánh giá Năng lực
          </Link>
          <Link
            href="/admin/employees"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-white border border-[#d6ddd5] text-[#13221d] px-3.5 py-2.5 rounded-xl hover:bg-stone-50 transition"
          >
            <Users className="w-4 h-4 text-[#0f4c3a]" />
            Danh bạ CD
          </Link>
          {hasPermission(session, "employees:import_export") && (
            <Link
              href="/admin/employees/import"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold bg-white border border-[#d6ddd5] text-[#13221d] px-3.5 py-2.5 rounded-xl hover:bg-stone-50 transition"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#0f4c3a]" />
              Import Excel
            </Link>
          )}
        </div>
      </div>

      {/* Phase 2 Highlight: Current Month Ops KPIs */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#092c22] to-[#0f4c3a] text-white rounded-2xl p-4 sm:p-5 shadow-sm">
        <img
          src="/images/dragon-golf-course.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-25 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#07241c]/92 via-[#092c22]/84 to-[#0f4c3a]/78 pointer-events-none" />
        <div className="relative z-10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#e7cf96]">
              Theo dõi Phạt · Xin nghỉ · Xin đổi ca — {stats.opsCurrentMonth.monthLabel}
            </p>
            <p className="text-xs text-emerald-100/80 mt-0.5">
              Hôm nay: <strong>{stats.opsCurrentMonth.todayPenalties}</strong> phạt ·{" "}
              <strong>{stats.opsCurrentMonth.todayLeaves}</strong> xin nghỉ ·{" "}
              <strong>{stats.opsCurrentMonth.todaySwaps}</strong> xin đổi ca
            </p>
          </div>
          <Link
            href="/admin/ops"
            className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl bg-[#e7cf96] text-[#092c22] hover:bg-[#f1dca9]"
          >
            Xem chi tiết &amp; lọc ngày
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-emerald-100/80">
              <span>Phạt trong tháng</span>
              <Gavel className="w-3.5 h-3.5 text-[#e7cf96]" />
            </div>
            <p className="text-2xl font-bold font-mono text-white mt-1">
              {stats.opsCurrentMonth.penaltyCount}
              <span className="text-xs font-sans font-normal text-emerald-100/75 ml-1">lần</span>
            </p>
            <p className="text-[11px] font-mono text-[#e7cf96] mt-0.5">
              Tổng {formatPenaltyDays(stats.opsCurrentMonth.totalPenaltyDays)} phạt
            </p>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-emerald-100/80">
              <span>Xin nghỉ</span>
              <CalendarOff className="w-3.5 h-3.5 text-[#e7cf96]" />
            </div>
            <p className="text-2xl font-bold font-mono text-white mt-1">
              {stats.opsCurrentMonth.leaveCount}
              <span className="text-xs font-sans font-normal text-emerald-100/75 ml-1">lần</span>
            </p>
            <p className="text-[11px] text-emerald-100/75 mt-0.5">
              Đánh dấu trực tiếp
            </p>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-emerald-100/80">
              <span>Xin đổi ca</span>
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#e7cf96]" />
            </div>
            <p className="text-2xl font-bold font-mono text-white mt-1">
              {stats.opsCurrentMonth.shiftSwapCount}
              <span className="text-xs font-sans font-normal text-emerald-100/75 ml-1">lần</span>
            </p>
            <p className="text-[11px] text-emerald-100/75 mt-0.5">
              Hỗ trợ đổi ca: {stats.opsCurrentMonth.swapSupportCount}
            </p>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-emerald-100/80">
              <span>CD cần lưu ý</span>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
            </div>
            <p className="text-2xl font-bold font-mono text-amber-300 mt-1">
              {stats.opsCurrentMonth.caddiesWithAlert}
              <span className="text-xs font-sans font-normal text-emerald-100/75 ml-1">CD</span>
            </p>
              <p className="text-[11px] text-emerald-100/75 mt-0.5">
              Vượt ngưỡng cảnh báo tháng
            </p>
          </div>
        </div>
        </div>
      </div>

      {/* Executive Action Queue, 6-Month Ops Trend & Mini 9-Box (strictly gated) */}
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

      {/* Phase 3 Active Cycle Progress Card */}
      {activeCycleSnippet && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#e7f3ee] text-[#0f4c3a]">
                <ClipboardCheck className="w-3 h-3" /> Kỳ Đánh giá đang mở
              </span>
              <span className="text-xs font-mono text-[#54665f]">
                {activeCycleSnippet.code}
              </span>
            </div>
            <p className="text-sm font-bold text-[#13221d]">
              {activeCycleSnippet.name}
            </p>
            <p className="text-xs text-[#54665f]">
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
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] shrink-0"
          >
            Mở Kỳ Đánh giá
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Top Alert Caddies Strip (Hiển thị nổi bật Mã số CD trước Họ tên) */}
      {stats.topAlertCaddies.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              CD vượt ngưỡng lưu ý ({stats.opsCurrentMonth.monthLabel})
            </h2>
            <Link
              href="/admin/ops"
              className="text-xs font-semibold text-[#0f4c3a] hover:underline"
            >
              Xem tất cả →
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {stats.topAlertCaddies.map((c) => (
              <Link
                key={c.employeeId}
                href={`/admin/employees/${c.employeeId}`}
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-amber-200/80 bg-amber-50/40 hover:bg-amber-50 transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CdCodeBadge code={c.cdCode} size="sm" />
                  <div className="min-w-0">
                    <p className="font-bold text-xs sm:text-sm text-[#13221d] truncate">
                      {c.fullName}
                    </p>
                    <p className="text-[11px] text-amber-900 font-medium truncate">
                      {c.alerts.join(" · ")}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-mono text-[#54665f] shrink-0">
                  {c.teamName}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* HR KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-2xs">
          <p className="text-xs text-[#54665f]">CD trong phạm vi</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-[#0f4c3a] mt-1">
            {stats.totalVisibleCaddies}
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            Tổng hồ sơ: {stats.totalVisibleEmployees} (gồm Ban QL/Đội)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-2xs">
          <p className="text-xs text-[#54665f]">Full-time / Part-time</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-[#13221d] mt-1">
            {stats.fullTime}
            <span className="text-base font-normal text-[#54665f]"> / {stats.partTime}</span>
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            Đang làm: {stats.activeCaddies} · Thử việc: {stats.probationCaddies}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-2xs">
          <p className="text-xs text-[#54665f]">Phân bổ Hạng A / B / C</p>
          <div className="flex items-baseline gap-2.5 mt-1.5 font-mono">
            {stats.byGrade.map((g) => (
              <span key={g.grade} className="text-sm">
                <strong className="text-[#0f4c3a] text-lg sm:text-xl">{g.count}</strong>
                <span className="text-xs text-[#54665f] ml-0.5">({g.grade})</span>
              </span>
            ))}
          </div>
          <p className="text-[11px] text-[#54665f] mt-1">
            Định hướng phát triển lên <strong>Caddie Master</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-2xs">
          <p className="text-xs text-[#54665f]">Kế hoạch Phát triển (IDP)</p>
          <div className="flex items-baseline gap-2 mt-1.5 font-mono">
            <strong className="text-[#0f4c3a] text-2xl sm:text-3xl">
              {idpHub.summary.completedCount}/{idpHub.summary.totalGoals}
            </strong>
            <span className="text-xs text-[#54665f]">mục tiêu xong</span>
          </div>
          <p className="text-[11px] text-[#54665f] mt-1 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0f4c3a]" />
            {idpHub.summary.overdueCount > 0
              ? `${idpHub.summary.overdueCount} mục tiêu quá hạn`
              : "Đúng tiến độ toàn bộ"}
          </p>
        </div>
      </div>

      {/* 4 Squads Breakdown: Mobile Cards + Desktop Table */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#eef1ed] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#13221d]">
              Cơ cấu 4 Tổ CD &amp; Tình hình Tháng hiện tại
            </h2>
            <p className="text-xs text-[#54665f]">
              {session.primaryRole === "caddy_supervisor"
                ? "Tổ trưởng chỉ quản lý & xem số liệu của riêng Tổ mình phụ trách."
                : "Ban điều hành: GOM Trần Thị Miên · Caddie Master Nguyễn Hoài Nam."}
            </p>
          </div>
          <Link
            href="/admin/employees"
            className="text-xs font-semibold text-[#0f4c3a] inline-flex items-center gap-1 hover:underline shrink-0"
          >
            Danh bạ
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#eef1ed]">
          {stats.byTeam
            .filter((t) => t.total > 0)
            .map((t) => (
              <div key={t.code} className="p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-sm text-[#13221d]">
                    {t.name}{" "}
                    <span className="font-mono text-xs text-[#54665f]">
                      ({t.total} CD)
                    </span>
                  </p>
                  {canSeeAnyTotalScore && t.avgScore !== null && (
                    <span className="font-mono font-bold text-[#0f4c3a]">
                      TB {t.avgScore.toFixed(2)}/5
                    </span>
                  )}
                </div>
                <p className="text-[#54665f]">
                  Hạng A: <strong>{t.gradeA}</strong> · B: <strong>{t.gradeB}</strong> · C:{" "}
                  <strong>{t.gradeC}</strong> · FT {t.fullTime} / PT {t.partTime}
                </p>
                <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 font-semibold">
                    Phạt: {t.penaltyCount} ({t.totalPenaltyDays}ng)
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold">
                    Nghỉ: {t.leaveCount}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 font-semibold">
                    Đổi ca: {t.shiftSwapCount}
                  </span>
                </div>
              </div>
            ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#f7f8f5] text-left text-xs font-semibold text-[#54665f] border-b border-[#e3e8e2]">
                <th className="px-5 py-3">Tổ</th>
                <th className="px-3 py-3 text-right">Tổng CD</th>
                <th className="px-3 py-3 text-right">Hạng A/B/C</th>
                <th className="px-3 py-3 text-right">Phạt (lần/ngày)</th>
                <th className="px-3 py-3 text-right">Xin nghỉ</th>
                <th className="px-3 py-3 text-right">Đổi ca</th>
                <th className="px-5 py-3 text-right">Điểm tổng TB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed] text-xs">
              {stats.byTeam.map((t) => (
                <tr key={t.code} className="hover:bg-[#f3f9f6]/40">
                  <td className="px-5 py-3.5 font-semibold text-sm text-[#13221d]">
                    {t.name}{" "}
                    <span className="font-mono text-xs text-[#54665f]">({t.code})</span>
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono font-bold text-sm">
                    {t.total}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono text-[#54665f]">
                    <span className="text-[#a87e29] font-semibold">{t.gradeA}</span> /{" "}
                    <span className="text-[#0f4c3a] font-semibold">{t.gradeB}</span> /{" "}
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
                  <td className="px-5 py-3.5 text-right font-mono">
                    {canSeeAnyTotalScore ? (
                      t.avgScore !== null ? (
                        <span className="font-semibold text-[#0f4c3a]">
                          {t.avgScore.toFixed(2)} / 5
                        </span>
                      ) : (
                        <span className="text-[#54665f]">Ngoài phạm vi</span>
                      )
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">
                        <Lock className="w-3 h-3" /> Đã ẩn
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit & Governance shortcut */}
      {stats.recentAuditCount !== null && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] flex items-center justify-center shrink-0">
              <ScrollText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#13221d]">
                Nhật ký Thao tác Hệ thống
              </h3>
              <p className="text-xs text-[#54665f] mt-0.5">
                Đang lưu <strong className="font-mono text-[#13221d]">{stats.recentAuditCount}</strong> bản ghi thay đổi hồ sơ, ghi nhận vận hành và phân quyền.
              </p>
            </div>
          </div>
          <Link
            href="/admin/audit-logs"
            className="text-xs font-semibold text-[#0f4c3a] border border-[#0f4c3a]/30 px-4 py-2 rounded-xl hover:bg-[#f3f9f6] self-start sm:self-center"
          >
            Xem Nhật ký →
          </Link>
        </div>
      )}
    </div>
  );
}
