"use client";

import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarOff,
  Gavel,
  Handshake,
  Repeat2,
} from "lucide-react";
import { cn, formatDateVi, formatMonthLabelVi, formatPenaltyDays } from "@/lib/utils";
import type { OpsStatisticsResult } from "@/types/domain";
import type { PeriodMode } from "./types";

export function OpsKpiAndCharts({
  stats,
  loading,
  periodMode,
  selectedMonth,
  teamFilter,
  maxTrendValue,
  onTeamChange,
  onMonthChange,
  onOpenPenaltiesTab,
}: {
  stats: OpsStatisticsResult;
  loading: boolean;
  periodMode: PeriodMode;
  selectedMonth: string;
  teamFilter: string;
  maxTrendValue: number;
  onTeamChange: (teamId: string) => void;
  onMonthChange: (monthKey: string) => void;
  onOpenPenaltiesTab?: () => void;
}) {
  return (
    <>
      {/* KPI SUMMARY CARDS */}
      <div
        className={cn(
          "grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 transition",
          loading && "opacity-60"
        )}
      >
        <button
          type="button"
          onClick={onOpenPenaltiesTab}
          className="text-left bg-white rounded-2xl border border-red-200/80 p-4 shadow-xs hover:border-red-400 hover:bg-red-50/20 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Vi phạm / Phạt</p>
            <Gavel className="w-4 h-4 text-red-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-red-700 mt-1">
            {stats.totals.penaltyCount}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
              lần
            </span>
          </p>
          <p className="text-xs font-mono font-semibold text-red-800/85 mt-1">
            Tổng: {formatPenaltyDays(stats.totals.totalPenaltyDays)} phạt
          </p>
        </button>

        <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Xin nghỉ</p>
            <CalendarOff className="w-4 h-4 text-amber-700" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-amber-800 mt-1">
            {stats.totals.leaveCount}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
              lần
            </span>
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            Đánh dấu trực tiếp theo ngày
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-sky-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Xin đổi ca</p>
            <ArrowLeftRight className="w-4 h-4 text-sky-700" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-sky-800 mt-1">
            {stats.totals.shiftSwapCount}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
              lần
            </span>
          </p>
          <p className="text-[11px] text-emerald-700 font-medium mt-1 flex items-center gap-1">
            <Handshake className="w-3 h-3 shrink-0" />
            Hỗ trợ đổi ca: {stats.totals.swapSupportCount} lượt
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-violet-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Đổi CD phục vụ</p>
            <Repeat2 className="w-4 h-4 text-violet-700" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-violet-800 mt-1">
            {stats.totals.caddieChangeCount}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
              lượt
            </span>
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            Khách đổi: <strong className="text-rose-700">{stats.totals.guestRequestedChangeCount}</strong> · Xin đổi: <strong className="text-violet-800">{stats.totals.selfRequestedChangeCount}</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-xs col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Cảnh báo lưu ý</p>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-[#13221d] mt-1">
            {stats.totals.caddiesWithAlert}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
              / {stats.totals.caddiesInScope} CD
            </span>
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            {stats.totals.caddiesWithActivity} CD có phát sinh trong kỳ
          </p>
        </div>
      </div>

      {/* 4-TEAM BREAKDOWN + 6-MONTH TREND (Desktop side-by-side, Mobile stacked) */}
      <div className="grid lg:grid-cols-12 gap-4">
        {/* Team Summary */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#13221d]">
              Tổng hợp theo Tổ (
              {periodMode === "month"
                ? formatMonthLabelVi(selectedMonth)
                : `${formatDateVi(stats.fromDate)} – ${formatDateVi(stats.toDate)}`}
              )
            </h2>
            {teamFilter !== "all" && (
              <button
                type="button"
                onClick={() => onTeamChange("all")}
                className="text-xs font-semibold text-[#0f4c3a] hover:underline cursor-pointer"
              >
                Xem tất cả Tổ
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {stats.byTeam.map((t) => (
              <button
                key={t.teamId}
                type="button"
                onClick={() =>
                  onTeamChange(teamFilter === t.teamId ? "all" : t.teamId)
                }
                className={cn(
                  "text-left p-3 rounded-xl border transition cursor-pointer",
                  teamFilter === t.teamId
                    ? "border-[#0f4c3a] bg-[#f3f9f6] ring-1 ring-[#0f4c3a]/20"
                    : "border-[#eef1ed] bg-[#fafbf9] hover:border-[#0f4c3a]/40"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#13221d]">
                    {t.teamName}
                  </span>
                  <span className="text-[10px] font-mono text-[#54665f]">
                    {t.caddieCount} CD
                  </span>
                </div>
                <div className="mt-2 space-y-1 text-[11px] font-mono">
                  <p className="text-red-700">
                    Phạt: <strong>{t.penaltyCount}</strong> ({t.totalPenaltyDays}ng)
                  </p>
                  <p className="text-amber-800">
                    Nghỉ: <strong>{t.leaveCount}</strong> · Đổi ca:{" "}
                    <strong>{t.shiftSwapCount}</strong>
                  </p>
                  <p className="text-violet-800">
                    Đổi CD: <strong>{t.caddieChangeCount}</strong> (K:
                    {t.guestRequestedChangeCount}/X:{t.selfRequestedChangeCount})
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 6-Month Trend */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#13221d]">
              Xu hướng 6 tháng gần nhất
            </h2>
            <div className="flex items-center gap-2 text-[10px] text-[#54665f]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-red-500" /> Phạt
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Nghỉ
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-500" /> Đổi ca
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-violet-500" /> Đổi CD
              </span>
            </div>
          </div>
          <div className="space-y-2">
            {stats.monthlyTrend.map((pt) => {
              const total =
                pt.penaltyCount +
                pt.leaveCount +
                pt.shiftSwapCount +
                pt.caddieChangeCount;
              return (
                <button
                  key={pt.month}
                  type="button"
                  onClick={() => onMonthChange(pt.month)}
                  className={cn(
                    "w-full flex items-center gap-2.5 text-xs py-1 px-1.5 rounded-lg hover:bg-[#f3f9f6] cursor-pointer transition",
                    periodMode === "month" &&
                      selectedMonth === pt.month &&
                      "bg-[#f3f9f6] font-semibold"
                  )}
                >
                  <span className="w-16 text-left font-mono text-[11px] text-[#54665f] shrink-0">
                    {pt.label}
                  </span>
                  <div className="flex-1 h-3 rounded-full bg-stone-100 overflow-hidden flex">
                    {pt.penaltyCount > 0 && (
                      <div
                        style={{
                          width: `${(pt.penaltyCount / maxTrendValue) * 100}%`,
                        }}
                        className="bg-red-500 h-full"
                      />
                    )}
                    {pt.leaveCount > 0 && (
                      <div
                        style={{
                          width: `${(pt.leaveCount / maxTrendValue) * 100}%`,
                        }}
                        className="bg-amber-400 h-full"
                      />
                    )}
                    {pt.shiftSwapCount > 0 && (
                      <div
                        style={{
                          width: `${(pt.shiftSwapCount / maxTrendValue) * 100}%`,
                        }}
                        className="bg-sky-500 h-full"
                      />
                    )}
                    {pt.caddieChangeCount > 0 && (
                      <div
                        style={{
                          width: `${(pt.caddieChangeCount / maxTrendValue) * 100}%`,
                        }}
                        className="bg-violet-500 h-full"
                      />
                    )}
                  </div>
                  <span className="w-20 text-right font-mono text-[11px] text-[#13221d] shrink-0">
                    {total} ({pt.totalPenaltyDays}ng)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
