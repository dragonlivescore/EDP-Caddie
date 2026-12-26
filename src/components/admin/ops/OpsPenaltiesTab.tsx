"use client";

import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Gavel,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import type { PenaltyStatusCounts } from "@/lib/data/repository-types";
import {
  PENALTY_STATUS_META,
  PENALTY_STATUS_OPTIONS,
  normalizePenaltyStatus,
} from "@/lib/ops/penalty-status";
import { cn, formatDateVi, formatPenaltyDays } from "@/lib/utils";
import type { PenaltyRecordView, PenaltyStatus } from "@/types/domain";
import type { VoidTargetState } from "./types";

export type PenaltyScopeMode = "all" | "period";
export type PenaltyStatusFilter = "all" | PenaltyStatus;

export function OpsPenaltiesTab({
  filteredPenalties,
  statusCounts,
  totalPenaltyDays,
  loading,
  canWrite,
  scopeMode,
  onScopeModeChange,
  periodLabel,
  searchQuery,
  onSearchQueryChange,
  statusFilter,
  onStatusFilterChange,
  updatingStatusIds,
  onUpdateStatus,
  onSelectSupplement,
  onSelectVoid,
  onOpenNewPenalty,
}: {
  filteredPenalties: PenaltyRecordView[];
  statusCounts: PenaltyStatusCounts;
  totalPenaltyDays: number;
  loading: boolean;
  canWrite: boolean;
  scopeMode: PenaltyScopeMode;
  onScopeModeChange: (mode: PenaltyScopeMode) => void;
  periodLabel: string;
  searchQuery: string;
  onSearchQueryChange: (v: string) => void;
  statusFilter: PenaltyStatusFilter;
  onStatusFilterChange: (s: PenaltyStatusFilter) => void;
  updatingStatusIds: Record<string, boolean>;
  onUpdateStatus: (penaltyId: string, nextStatus: PenaltyStatus) => void;
  onSelectSupplement: (penalty: PenaltyRecordView) => void;
  onSelectVoid: (target: VoidTargetState) => void;
  onOpenNewPenalty: () => void;
}) {
  const filterTabs: Array<{
    key: PenaltyStatusFilter;
    label: string;
    count: number;
    activeClass: string;
  }> = [
    {
      key: "all",
      label: "Tất cả",
      count: statusCounts.all,
      activeClass: "bg-[#0f4c3a] text-white border-[#0f4c3a]",
    },
    ...PENALTY_STATUS_OPTIONS.map((opt) => ({
      key: opt.value as PenaltyStatusFilter,
      label: opt.label,
      count: statusCounts[opt.value],
      activeClass: opt.activeButtonClass,
    })),
  ];

  const hasActiveFilters = Boolean(searchQuery.trim() || statusFilter !== "all");

  return (
    <div className="space-y-3">
      {/* DEDICATED PENALTY LIST HEADER & FILTER BAR */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#13221d] flex items-center gap-2">
              <Gavel className="w-4 h-4 text-red-700 shrink-0" />
              <span>Danh sách biên bản phạt ({filteredPenalties.length})</span>
              {loading && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0f4c3a]" />
              )}
            </h2>
            <p className="text-[11px] sm:text-xs text-[#54665f] mt-0.5">
              Tổng số ngày phạt theo bộ lọc:{" "}
              <strong className="font-mono text-red-700">
                {formatPenaltyDays(totalPenaltyDays)}
              </strong>{" "}
              ·{" "}
              {scopeMode === "all"
                ? "Đang liệt kê toàn bộ biên bản phạt trong phạm vi"
                : `Đang lọc trong kỳ: ${periodLabel}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-[#f3f5f2] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => onScopeModeChange("all")}
                className={cn(
                  "px-2.5 py-1.5 rounded-lg cursor-pointer transition",
                  scopeMode === "all"
                    ? "bg-[#0f4c3a] text-white shadow-xs"
                    : "text-[#54665f] hover:text-[#13221d]"
                )}
              >
                Tất cả biên bản
              </button>
              <button
                type="button"
                onClick={() => onScopeModeChange("period")}
                className={cn(
                  "px-2.5 py-1.5 rounded-lg cursor-pointer transition",
                  scopeMode === "period"
                    ? "bg-[#0f4c3a] text-white shadow-xs"
                    : "text-[#54665f] hover:text-[#13221d]"
                )}
              >
                Trong kỳ chọn
              </button>
            </div>

            {canWrite && (
              <button
                type="button"
                onClick={onOpenNewPenalty}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer transition shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Ghi phạt mới
              </button>
            )}
          </div>
        </div>

        {/* Name/CD Search + Status Filter Pills */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 pt-2 border-t border-[#eef1ed]">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#54665f] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Lọc theo tên CD, mã CD (VD: 03, 78) hoặc nội dung lỗi..."
              aria-label="Lọc danh sách phạt theo tên CD hoặc nội dung lỗi"
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-xl border border-[#d6ddd5] bg-[#fafbf9] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/20 focus:border-[#0f4c3a]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Xóa từ khóa lọc phạt"
                onClick={() => onSearchQueryChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#54665f] hover:text-[#13221d] p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {filterTabs.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => onStatusFilterChange(opt.key)}
                className={cn(
                  "px-3 py-1.5 rounded-full font-semibold border transition cursor-pointer",
                  statusFilter === opt.key
                    ? `${opt.activeClass} shadow-2xs`
                    : "bg-white border-[#d6ddd5] text-[#54665f] hover:bg-stone-50"
                )}
              >
                {opt.label}{" "}
                <span className="font-mono text-[11px] opacity-90">
                  ({opt.count})
                </span>
              </button>
            ))}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  onSearchQueryChange("");
                  onStatusFilterChange("all");
                }}
                className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-[#0f4c3a] hover:bg-[#f3f9f6] cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            )}
          </div>
        </div>
      </div>

      {/* DESKTOP TABLE VIEW (lg+) */}
      <div className="hidden lg:block bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[#54665f] font-semibold">
                <th className="px-4 py-3">CD &amp; Tổ</th>
                <th className="px-3 py-3 whitespace-nowrap">Ngày lỗi</th>
                <th className="px-3 py-3">Nội dung lỗi &amp; Xử lý</th>
                <th className="px-3 py-3 whitespace-nowrap">Trạng thái</th>
                <th className="px-3 py-3 whitespace-nowrap">Người ghi nhận</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {filteredPenalties.map((p) => {
                const statusKey = normalizePenaltyStatus(p.violationStatus);
                const statusMeta = PENALTY_STATUS_META[statusKey];
                const isUpdating = Boolean(updatingStatusIds[p.id]);
                return (
                  <tr key={p.id} className="hover:bg-[#fafbf9] align-top">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <CdCodeBadge code={p.employeeCdCode} size="sm" />
                        <div className="min-w-0">
                          <Link
                            href={`/admin/employees/${p.employeeId}`}
                            className="font-bold text-sm text-[#13221d] hover:text-[#0f4c3a] hover:underline block"
                          >
                            {p.employeeName}
                          </Link>
                          <span className="text-[11px] text-[#54665f]">
                            {p.teamName || "—"}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 whitespace-nowrap font-mono text-[#13221d]">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-[#54665f]" />
                        {formatDateVi(p.incidentDate)}
                      </span>
                    </td>
                    <td className="px-3 py-3.5 max-w-md space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {p.penaltyMode === "custom" ? (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                            XỬ LÝ KHÁC
                            {p.effectivePenaltyDays > 0
                              ? ` (+${formatPenaltyDays(p.effectivePenaltyDays)})`
                              : ""}
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800">
                            {formatPenaltyDays(p.effectivePenaltyDays)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-[#13221d] leading-snug">
                        {p.violationContent}
                      </p>
                      {p.customHandling && (
                        <p className="text-[11px] bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 text-amber-950">
                          <strong>Hình thức xử lý:</strong> {p.customHandling}
                        </p>
                      )}
                      {p.supplements.length > 0 && (
                        <div className="pl-2.5 border-l-2 border-[#0f4c3a]/40 space-y-1">
                          {p.supplements.map((s) => (
                            <p key={s.id} className="text-[11px] text-[#13221d]">
                              <strong className="text-[#0f4c3a]">
                                [Bổ sung{" "}
                                {s.supplementMode === "custom"
                                  ? s.customHandling
                                  : `+${formatPenaltyDays(s.additionalPenaltyDays)}`}
                                ]
                              </strong>{" "}
                              {s.reason}{" "}
                              <span className="text-[#54665f]">
                                ({s.recordedByName})
                              </span>
                            </p>
                          ))}
                        </div>
                      )}
                      {p.notes && (
                        <p className="text-[11px] text-[#54665f]">
                          Ghi chú: {p.notes}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1.5">
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 ${statusMeta.badgeClass}`}
                        >
                          {isUpdating && (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          )}
                          {statusMeta.label}
                        </span>
                        {p.canSupplement && (
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Chuyển trạng thái biên bản phạt của ${p.employeeName}`}
                              disabled={isUpdating}
                              value={statusKey}
                              onChange={(e) =>
                                onUpdateStatus(
                                  p.id,
                                  e.target.value as PenaltyStatus
                                )
                              }
                              className="text-[11px] font-semibold px-2 py-1 rounded-lg border border-[#d6ddd5] bg-white text-[#13221d] cursor-pointer focus:outline-none focus:border-[#0f4c3a] disabled:opacity-50"
                            >
                              {PENALTY_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {statusKey !== "resolved" && (
                              <button
                                type="button"
                                disabled={isUpdating}
                                title="Chuyển nhanh sang Đã xử lý"
                                onClick={() => onUpdateStatus(p.id, "resolved")}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Xong
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 whitespace-nowrap text-[#54665f]">
                      <p className="font-semibold text-[#13221d]">
                        {p.recordedByName}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {p.canSupplement && (
                          <button
                            type="button"
                            onClick={() => onSelectSupplement(p)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f4c3a] hover:bg-[#f3f9f6] px-2.5 py-1.5 rounded-lg border border-[#0f4c3a]/30 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Bổ sung
                          </button>
                        )}
                        {p.canVoid && (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectVoid({
                                kind: "penalty",
                                recordId: p.id,
                                label: `Phạt CD ${p.employeeCdCode ?? ""} (${formatPenaltyDays(p.effectivePenaltyDays)}) ngày ${formatDateVi(p.incidentDate)}`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hủy
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredPenalties.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-sm text-[#54665f]"
                  >
                    {hasActiveFilters
                      ? "Không tìm thấy biên bản phạt nào khớp từ khóa hoặc trạng thái đang chọn."
                      : "Chưa có biên bản phạt nào trong phạm vi hiển thị."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MOBILE / TABLET CARD VIEW (< lg) */}
      <div className="lg:hidden bg-white rounded-2xl border border-[#e3e8e2] shadow-sm divide-y divide-[#eef1ed]">
        {filteredPenalties.map((p) => {
          const statusKey = normalizePenaltyStatus(p.violationStatus);
          const statusMeta = PENALTY_STATUS_META[statusKey];
          const isUpdating = Boolean(updatingStatusIds[p.id]);
          return (
            <div
              key={p.id}
              className="p-4 flex flex-col gap-3 hover:bg-[#fafbf9]"
            >
              <div className="flex items-start gap-3 min-w-0">
                <CdCodeBadge code={p.employeeCdCode} size="md" />
                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/employees/${p.employeeId}`}
                      className="font-bold text-sm text-[#13221d] hover:text-[#0f4c3a] hover:underline"
                    >
                      {p.employeeName}
                    </Link>
                    {p.penaltyMode === "custom" ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        PHẠT · XỬ LÝ KHÁC
                        {p.effectivePenaltyDays > 0
                          ? ` (+${formatPenaltyDays(p.effectivePenaltyDays)})`
                          : ""}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800">
                        PHẠT · {formatPenaltyDays(p.effectivePenaltyDays)}
                      </span>
                    )}
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 ${statusMeta.badgeClass}`}
                    >
                      {isUpdating && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      {statusMeta.label}
                    </span>
                    <span className="text-[11px] font-mono text-[#54665f] inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Ngày lỗi: {formatDateVi(p.incidentDate)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#13221d]">
                    {p.violationContent}
                  </p>
                  {p.customHandling && (
                    <p className="text-xs bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 text-amber-950">
                      <strong>Hình thức xử lý:</strong> {p.customHandling}
                    </p>
                  )}
                  {p.supplements.length > 0 && (
                    <div className="pl-3 border-l-2 border-[#0f4c3a]/40 space-y-1">
                      {p.supplements.map((s) => (
                        <p key={s.id} className="text-xs text-[#13221d]">
                          <strong className="text-[#0f4c3a]">
                            [Bổ sung{" "}
                            {s.supplementMode === "custom"
                              ? s.customHandling
                              : `+${formatPenaltyDays(s.additionalPenaltyDays)}`}
                            ]
                          </strong>{" "}
                          Lý do: {s.reason}{" "}
                          <span className="text-[11px] text-[#54665f]">
                            ({s.recordedByName})
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                  {p.notes && (
                    <p className="text-xs text-[#54665f]">Ghi chú: {p.notes}</p>
                  )}
                  <p className="text-[11px] text-[#54665f]">
                    {p.teamName || "—"} · Ghi nhận bởi{" "}
                    <strong>{p.recordedByName}</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#eef1ed]">
                {p.canSupplement && (
                  <>
                    <select
                      aria-label="Trạng thái lỗi vi phạm"
                      disabled={isUpdating}
                      value={statusKey}
                      onChange={(e) =>
                        onUpdateStatus(p.id, e.target.value as PenaltyStatus)
                      }
                      className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white text-[#13221d] cursor-pointer focus:outline-none focus:border-[#0f4c3a] disabled:opacity-50"
                    >
                      {PENALTY_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {statusKey !== "resolved" && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => onUpdateStatus(p.id, "resolved")}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 rounded-lg border border-emerald-200 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Đã xử lý
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectSupplement(p)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f4c3a] hover:bg-[#f3f9f6] px-2.5 py-1.5 rounded-lg border border-[#0f4c3a]/30 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Bổ sung xử lý
                    </button>
                  </>
                )}
                {p.canVoid && (
                  <button
                    type="button"
                    onClick={() =>
                      onSelectVoid({
                        kind: "penalty",
                        recordId: p.id,
                        label: `Phạt CD ${p.employeeCdCode ?? ""} (${formatPenaltyDays(p.effectivePenaltyDays)}) ngày ${formatDateVi(p.incidentDate)}`,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-200 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hủy nhầm
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {filteredPenalties.length === 0 && (
          <div className="p-10 text-center text-sm text-[#54665f]">
            {hasActiveFilters
              ? "Không tìm thấy biên bản phạt nào khớp từ khóa hoặc trạng thái đang chọn."
              : "Chưa có biên bản phạt nào trong phạm vi hiển thị."}
          </div>
        )}
      </div>
    </div>
  );
}
