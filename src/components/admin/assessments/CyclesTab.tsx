"use client";

import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  FileCheck2,
  Lock,
  LockOpen,
  Pencil,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import { cn, formatDateVi } from "@/lib/utils";
import type {
  AssessmentAssignmentListItem,
  AssessmentCycleStatus,
  AssessmentCycleView,
  Team,
} from "@/types/domain";
import {
  ASSIGNMENT_STATUS_META,
  CYCLE_STATUS_META,
  getActiveStepIndex,
  getWorkflowStepsForCycle,
} from "./constants";

export function CyclesTab({
  cycles,
  currentCycle,
  teams,
  filteredAssignments,
  loading,
  search,
  setSearch,
  teamFilter,
  setTeamFilter,
  statusFilter,
  setStatusFilter,
  onlyDiscrepancy,
  setOnlyDiscrepancy,
  sortBy,
  setSortBy,
  permissions,
  onSelectCycle,
  onTransitionStatus,
  onOpenUnlockModal,
  onOpenEditCycle,
  onOpenDeleteCycle,
  onAutoAssignCycle,
}: {
  cycles: AssessmentCycleView[];
  currentCycle: AssessmentCycleView;
  teams: Team[];
  filteredAssignments: AssessmentAssignmentListItem[];
  loading: boolean;
  search: string;
  setSearch: (v: string) => void;
  teamFilter: string;
  setTeamFilter: (v: string) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  onlyDiscrepancy: boolean;
  setOnlyDiscrepancy: (v: boolean) => void;
  sortBy: "cd" | "stars_desc" | "stars_asc";
  setSortBy: (v: "cd" | "stars_desc" | "stars_asc") => void;
  permissions: {
    canManageCycles: boolean;
    canManageNewCaddie?: boolean;
    canApproveFinal: boolean;
    canUnlock: boolean;
    canViewTotalScore: boolean;
  };
  onSelectCycle: (cycleId: string) => void;
  onTransitionStatus: (nextStatus: AssessmentCycleStatus, note?: string) => void;
  onOpenUnlockModal: () => void;
  onOpenEditCycle: () => void;
  onOpenDeleteCycle: () => void;
  onAutoAssignCycle: () => void;
}) {
  const activeStepIdx = getActiveStepIndex(
    currentCycle.status,
    currentCycle.cycleType
  );
  const workflowSteps = getWorkflowStepsForCycle(currentCycle.cycleType);
  const canEditThisCycle =
    currentCycle.status !== "locked" &&
    (permissions.canManageCycles ||
      (currentCycle.cycleType === "new_caddie_onboarding" &&
        Boolean(permissions.canManageNewCaddie)));

  return (
    <div className="space-y-4">
      {/* Cycle Selector & 11-Step Progress Card */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={currentCycle.id}
                onChange={(e) => onSelectCycle(e.target.value)}
                className="text-sm font-bold text-[#13221d] bg-[#f7f8f5] border border-[#d6ddd5] rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 max-w-full"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cycleType === "new_caddie_onboarding" ? "[CD Mới] " : ""}
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              {currentCycle.cycleType === "new_caddie_onboarding" && (
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-teal-50 text-teal-900 border border-teal-200">
                  Đánh giá CD Mới (Mở khóa theo đào tạo)
                </span>
              )}
              <span
                className={cn(
                  "text-[11px] font-bold px-2.5 py-1 rounded-full border",
                  CYCLE_STATUS_META[currentCycle.status].badgeClass
                )}
              >
                {CYCLE_STATUS_META[currentCycle.status].label}
              </span>
              {canEditThisCycle && (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onOpenEditCycle}
                    title="Chỉnh sửa thông tin kỳ đánh giá"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white text-[11px] font-semibold text-[#13221d] hover:bg-[#f7f8f5] cursor-pointer disabled:opacity-50"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#0f4c3a]" />
                    Sửa kỳ
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onAutoAssignCycle}
                    title="Tự động tạo phiếu đánh giá cho các nhân sự đủ điều kiện chưa có phiếu"
                    className={cn(
                      "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer disabled:opacity-50",
                      currentCycle.totalAssignments === 0
                        ? "bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100"
                        : "bg-white border-[#d6ddd5] text-[#13221d] hover:bg-[#f7f8f5]"
                    )}
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#0f4c3a]" />
                    {currentCycle.totalAssignments === 0
                      ? "Phân công nhân sự ngay"
                      : "Bổ sung nhân sự"}
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onOpenDeleteCycle}
                    title="Xóa kỳ đánh giá này"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa kỳ
                  </button>
                </div>
              )}
            </div>
            <p className="text-xs text-[#54665f]">
              Giai đoạn: <strong>{formatDateVi(currentCycle.startDate)}</strong>{" "}
              → <strong>{formatDateVi(currentCycle.endDate)}</strong> · Khung:{" "}
              <span className="font-mono">{currentCycle.frameworkVersion}</span>{" "}
              · {CYCLE_STATUS_META[currentCycle.status].stepSummary}
            </p>
          </div>

          {/* Cycle Governance Actions (Tiến bước & Lùi về bước trước) */}
          <div className="flex flex-wrap items-center gap-2">
            {permissions.canManageCycles &&
              ["draft", "open"].includes(currentCycle.status) && (
                <>
                  {currentCycle.status === "open" && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        onTransitionStatus(
                          "draft",
                          "Lùi kỳ đánh giá về Bản nháp (Bước 1)."
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Lùi về Nháp
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onTransitionStatus("self_review")}
                    className="px-3.5 py-2 rounded-xl bg-sky-700 text-white text-xs font-bold hover:bg-sky-800 cursor-pointer disabled:opacity-50"
                  >
                    Mở Tự đánh giá (Bước 3)
                  </button>
                </>
              )}
            {permissions.canManageCycles &&
              currentCycle.status === "self_review" && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      onTransitionStatus(
                        "open",
                        "Lùi về bước Đã mở kỳ / Gán tuyến (Bước 2)."
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Lùi về Bước 2
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onTransitionStatus("manager_review")}
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                  >
                    Chuyển sang Quản lý chấm
                  </button>
                </>
              )}
            {permissions.canManageCycles &&
              currentCycle.status === "manager_review" && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      onTransitionStatus(
                        "self_review",
                        "Lùi kỳ đánh giá về bước Tự đánh giá (Bước 3)."
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Lùi về Tự đánh giá
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onTransitionStatus("calibration")}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer disabled:opacity-50"
                  >
                    Mở Hiệu chỉnh (Calibration)
                  </button>
                </>
              )}
            {permissions.canManageCycles &&
              currentCycle.status === "calibration" && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      onTransitionStatus(
                        "manager_review",
                        "Lùi kỳ đánh giá về bước Quản lý chấm (Bước 4–6)."
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Lùi về Quản lý chấm
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onTransitionStatus("pending_gom_approval")}
                    className="px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                  >
                    Trình CD Master / GOM Phê duyệt (Bước 8)
                  </button>
                </>
              )}
            {permissions.canApproveFinal &&
              ["calibration", "pending_gom_approval"].includes(
                currentCycle.status
              ) && (
                <>
                  {currentCycle.status === "pending_gom_approval" && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        onTransitionStatus(
                          "calibration",
                          "CD Master / GOM yêu cầu rà soát lại mặt bằng điểm."
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Lùi về Hiệu chỉnh
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onTransitionStatus("published")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    CD Master / GOM Phê duyệt &amp; Công bố
                  </button>
                </>
              )}
            {(permissions.canApproveFinal || permissions.canManageCycles) &&
              currentCycle.status === "published" && (
                <>
                  {permissions.canApproveFinal && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        onTransitionStatus(
                          "calibration",
                          "Lùi kỳ đánh giá đã công bố về bước Hiệu chỉnh (Calibration)."
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Lùi về Hiệu chỉnh
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onTransitionStatus("locked")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Khóa kỳ
                  </button>
                </>
              )}
            {permissions.canUnlock && currentCycle.status === "locked" && (
              <button
                type="button"
                onClick={onOpenUnlockModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
              >
                <LockOpen className="w-3.5 h-3.5" />
                Mở khóa kỳ (CD Master / GOM)
              </button>
            )}
          </div>
        </div>

        {/* Streamlined Progress Strip */}
        <div className="overflow-x-auto pb-1">
          <div className="flex items-center gap-1.5 min-w-max">
            {workflowSteps.map((label, idx) => {
              const done = idx < activeStepIdx;
              const active = idx === activeStepIdx;
              return (
                <div
                  key={label}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap",
                    active
                      ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                      : done
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-[#f7f8f5] text-[#54665f] border-[#e3e8e2]"
                  )}
                >
                  {label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Cycle Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-3">
            <p className="text-[11px] text-[#54665f]">Tổng phiếu phạm vi</p>
            <p className="text-lg font-bold font-mono text-[#13221d]">
              {currentCycle.totalAssignments}
            </p>
          </div>
          <div className="rounded-xl bg-sky-50/70 border border-sky-200/70 p-3">
            <p className="text-[11px] text-sky-900">Đã tự đánh giá</p>
            <p className="text-lg font-bold font-mono text-sky-900">
              {currentCycle.selfSubmittedCount}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3">
            <p className="text-[11px] text-emerald-900">Quản lý đã chấm</p>
            <p className="text-lg font-bold font-mono text-emerald-900">
              {currentCycle.managerSubmittedCount}
            </p>
          </div>
          <div className="rounded-xl bg-amber-50/70 border border-amber-200/70 p-3">
            <p className="text-[11px] text-amber-900">Lệch ≥ 0.75 điểm</p>
            <p className="text-lg font-bold font-mono text-amber-900">
              {currentCycle.largeDiscrepancyCount}
            </p>
          </div>
          <div className="rounded-xl bg-[#fbf4e4] border border-[#e7cf96] p-3 col-span-2 sm:col-span-1">
            <p className="text-[11px] text-[#8a6315]">Đã hiệu chỉnh</p>
            <p className="text-lg font-bold font-mono text-[#8a6315]">
              {currentCycle.calibratedCount}
            </p>
          </div>
        </div>

        {currentCycle.unlockLogs.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <LockOpen className="w-3.5 h-3.5" />
              Nhật ký GOM mở khóa kỳ ({currentCycle.unlockLogs.length})
            </p>
            {currentCycle.unlockLogs.slice(0, 2).map((u) => (
              <p key={u.id}>
                • <strong>{u.unlockedByName}</strong>: “{u.reason}” (
                {formatDateVi(u.createdAt)})
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Search & Filter Strip (Pinned above list) */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#54665f] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nhanh theo Mã số CD (VD: 01, 08, 78) hoặc Họ tên..."
            className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25"
          />
        </div>

        <select
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-[#d6ddd5] bg-[#f7f8f5]"
        >
          <option value="all">Tất cả Tổ / Đội</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-[#d6ddd5] bg-[#f7f8f5]"
        >
          <option value="all">Mọi trạng thái</option>
          {Object.entries(ASSIGNMENT_STATUS_META).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>

        {permissions.canViewTotalScore && (
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "cd" | "stars_desc" | "stars_asc")
            }
            className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-[#d6ddd5] bg-[#f7f8f5]"
          >
            <option value="cd">Sắp xếp: Mã số CD</option>
            <option value="stars_desc">Số sao: Cao → Thấp</option>
            <option value="stars_asc">Số sao: Thấp → Cao</option>
          </select>
        )}

        {permissions.canViewTotalScore && (
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-[#f7f8f5] text-xs font-semibold text-[#13221d] cursor-pointer">
            <input
              type="checkbox"
              checked={onlyDiscrepancy}
              onChange={(e) => setOnlyDiscrepancy(e.target.checked)}
            />
            Lệch ≥ 0.75
          </label>
        )}
      </div>

      {/* Mobile Card List (< md) — Prominent Mã số CD FIRST */}
      <div className="md:hidden space-y-2.5">
        {filteredAssignments.map((item) => {
          const st = ASSIGNMENT_STATUS_META[item.status];
          return (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-2xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CdCodeBadge
                    code={item.cdCode}
                    fallbackLabel={item.employeeCode}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#13221d] truncate">
                      {item.employeeName}
                    </p>
                    <p className="text-xs text-[#54665f] truncate">
                      {item.teamName || "Ban QĐ"} ·{" "}
                      {item.caddieGrade
                        ? `Hạng ${item.caddieGrade}`
                        : item.positionName}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0",
                    st.badgeClass
                  )}
                >
                  {st.label}
                </span>
              </div>

              {/* Phase 2 Ops Quick Reference */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-[#f7f8f5] rounded-xl px-2.5 py-2 border border-[#e3e8e2]">
                <span className="font-semibold text-[#13221d]">Trong kỳ:</span>
                <span
                  className={cn(
                    "font-mono px-1.5 py-0.5 rounded",
                    item.opsQuick.penaltyCount > 0
                      ? "bg-red-100 text-red-900 font-bold"
                      : "bg-white text-[#54665f]"
                  )}
                >
                  {item.opsQuick.penaltyCount} phạt (
                  {item.opsQuick.totalPenaltyDays}ng)
                </span>
                <span className="font-mono px-1.5 py-0.5 rounded bg-white text-[#54665f]">
                  {item.opsQuick.leaveCount} nghỉ
                </span>
                <span className="font-mono px-1.5 py-0.5 rounded bg-white text-[#54665f]">
                  {item.opsQuick.shiftSwapCount} đổi ca
                </span>
              </div>

              {item.canViewTotalScore && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="bg-sky-50/70 rounded-lg p-1.5">
                      <p className="text-[10px] text-sky-900">Tự chấm</p>
                      <p className="font-mono font-bold text-sky-950">
                        {item.selfTotalScore?.toFixed(2) ?? "—"}
                      </p>
                    </div>
                    <div className="bg-emerald-50/70 rounded-lg p-1.5">
                      <p className="text-[10px] text-emerald-900">Quản lý</p>
                      <p className="font-mono font-bold text-emerald-950">
                        {item.managerTotalScore?.toFixed(2) ?? "—"}
                      </p>
                    </div>
                    <div className="bg-[#fbf4e4] rounded-lg p-1.5">
                      <p className="text-[10px] text-[#8a6315]">Hiệu chỉnh</p>
                      <p className="font-mono font-bold text-[#8a6315]">
                        {(
                          item.finalTotalScore ?? item.calibratedTotalScore
                        )?.toFixed(2) ?? "—"}
                      </p>
                    </div>
                  </div>
                  {item.showStarBadge && (
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#fbf4e4]/60 border border-[#e7cf96]/60">
                      <span className="text-[10px] font-semibold text-[#54665f]">
                        Mức sao tổng:
                      </span>
                      <StarRatingBadge
                        size="xs"
                        showNumeric={false}
                        score={
                          item.finalTotalScore ??
                          item.calibratedTotalScore ??
                          item.managerTotalScore
                        }
                      />
                    </div>
                  )}
                </div>
              )}

              <Link
                href={`/admin/assessments/${item.id}`}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] font-bold text-xs hover:bg-[#145a44]"
              >
                <FileCheck2 className="w-4 h-4" />
                Mở phiếu đánh giá
              </Link>
            </div>
          );
        })}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-[#e3e8e2] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[11px] font-bold uppercase tracking-wider text-[#54665f]">
                <th className="py-3 px-4 sticky left-0 bg-[#f7f8f5] z-10">
                  Mã số CD &amp; Họ tên
                </th>
                <th className="py-3 px-3">Tổ / Hạng</th>
                <th className="py-3 px-3">Quản lý chấm</th>
                <th className="py-3 px-3">Phạt · Nghỉ · Đổi ca (Kỳ)</th>
                <th className="py-3 px-3 text-right">Tự chấm</th>
                <th className="py-3 px-3 text-right">Quản lý</th>
                <th className="py-3 px-3 text-right">Hiệu chỉnh / Cuối</th>
                <th className="py-3 px-3">Trạng thái</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed] text-xs">
              {filteredAssignments.map((item) => {
                const st = ASSIGNMENT_STATUS_META[item.status];
                return (
                  <tr key={item.id} className="hover:bg-[#f9fbf8]">
                    <td className="py-3 px-4 sticky left-0 bg-white z-10">
                      <div className="flex items-center gap-2.5">
                        <CdCodeBadge
                          code={item.cdCode}
                          fallbackLabel={item.employeeCode}
                          size="sm"
                        />
                        <div>
                          <p className="font-bold text-[#13221d]">
                            {item.employeeName}
                          </p>
                          <p className="text-[11px] text-[#54665f]">
                            {item.positionName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[#54665f]">
                      {item.teamName || "Ban QĐ"}
                      {item.caddieGrade ? ` · Hạng ${item.caddieGrade}` : ""}
                    </td>
                    <td className="py-3 px-3 text-[#54665f]">
                      {item.evaluatorName || "—"}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                        <span
                          className={cn(
                            "px-1.5 py-0.5 rounded",
                            item.opsQuick.penaltyCount > 0
                              ? "bg-red-50 text-red-800 font-bold"
                              : "bg-stone-100 text-stone-600"
                          )}
                        >
                          {item.opsQuick.penaltyCount}P/
                          {item.opsQuick.totalPenaltyDays}d
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                          {item.opsQuick.leaveCount}N
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                          {item.opsQuick.shiftSwapCount}Đ
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-sky-900">
                      {item.canViewTotalScore
                        ? item.selfTotalScore?.toFixed(2) ?? "—"
                        : "Ẩn"}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-900">
                      {item.canViewTotalScore ? (
                        <span className="inline-flex items-center gap-1">
                          {item.managerTotalScore?.toFixed(2) ?? "—"}
                          {item.isLargeDiscrepancy && (
                            <span
                              title={`Chênh lệch ${item.discrepancyGap.toFixed(2)} điểm`}
                              className="text-[10px] px-1 rounded bg-amber-100 text-amber-900 font-bold"
                            >
                              Δ{item.discrepancyGap.toFixed(2)}
                            </span>
                          )}
                        </span>
                      ) : (
                        "Ẩn"
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[#8a6315]">
                      {item.canViewTotalScore ? (
                        <div className="inline-flex flex-col items-end gap-0.5">
                          <span>
                            {(
                              item.finalTotalScore ?? item.calibratedTotalScore
                            )?.toFixed(2) ??
                              item.managerTotalScore?.toFixed(2) ??
                              "—"}
                          </span>
                          {item.showStarBadge && (
                            <StarRatingBadge
                              size="xs"
                              showNumeric={false}
                              score={
                                item.finalTotalScore ??
                                item.calibratedTotalScore ??
                                item.managerTotalScore
                              }
                            />
                          )}
                        </div>
                      ) : (
                        "Ẩn"
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={cn(
                          "inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap",
                          st.badgeClass
                        )}
                      >
                        {st.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/admin/assessments/${item.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f6e2b3] font-semibold hover:bg-[#145a44] whitespace-nowrap"
                      >
                        Mở phiếu
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {filteredAssignments.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#54665f]">
                    Không có phiếu đánh giá nào khớp bộ lọc hiện tại.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
