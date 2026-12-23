"use client";

import { AlertTriangle, CalendarClock, Gavel } from "lucide-react";
import { formatDateVi, formatPenaltyDays } from "@/lib/utils";
import type { OpsReferenceSnapshot } from "@/types/domain";

export function EvaluateOpsReferenceCard({ ops }: { ops: OpsReferenceSnapshot }) {
  return (
    <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-[#13221d] flex items-center gap-1.5">
          <CalendarClock className="w-4 h-4 text-[#0f4c3a]" />
          Dữ liệu tham chiếu Kỷ luật trong kỳ ({formatDateVi(ops.fromDate)} →{" "}
          {formatDateVi(ops.toDate)})
        </p>
        {ops.hasAlert && (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
            <AlertTriangle className="w-3 h-3" /> Vượt ngưỡng mềm
          </span>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-3 text-xs">
        {/* Primary: Penalties */}
        <div className="rounded-xl bg-red-50/40 border border-red-200/80 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="font-bold text-red-900 flex items-center gap-1.5">
              <Gavel className="w-3.5 h-3.5" /> Phạt / Vi phạm (Tiêu chí chính)
            </p>
            <span className="font-mono font-bold text-red-950">
              {ops.penaltyCount} lần · {formatPenaltyDays(ops.totalPenaltyDays)}
            </span>
          </div>
          {ops.recentPenalties.length > 0 ? (
            <div className="space-y-1 text-[11px]">
              {ops.recentPenalties.map((p) => (
                <p key={p.id} className="text-red-950 leading-relaxed">
                  •{" "}
                  <span className="font-mono">{formatDateVi(p.incidentDate)}</span>:{" "}
                  {p.violationContent} —{" "}
                  <strong>
                    {p.penaltyMode === "custom" && p.customHandling
                      ? `Khác: ${p.customHandling}`
                      : formatPenaltyDays(p.effectivePenaltyDays)}
                  </strong>
                  {p.supplementsCount > 0 && (
                    <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                      +{p.supplementsCount} bổ sung
                    </span>
                  )}
                </p>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[#54665f]">
              Không ghi nhận phiếu phạt hiệu lực trong kỳ.
            </p>
          )}
        </div>

        {/* Secondary: Leave, Shift Swap & Caddie Change */}
        <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="font-bold text-[#13221d]">
              Xin nghỉ · Đổi ca · Đổi CD (Tiêu chí phụ)
            </p>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-[#d6ddd5] text-[#54665f]">
              Chỉ tham khảo phụ
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div className="rounded-lg bg-white border border-[#e3e8e2] p-2">
              <p className="text-[10px] text-[#54665f]">Xin nghỉ</p>
              <p className="font-bold font-mono text-[#13221d] mt-0.5">
                {ops.leaveCount} lần
              </p>
            </div>
            <div className="rounded-lg bg-white border border-[#e3e8e2] p-2">
              <p className="text-[10px] text-[#54665f]">Xin đổi ca</p>
              <p className="font-bold font-mono text-[#13221d] mt-0.5">
                {ops.shiftSwapCount} lần
              </p>
            </div>
            <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-2">
              <p className="text-[10px] text-emerald-900">Hỗ trợ ca</p>
              <p className="font-bold font-mono text-emerald-900 mt-0.5">
                {ops.swapSupportCount} lần
              </p>
            </div>
            <div className="rounded-lg bg-rose-50/70 border border-rose-200 p-2">
              <p className="text-[10px] text-rose-900">Khách đòi đổi</p>
              <p className="font-bold font-mono text-rose-900 mt-0.5">
                {ops.guestRequestedChangeCount ?? 0} lượt
              </p>
            </div>
            <div className="rounded-lg bg-violet-50/70 border border-violet-200 p-2">
              <p className="text-[10px] text-violet-900">Xin đổi CD</p>
              <p className="font-bold font-mono text-violet-900 mt-0.5">
                {ops.selfRequestedChangeCount ?? 0} lượt
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
