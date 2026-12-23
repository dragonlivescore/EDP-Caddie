"use client";

import Link from "next/link";
import { Calendar, Plus, Trash2 } from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  PENALTY_STATUS_META,
  PENALTY_STATUS_OPTIONS,
  normalizePenaltyStatus,
} from "@/lib/ops/penalty-status";
import { formatDateVi, formatPenaltyDays } from "@/lib/utils";
import type { PenaltyRecordView, PenaltyStatus } from "@/types/domain";
import type { VoidTargetState } from "./types";

export function OpsPenaltiesTab({
  filteredPenalties,
  onUpdateStatus,
  onSelectSupplement,
  onSelectVoid,
}: {
  filteredPenalties: PenaltyRecordView[];
  onUpdateStatus: (penaltyId: string, nextStatus: PenaltyStatus) => void;
  onSelectSupplement: (penalty: PenaltyRecordView) => void;
  onSelectVoid: (target: VoidTargetState) => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm divide-y divide-[#eef1ed]">
      {filteredPenalties.map((p) => (
        <div
          key={p.id}
          className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-[#fafbf9]"
        >
          <div className="flex items-start gap-3 min-w-0">
            <CdCodeBadge code={p.employeeCdCode} size="md" />
            <div className="min-w-0 space-y-1.5">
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
                {(() => {
                  const statusKey = normalizePenaltyStatus(p.violationStatus);
                  const statusMeta = PENALTY_STATUS_META[statusKey];
                  return (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  );
                })()}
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
          <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-start shrink-0">
            {p.canSupplement && (
              <select
                aria-label="Trạng thái lỗi vi phạm"
                value={normalizePenaltyStatus(p.violationStatus)}
                onChange={(e) =>
                  onUpdateStatus(p.id, e.target.value as PenaltyStatus)
                }
                className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white text-[#13221d] cursor-pointer focus:outline-none focus:border-[#0f4c3a]"
              >
                {PENALTY_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
            {p.canSupplement && (
              <button
                type="button"
                onClick={() => onSelectSupplement(p)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f4c3a] hover:bg-[#f3f9f6] px-2.5 py-1.5 rounded-lg border border-[#0f4c3a]/30 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Bổ sung xử lý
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
                Hủy nhầm
              </button>
            )}
          </div>
        </div>
      ))}
      {filteredPenalties.length === 0 && (
        <div className="p-10 text-center text-sm text-[#54665f]">
          Không có phiếu phạt nào trong khoảng thời gian đã chọn.
        </div>
      )}
    </div>
  );
}
