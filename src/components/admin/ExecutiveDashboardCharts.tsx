import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ClipboardCheck,
  FileText,
  Gavel,
  GraduationCap,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type { NineBoxCode, OpsMonthlyTrendPoint } from "@/types/domain";

export interface ExecutiveTalentSummary {
  totalMapped: number;
  boxCounts: Record<NineBoxCode, number>;
  totalSlots: number;
  zeroCandidateCount: number;
  pendingSuccessionApprovals: number;
}

export function ExecutiveDashboardCharts({
  opsMonthlyTrend,
  actionItems,
  executiveTalent,
}: {
  opsMonthlyTrend: OpsMonthlyTrendPoint[];
  actionItems: {
    caddiesWithAlert: number;
    pendingPenaltySupplements: number;
    idpOverdueCount: number;
    activeCycleDiscrepancy: number;
    activeCycleName: string | null;
  };
  executiveTalent: ExecutiveTalentSummary | null;
}) {
  const maxTrendValue = Math.max(
    1,
    ...opsMonthlyTrend.map((pt) =>
      Math.max(pt.penaltyCount, pt.leaveCount, pt.shiftSwapCount)
    )
  );

  const starAndHighPotCount = executiveTalent
    ? (executiveTalent.boxCounts.B9 || 0) +
      (executiveTalent.boxCounts.B8 || 0) +
      (executiveTalent.boxCounts.B6 || 0)
    : 0;
  const watchListCount = executiveTalent
    ? (executiveTalent.boxCounts.B1 || 0) + (executiveTalent.boxCounts.B4 || 0)
    : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Executive Action Queue: Việc cần quyết hôm nay */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4c3a] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#a87e29]" />
              Hàng đợi Điều hành · Việc cần quyết hôm nay
            </p>
            <p className="text-xs text-[#54665f] mt-0.5">
              Tổng hợp nhanh các điểm nóng cần xử lý trong phạm vi quản lý của bạn
            </p>
          </div>
          {executiveTalent && (
            <Link
              href="/admin/reports/executive"
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-[#fbf4e4] text-[#8a6518] border border-[#ecd9ae] hover:bg-[#f6e8c6] transition"
            >
              <FileText className="w-3.5 h-3.5" />
              Báo cáo Điều hành PDF
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <Link
            href="/admin/ops"
            className="group p-3.5 rounded-xl border border-[#e3e8e2] hover:border-[#0f4c3a]/40 hover:bg-[#f3f9f6]/60 transition flex items-start justify-between gap-2"
          >
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#54665f]">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                CD vượt ngưỡng tháng
              </span>
              <p className="text-xl font-bold font-mono text-[#13221d]">
                {actionItems.caddiesWithAlert}
                <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
                  CD
                </span>
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-[#0f4c3a] shrink-0 mt-1" />
          </Link>

          <Link
            href="/admin/ops"
            className="group p-3.5 rounded-xl border border-[#e3e8e2] hover:border-[#0f4c3a]/40 hover:bg-[#f3f9f6]/60 transition flex items-start justify-between gap-2"
          >
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#54665f]">
                <Gavel className="w-3.5 h-3.5 text-red-600" />
                Phạt chờ bổ sung xử lý
              </span>
              <p className="text-xl font-bold font-mono text-[#13221d]">
                {actionItems.pendingPenaltySupplements}
                <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
                  hồ sơ
                </span>
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-[#0f4c3a] shrink-0 mt-1" />
          </Link>

          <Link
            href="/admin/idp"
            className="group p-3.5 rounded-xl border border-[#e3e8e2] hover:border-[#0f4c3a]/40 hover:bg-[#f3f9f6]/60 transition flex items-start justify-between gap-2"
          >
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#54665f]">
                <GraduationCap className="w-3.5 h-3.5 text-[#0f4c3a]" />
                Mục tiêu IDP quá hạn
              </span>
              <p className="text-xl font-bold font-mono text-red-700">
                {actionItems.idpOverdueCount}
                <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
                  mục tiêu
                </span>
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-[#0f4c3a] shrink-0 mt-1" />
          </Link>

          <Link
            href="/admin/assessments"
            className="group p-3.5 rounded-xl border border-[#e3e8e2] hover:border-[#0f4c3a]/40 hover:bg-[#f3f9f6]/60 transition flex items-start justify-between gap-2"
          >
            <div className="space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#54665f]">
                <ClipboardCheck className="w-3.5 h-3.5 text-[#0f4c3a]" />
                Phiếu lệch điểm ≥ 0.75
              </span>
              <p className="text-xl font-bold font-mono text-[#13221d]">
                {actionItems.activeCycleDiscrepancy}
                <span className="text-xs font-sans font-normal text-[#54665f] ml-1 truncate">
                  {actionItems.activeCycleName ? "phiếu" : "(chưa mở kỳ)"}
                </span>
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-[#0f4c3a] shrink-0 mt-1" />
          </Link>
        </div>

        {executiveTalent &&
          (executiveTalent.zeroCandidateCount > 0 ||
            executiveTalent.pendingSuccessionApprovals > 0) && (
            <div className="pt-1 grid sm:grid-cols-2 gap-2.5">
              <Link
                href="/admin/talent"
                className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2 text-xs hover:bg-amber-50 transition"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-amber-950">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  Kế nhiệm chưa có ứng viên:{" "}
                  <strong className="font-mono">
                    {executiveTalent.zeroCandidateCount}
                  </strong>{" "}
                  / {executiveTalent.totalSlots} vị trí quản lý
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-amber-800 shrink-0" />
              </Link>

              <Link
                href="/admin/talent"
                className="p-3 rounded-xl bg-[#f3f9f6] border border-[#cde3d8] flex items-center justify-between gap-2 text-xs hover:bg-[#e7f3ee] transition"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[#092c22]">
                  <TrendingUp className="w-4 h-4 text-[#0f4c3a] shrink-0" />
                  Đề cử kế nhiệm chờ GOM duyệt:{" "}
                  <strong className="font-mono">
                    {executiveTalent.pendingSuccessionApprovals}
                  </strong>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#0f4c3a] shrink-0" />
              </Link>
            </div>
          )}
      </div>

      {/* 6-Month Ops Trend + Mini 9-Box Summary (9-Box only for GOM / CD Master) */}
      <div
        className={`grid gap-4 ${
          executiveTalent ? "lg:grid-cols-12" : "grid-cols-1"
        }`}
      >
        <div
          className={`bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-xs space-y-4 ${
            executiveTalent ? "lg:col-span-7" : ""
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#0f4c3a]" />
                Xu hướng Phạt · Nghỉ · Đổi ca (6 tháng gần nhất)
              </h2>
              <p className="text-[11px] text-[#54665f]">
                Biểu đồ tần suất theo tháng trong phạm vi quản lý
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1 text-[#13221d]">
                <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                Phạt
              </span>
              <span className="inline-flex items-center gap-1 text-[#13221d]">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                Nghỉ
              </span>
              <span className="inline-flex items-center gap-1 text-[#13221d]">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-600 inline-block" />
                Đổi ca
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end pt-2">
            {opsMonthlyTrend.map((pt) => {
              const pHeight = Math.max(
                pt.penaltyCount > 0 ? 12 : 4,
                Math.round((pt.penaltyCount / maxTrendValue) * 96)
              );
              const lHeight = Math.max(
                pt.leaveCount > 0 ? 12 : 4,
                Math.round((pt.leaveCount / maxTrendValue) * 96)
              );
              const sHeight = Math.max(
                pt.shiftSwapCount > 0 ? 12 : 4,
                Math.round((pt.shiftSwapCount / maxTrendValue) * 96)
              );
              return (
                <div key={pt.month} className="flex flex-col items-center gap-1.5">
                  <div className="w-full h-28 flex items-end justify-center gap-1 bg-[#f7f8f5] rounded-xl px-1.5 pb-1.5 border border-[#eef1ed]">
                    <div
                      title={`Phạt: ${pt.penaltyCount} (${pt.totalPenaltyDays} ngày)`}
                      style={{ height: `${pHeight}%` }}
                      className="w-2.5 sm:w-3 rounded-t bg-red-600 transition-all"
                    />
                    <div
                      title={`Xin nghỉ: ${pt.leaveCount}`}
                      style={{ height: `${lHeight}%` }}
                      className="w-2.5 sm:w-3 rounded-t bg-amber-500 transition-all"
                    />
                    <div
                      title={`Xin đổi ca: ${pt.shiftSwapCount}`}
                      style={{ height: `${sHeight}%` }}
                      className="w-2.5 sm:w-3 rounded-t bg-sky-600 transition-all"
                    />
                  </div>
                  <div className="text-center">
                    <p className="text-[11px] font-bold font-mono text-[#13221d]">
                      {pt.label}
                    </p>
                    <p className="text-[10px] font-mono text-[#54665f]">
                      {pt.penaltyCount}/{pt.leaveCount}/{pt.shiftSwapCount}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {executiveTalent && (
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-[#0f4c3a]" />
                  Tổng quan 9-Box &amp; Kế nhiệm
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#fbf4e4] text-[#8a6518] border border-[#ecd9ae]">
                  GOM / CD Master
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-[#f7f8f5] border border-[#eef1ed]">
                  <p className="text-[10px] text-[#54665f]">Đã xếp 9-Box</p>
                  <p className="text-lg font-bold font-mono text-[#13221d]">
                    {executiveTalent.totalMapped}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <p className="text-[10px] text-emerald-800">Nhóm Sao / Cao</p>
                  <p className="text-lg font-bold font-mono text-[#0f4c3a]">
                    {starAndHighPotCount}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200">
                  <p className="text-[10px] text-red-800">Cần theo dõi</p>
                  <p className="text-lg font-bold font-mono text-red-700">
                    {watchListCount}
                  </p>
                </div>
              </div>

              {/* Mini 3x3 Heat Grid */}
              <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-xs">
                {(["B7", "B8", "B9", "B4", "B5", "B6", "B1", "B2", "B3"] as NineBoxCode[]).map(
                  (code) => (
                    <div
                      key={code}
                      className={`py-1.5 px-2 rounded-lg border ${
                        code === "B9" || code === "B8" || code === "B6"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : code === "B1" || code === "B4"
                            ? "bg-amber-50 border-amber-200 text-amber-900"
                            : "bg-stone-50 border-stone-200 text-stone-700"
                      }`}
                    >
                      <span className="text-[10px] text-stone-500 mr-1">
                        {code}
                      </span>
                      <strong>{executiveTalent.boxCounts[code] || 0}</strong>
                    </div>
                  )
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#eef1ed]">
              <Link
                href="/admin/talent"
                className="text-xs font-bold text-[#0f4c3a] hover:underline inline-flex items-center gap-1"
              >
                Mở Ma trận 9-Box &amp; Kế nhiệm
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/admin/reports/executive"
                className="text-xs font-semibold text-[#54665f] hover:text-[#13221d]"
              >
                PDF Điều hành →
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
