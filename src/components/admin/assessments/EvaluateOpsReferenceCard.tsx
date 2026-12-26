"use client";

import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CalendarOff,
  Gavel,
  RefreshCw,
} from "lucide-react";
import { cn, formatDateVi, formatPenaltyDays } from "@/lib/utils";
import type { AttendanceMarkType, OpsReferenceSnapshot } from "@/types/domain";

const MARK_TYPE_LABEL: Record<
  AttendanceMarkType,
  { label: string; badgeClass: string }
> = {
  leave: {
    label: "Xin nghỉ",
    badgeClass: "bg-amber-100 text-amber-900",
  },
  shift_swap: {
    label: "Xin đổi ca",
    badgeClass: "bg-sky-100 text-sky-900",
  },
  caddie_change_guest: {
    label: "Khách đổi CD",
    badgeClass: "bg-rose-100 text-rose-900",
  },
  caddie_change_self: {
    label: "Tự xin đổi CD",
    badgeClass: "bg-violet-100 text-violet-900",
  },
};

export function EvaluateOpsReferenceCard({
  ops,
  layout = "horizontal",
  title,
}: {
  ops: OpsReferenceSnapshot;
  layout?: "horizontal" | "sidebar";
  title?: string;
}) {
  const isSidebar = layout === "sidebar";
  const marks = ops.recentAttendanceMarks ?? [];
  const caddieChangeTotal =
    ops.caddieChangeCount ??
    (ops.guestRequestedChangeCount ?? 0) + (ops.selfRequestedChangeCount ?? 0);

  return (
    <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-[#13221d] flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-[#0f4c3a] shrink-0" />
            {title || "Thống kê Phạt · Nghỉ · Đổi ca · Đổi CD trong kỳ"}
          </p>
          <p className="text-[11px] text-[#54665f] mt-0.5 font-mono">
            {formatDateVi(ops.fromDate)} → {formatDateVi(ops.toDate)}
          </p>
        </div>
        {ops.hasAlert && (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
            <AlertTriangle className="w-3 h-3" /> Vượt ngưỡng
          </span>
        )}
      </div>

      {/* 4 KPI tiles */}
      <div className={cn("grid gap-2 text-xs", isSidebar ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
        <div
          className={cn(
            "rounded-xl border p-2.5",
            ops.penaltyCount > 0
              ? "bg-red-50/70 border-red-200"
              : "bg-[#f7f8f5] border-[#e3e8e2]"
          )}
        >
          <p className="text-[10px] font-semibold text-red-900 flex items-center gap-1">
            <Gavel className="w-3 h-3" /> Phạt / Vi phạm
          </p>
          <p className="font-bold font-mono text-sm text-red-950 mt-0.5">
            {ops.penaltyCount} lần
          </p>
          <p className="text-[10px] text-[#54665f]">
            {formatPenaltyDays(ops.totalPenaltyDays)}
          </p>
        </div>

        <div
          className={cn(
            "rounded-xl border p-2.5",
            ops.leaveCount > 0
              ? "bg-amber-50/70 border-amber-200"
              : "bg-[#f7f8f5] border-[#e3e8e2]"
          )}
        >
          <p className="text-[10px] font-semibold text-amber-900 flex items-center gap-1">
            <CalendarOff className="w-3 h-3" /> Xin nghỉ
          </p>
          <p className="font-bold font-mono text-sm text-amber-950 mt-0.5">
            {ops.leaveCount} lần
          </p>
          <p className="text-[10px] text-[#54665f]">Trong kỳ đánh giá</p>
        </div>

        <div className="rounded-xl bg-sky-50/50 border border-sky-200/80 p-2.5">
          <p className="text-[10px] font-semibold text-sky-900 flex items-center gap-1">
            <ArrowLeftRight className="w-3 h-3" /> Đổi ca
          </p>
          <p className="font-bold font-mono text-sm text-sky-950 mt-0.5">
            {ops.shiftSwapCount} lần
          </p>
          <p className="text-[10px] text-emerald-800 font-medium">
            Hỗ trợ ca: {ops.swapSupportCount}
          </p>
        </div>

        <div
          className={cn(
            "rounded-xl border p-2.5",
            (ops.guestRequestedChangeCount ?? 0) > 0
              ? "bg-rose-50/70 border-rose-200"
              : "bg-[#f7f8f5] border-[#e3e8e2]"
          )}
        >
          <p className="text-[10px] font-semibold text-rose-900 flex items-center gap-1">
            <RefreshCw className="w-3 h-3" /> Đổi CD
          </p>
          <p className="font-bold font-mono text-sm text-rose-950 mt-0.5">
            {caddieChangeTotal} lượt
          </p>
          <p className="text-[10px] text-[#54665f]">
            Khách: <strong className="text-rose-900">{ops.guestRequestedChangeCount ?? 0}</strong> · Xin:{" "}
            <strong className="text-violet-900">{ops.selfRequestedChangeCount ?? 0}</strong>
          </p>
        </div>
      </div>

      {/* Detailed lists */}
      <div className={cn("grid gap-3 text-xs", isSidebar ? "grid-cols-1" : "md:grid-cols-2")}>
        {/* Penalties detail */}
        <div className="rounded-xl bg-red-50/40 border border-red-200/80 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="font-bold text-red-900 flex items-center gap-1.5">
              <Gavel className="w-3.5 h-3.5" /> Chi tiết Phạt / Vi phạm
            </p>
            <span className="font-mono font-bold text-red-950 text-[11px]">
              {ops.penaltyCount} phiếu
            </span>
          </div>
          {ops.recentPenalties.length > 0 ? (
            <div className="space-y-1.5 text-[11px] max-h-56 overflow-y-auto pr-1">
              {ops.recentPenalties.map((p) => (
                <div
                  key={p.id}
                  className="bg-white/80 rounded-lg border border-red-100 p-2 text-red-950 leading-relaxed"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-mono font-bold text-[10px] text-red-800">
                      {formatDateVi(p.incidentDate)}
                    </span>
                    <strong className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-900">
                      {p.penaltyMode === "custom" && p.customHandling
                        ? `Khác: ${p.customHandling}`
                        : formatPenaltyDays(p.effectivePenaltyDays)}
                    </strong>
                  </div>
                  <p className="mt-0.5">{p.violationContent}</p>
                  {p.supplementsCount > 0 && (
                    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[10px]">
                      +{p.supplementsCount} lần bổ sung xử lý
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[#54665f]">
              Không có phiếu phạt hiệu lực trong kỳ này.
            </p>
          )}
        </div>

        {/* Leave / Shift Swap / Caddie Change detail */}
        <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="font-bold text-[#13221d]">
              Chi tiết Nghỉ · Đổi ca · Đổi CD
            </p>
            <span className="font-mono text-[11px] font-semibold text-[#54665f]">
              {marks.length} lượt
            </span>
          </div>
          {marks.length > 0 ? (
            <div className="space-y-1.5 text-[11px] max-h-56 overflow-y-auto pr-1">
              {marks.map((m) => {
                const meta = MARK_TYPE_LABEL[m.markType] ?? {
                  label: m.markType,
                  badgeClass: "bg-stone-100 text-stone-800",
                };
                return (
                  <div
                    key={m.id}
                    className="bg-white rounded-lg border border-[#e3e8e2] p-2 leading-snug"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono font-bold text-[10px] text-[#13221d]">
                        {formatDateVi(m.markDate)}
                      </span>
                      <span
                        className={cn(
                          "text-[10px] font-bold px-1.5 py-0.5 rounded",
                          meta.badgeClass
                        )}
                      >
                        {meta.label}
                      </span>
                    </div>
                    {(m.reason || m.swapWithEmployeeName) && (
                      <p className="text-[#54665f] mt-0.5">
                        {m.swapWithEmployeeName
                          ? `Đổi cùng: ${m.swapWithEmployeeName}${m.reason ? ` · ${m.reason}` : ""}`
                          : m.reason}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-[#54665f]">
              Không ghi nhận lượt xin nghỉ, đổi ca hoặc đổi CD trong kỳ này.
            </p>
          )}
        </div>
      </div>

      {ops.alerts.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-950 space-y-0.5">
          <p className="font-bold">Lưu ý ngưỡng vận hành:</p>
          {ops.alerts.map((al, i) => (
            <p key={i}>• {al}</p>
          ))}
        </div>
      )}
    </div>
  );
}
