"use client";

import Link from "next/link";
import { AlertTriangle, Handshake, Plus } from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { cn, formatPenaltyDays } from "@/lib/utils";
import type { OpsCaddieSummary } from "@/types/domain";
import type { QuickActionType } from "./types";

export function OpsSummaryTab({
  filteredSummary,
  canWrite,
  onOpenQuickModal,
}: {
  filteredSummary: OpsCaddieSummary[];
  canWrite: boolean;
  onOpenQuickModal: (type: QuickActionType, preselectEmpId?: string) => void;
}) {
  return (
    <>
      {/* Mobile Card List (< md) */}
      <div className="md:hidden space-y-2.5">
        {filteredSummary.map((c) => (
          <div
            key={c.employeeId}
            className={cn(
              "bg-white rounded-2xl border p-3.5 shadow-2xs space-y-2.5",
              c.hasAlert ? "border-amber-300 bg-amber-50/25" : "border-[#e3e8e2]"
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <Link
                href={`/admin/employees/${c.employeeId}`}
                className="flex items-center gap-2.5 min-w-0"
              >
                <CdCodeBadge code={c.cdCode} size="md" />
                <div className="min-w-0">
                  <p className="font-bold text-sm text-[#13221d] truncate">
                    {c.fullName}
                  </p>
                  <p className="text-[11px] text-[#54665f]">
                    {c.teamName || "—"}
                    {c.caddieGrade ? ` · Hạng ${c.caddieGrade}` : ""}
                  </p>
                </div>
              </Link>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => onOpenQuickModal("leave", c.employeeId)}
                  className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-[#e7f3ee] text-[#0f4c3a] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Đánh dấu
                </button>
              )}
            </div>

            {c.hasAlert && (
              <div className="flex flex-wrap gap-1">
                {c.alerts.map((al) => (
                  <span
                    key={al}
                    className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"
                  >
                    <AlertTriangle className="w-3 h-3" />
                    {al}
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-5 gap-1.5 text-center pt-1">
              <div className="rounded-xl bg-red-50/70 px-1.5 py-2">
                <p className="text-[10px] text-red-700">Lần phạt</p>
                <p className="font-mono font-bold text-sm text-red-800">
                  {c.penaltyCount}
                </p>
              </div>
              <div className="rounded-xl bg-red-50/70 px-1.5 py-2">
                <p className="text-[10px] text-red-700">Ngày phạt</p>
                <p className="font-mono font-bold text-sm text-red-800">
                  {c.totalPenaltyDays}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50/80 px-1.5 py-2">
                <p className="text-[10px] text-amber-800">Xin nghỉ</p>
                <p className="font-mono font-bold text-sm text-amber-900">
                  {c.leaveCount}
                </p>
              </div>
              <div className="rounded-xl bg-sky-50/80 px-1.5 py-2">
                <p className="text-[10px] text-sky-800">Đổi ca</p>
                <p className="font-mono font-bold text-sm text-sky-900">
                  {c.shiftSwapCount}
                </p>
              </div>
              <div className="rounded-xl bg-violet-50/80 px-1.5 py-2">
                <p className="text-[10px] text-violet-800">Đổi CD</p>
                <p className="font-mono font-bold text-sm text-violet-900">
                  {c.caddieChangeCount}
                </p>
              </div>
            </div>

            {c.caddieChangeCount > 0 && (
              <p className="text-[11px] text-violet-900 font-medium">
                Đổi CD phục vụ khách: Bị khách đòi đổi <strong>{c.guestRequestedChangeCount}</strong> · Xin đổi <strong>{c.selfRequestedChangeCount}</strong>
              </p>
            )}

            {c.swapSupportCount > 0 && (
              <p className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                <Handshake className="w-3.5 h-3.5" />
                Đã hỗ trợ đổi ca hộ đồng nghiệp: {c.swapSupportCount} lần
              </p>
            )}
          </div>
        ))}
        {filteredSummary.length === 0 && (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center text-sm text-[#54665f]">
            Không có CD nào khớp bộ lọc trong khoảng thời gian này.
          </div>
        )}
      </div>

      {/* Desktop Professional Table (md+) */}
      <div className="hidden md:block bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[#54665f] font-semibold">
                <th className="px-4 py-3">Mã số CD &amp; Họ tên</th>
                <th className="px-3 py-3">Tổ / Hạng</th>
                <th className="px-3 py-3 text-right">Lần phạt</th>
                <th className="px-3 py-3 text-right">Số ngày phạt</th>
                <th className="px-3 py-3 text-right">Xin nghỉ</th>
                <th className="px-3 py-3 text-right">Xin đổi ca</th>
                <th className="px-3 py-3 text-right">Hỗ trợ đổi ca</th>
                <th className="px-3 py-3 text-right">Khách đòi đổi</th>
                <th className="px-3 py-3 text-right">Xin đổi CD</th>
                <th className="px-3 py-3">Cảnh báo lưu ý</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {filteredSummary.map((c) => (
                <tr
                  key={c.employeeId}
                  className={cn(
                    "hover:bg-[#f3f9f6]/50 transition",
                    c.hasAlert && "bg-amber-50/30"
                  )}
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/employees/${c.employeeId}`}
                      className="inline-flex items-center gap-2.5 group"
                    >
                      <CdCodeBadge code={c.cdCode} size="sm" />
                      <span className="font-semibold text-sm text-[#13221d] group-hover:text-[#0f4c3a] group-hover:underline">
                        {c.fullName}
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap text-[#54665f]">
                    <span className="font-semibold text-[#13221d]">
                      {c.teamName || "—"}
                    </span>
                    {c.caddieGrade && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#fbf4e4] text-[#a87e29] font-semibold text-[10px]">
                        Hạng {c.caddieGrade}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span
                      className={cn(
                        "font-bold",
                        c.penaltyCount > 0 ? "text-red-700" : "text-stone-400"
                      )}
                    >
                      {c.penaltyCount}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span
                      className={cn(
                        "font-bold",
                        c.totalPenaltyDays > 0 ? "text-red-700" : "text-stone-400"
                      )}
                    >
                      {c.totalPenaltyDays > 0
                        ? formatPenaltyDays(c.totalPenaltyDays)
                        : "0"}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span
                      className={cn(
                        "font-bold",
                        c.leaveCount > 0 ? "text-amber-800" : "text-stone-400"
                      )}
                    >
                      {c.leaveCount}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span
                      className={cn(
                        "font-bold",
                        c.shiftSwapCount > 0 ? "text-sky-800" : "text-stone-400"
                      )}
                    >
                      {c.shiftSwapCount}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    {c.swapSupportCount > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold">
                        +{c.swapSupportCount}
                      </span>
                    ) : (
                      <span className="text-stone-400">0</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span
                      className={cn(
                        "font-bold",
                        c.guestRequestedChangeCount > 0
                          ? "text-rose-700"
                          : "text-stone-400"
                      )}
                    >
                      {c.guestRequestedChangeCount}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono">
                    <span
                      className={cn(
                        "font-bold",
                        c.selfRequestedChangeCount > 0
                          ? "text-violet-800"
                          : "text-stone-400"
                      )}
                    >
                      {c.selfRequestedChangeCount}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {c.hasAlert ? (
                      <div className="flex flex-wrap gap-1">
                        {c.alerts.map((al) => (
                          <span
                            key={al}
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            {al}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-emerald-700">
                        Bình thường
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => onOpenQuickModal("leave", c.employeeId)}
                          className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#e7f3ee] text-[#0f4c3a] hover:bg-[#d5ebe2] cursor-pointer"
                        >
                          + Đánh dấu
                        </button>
                      )}
                      <Link
                        href={`/admin/employees/${c.employeeId}`}
                        className="font-semibold text-[#0f4c3a] hover:underline"
                      >
                        Hồ sơ →
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredSummary.length === 0 && (
                <tr>
                  <td
                    colSpan={11}
                    className="px-4 py-10 text-center text-sm text-[#54665f]"
                  >
                    Không có CD nào khớp bộ lọc trong khoảng thời gian đã chọn.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
