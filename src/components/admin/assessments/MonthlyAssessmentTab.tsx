"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCheck2,
  FileSpreadsheet,
  History,
  LayoutGrid,
  List,
  Lock,
  LockOpen,
  Search,
  Send,
  UserPlus,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import { shiftMonthlyPeriodKey } from "@/lib/assessments/monthly-period";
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
  WORKFLOW_MONTHLY_3_STEPS,
} from "./constants";
import { MonthlyExcelImportModal } from "./MonthlyExcelImportModal";
import { MonthlyQuickGrid } from "./MonthlyQuickGrid";

export function MonthlyAssessmentTab({
  cycle,
  periodKey,
  teams,
  allAssignments,
  filteredAssignments,
  loading,
  search,
  setSearch,
  teamFilter,
  setTeamFilter,
  statusFilter,
  setStatusFilter,
  sortBy,
  setSortBy,
  permissions,
  onSelectPeriodKey,
  onTransitionStatus,
  onOpenUnlockModal,
  onAutoAssignCycle,
  onCarryForwardFromPreviousMonth,
  onBatchSaved,
  onExcelImported,
  onActionError,
}: {
  cycle: AssessmentCycleView | null;
  periodKey: string;
  teams: Team[];
  allAssignments: AssessmentAssignmentListItem[];
  filteredAssignments: AssessmentAssignmentListItem[];
  loading: boolean;
  search: string;
  setSearch: (v: string) => void;
  teamFilter: string;
  setTeamFilter: (v: string) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  sortBy: "cd" | "stars_desc" | "stars_asc";
  setSortBy: (v: "cd" | "stars_desc" | "stars_asc") => void;
  permissions: {
    canManageCycles: boolean;
    canApproveFinal: boolean;
    canUnlock: boolean;
    canViewTotalScore: boolean;
  };
  onSelectPeriodKey: (nextPeriodKey: string) => void;
  onTransitionStatus: (nextStatus: AssessmentCycleStatus, note?: string) => void;
  onOpenUnlockModal: () => void;
  onAutoAssignCycle: () => void;
  onCarryForwardFromPreviousMonth: () => void;
  onBatchSaved: (updatedAssignments: AssessmentAssignmentListItem[]) => void;
  onExcelImported: (
    updatedAssignments: AssessmentAssignmentListItem[],
    savedCount: number,
    submitted: boolean,
    source: "excel" | "drafts"
  ) => void;
  onActionError: (message: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [submittingDrafts, setSubmittingDrafts] = useState(false);

  const canEvaluateAny = allAssignments.some((a) => a.canEditManager);
  const isEditableCycle = Boolean(
    cycle && !["published", "locked"].includes(cycle.status)
  );
  const draftReadyToSubmit = allAssignments.filter((a) => {
    if (!a.canEditManager || a.status !== "manager_in_progress") return false;
    if (a.bonusAwarded && (!a.bonusNote || a.bonusNote.trim().length < 3)) {
      return false;
    }
    return ["M1", "M2", "M3", "M4", "M5"].every((code) => {
      const found = a.groupScores?.find((g) => g.groupCode === code);
      return (
        found?.managerScore !== null &&
        found?.managerScore !== undefined &&
        found.managerScore >= 1 &&
        found.managerScore <= 5
      );
    });
  });

  async function handleSubmitAllReadyDrafts() {
    if (!cycle || draftReadyToSubmit.length === 0) return;
    setSubmittingDrafts(true);
    try {
      const items = draftReadyToSubmit.map((a) => {
        const groupScores: Record<string, 1 | 2 | 3 | 4 | 5 | null> = {};
        for (const code of ["M1", "M2", "M3", "M4", "M5"]) {
          const found = a.groupScores?.find((g) => g.groupCode === code);
          const v = found?.managerScore;
          groupScores[code] =
            v !== null && v !== undefined && v >= 1 && v <= 5
              ? (Math.round(v) as 1 | 2 | 3 | 4 | 5)
              : null;
        }
        return {
          assignmentId: a.id,
          groupScores,
          bonusAwarded: Boolean(a.bonusAwarded),
          bonusNote: a.bonusAwarded ? (a.bonusNote ?? null) : null,
          generalComment: a.generalComment ?? null,
        };
      });

      const res = await fetch(
        `/api/assessments/cycles/${cycle.id}/monthly-batch`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ submit: true, items }),
        }
      );
      const json = (await res.json()) as {
        data?: {
          savedCount: number;
          assignments: AssessmentAssignmentListItem[];
        };
        error?: string;
      };
      if (!res.ok || !json.data) {
        onActionError(
          json.error || "Không thể nộp hàng loạt các phiếu nháp."
        );
        return;
      }
      onExcelImported(json.data.assignments, json.data.savedCount, true, "drafts");
    } catch {
      onActionError("Lỗi kết nối khi nộp hàng loạt các phiếu nháp.");
    } finally {
      setSubmittingDrafts(false);
    }
  }

  const activeStepIdx = cycle ? getActiveStepIndex(cycle.status, "monthly") : 0;
  const totalCount = allAssignments.length;
  const completedCount = allAssignments.filter((a) =>
    ["manager_submitted", "calibrated", "published", "acknowledged", "appealed"].includes(
      a.status
    )
  ).length;
  const bonusCount = allAssignments.filter((a) => a.bonusAwarded).length;
  const publishedOrAckCount = allAssignments.filter((a) =>
    ["published", "acknowledged", "appealed"].includes(a.status)
  ).length;
  const completionPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Monthly Header + Period Switcher (26 -> 25) + 3-Step Workflow */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-[#d6ddd5] bg-[#f7f8f5] p-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    onSelectPeriodKey(shiftMonthlyPeriodKey(periodKey, -1))
                  }
                  className="p-1.5 rounded-lg hover:bg-white text-[#13221d] cursor-pointer disabled:opacity-50"
                  title="Tháng trước"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-3 text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-[#0f4c3a]" />
                  {cycle ? cycle.name : `Tháng ${periodKey}`}
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    onSelectPeriodKey(shiftMonthlyPeriodKey(periodKey, 1))
                  }
                  className="p-1.5 rounded-lg hover:bg-white text-[#13221d] cursor-pointer disabled:opacity-50"
                  title="Tháng sau"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {cycle && (
                <span
                  className={cn(
                    "text-[11px] font-bold px-2.5 py-1 rounded-full border",
                    CYCLE_STATUS_META[cycle.status].badgeClass
                  )}
                >
                  {CYCLE_STATUS_META[cycle.status].label}
                </span>
              )}

              {cycle &&
                cycle.status !== "locked" &&
                permissions.canManageCycles && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onAutoAssignCycle}
                    title="Tự động bổ sung nhân sự mới vào kỳ đánh giá tháng này"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white text-[11px] font-semibold text-[#13221d] hover:bg-[#f7f8f5] cursor-pointer disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#0f4c3a]" />
                    Đồng bộ nhân sự tháng
                  </button>
                )}

              {cycle && isEditableCycle && canEvaluateAny && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onCarryForwardFromPreviousMonth}
                    title="Kéo điểm mặc định 5 nhóm từ tháng trước cho các CD chưa chấm (không copy khen thưởng, không ghi đè người đã chấm)"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50/70 text-[11px] font-bold text-sky-900 hover:bg-sky-100 cursor-pointer disabled:opacity-50"
                  >
                    <History className="w-3.5 h-3.5" />
                    Lấy điểm tháng trước
                  </button>
                  <a
                    href={`/api/assessments/cycles/${cycle.id}/monthly-excel${
                      teamFilter && teamFilter !== "all"
                        ? `?teamId=${encodeURIComponent(teamFilter)}`
                        : ""
                    }`}
                    title="Tải file Excel mẫu có sẵn danh sách CD, Số CD, Tổ, FT/PT và 6 nhóm đánh giá"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#cde3d8] bg-[#f3f9f6] text-[11px] font-bold text-[#0f4c3a] hover:bg-[#e6f3ec]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tải Excel mẫu
                  </a>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setShowExcelModal(true)}
                    title="Tải file Excel đã chấm để nhập điểm hàng loạt lên hệ thống"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f6e2b3] text-[11px] font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Nhập Excel
                  </button>
                  {draftReadyToSubmit.length > 0 && (
                    <button
                      type="button"
                      disabled={loading || submittingDrafts}
                      onClick={() => void handleSubmitAllReadyDrafts()}
                      title="Xác nhận nộp toàn bộ các phiếu đã có điểm nháp / kế thừa từ tháng trước"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-bold hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Nộp {draftReadyToSubmit.length} phiếu nháp
                    </button>
                  )}
                </>
              )}
            </div>

            {cycle && (
              <p className="text-xs text-[#54665f]">
                Chu kỳ tự động:{" "}
                <strong className="font-mono text-[#13221d]">
                  {formatDateVi(cycle.startDate)} → {formatDateVi(cycle.endDate)}
                </strong>{" "}
                · Không tự đánh giá · Điểm tháng sau khi <strong>Công bố</strong> sẽ tự động cập nhật{" "}
                <strong>số sao hồ sơ Caddie</strong>.
              </p>
            )}
          </div>

          {/* 3-Step Governance Buttons */}
          {cycle && (
            <div className="flex flex-wrap items-center gap-2">
              {permissions.canApproveFinal &&
                !["published", "locked"].includes(cycle.status) && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      onTransitionStatus(
                        "published",
                        `Công bố ${cycle.name} và cập nhật số sao hồ sơ Caddie.`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Công bố &amp; Cập nhật sao tháng
                  </button>
                )}

              {(permissions.canApproveFinal || permissions.canManageCycles) &&
                cycle.status === "published" && (
                  <>
                    {permissions.canApproveFinal && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() =>
                          onTransitionStatus(
                            "manager_review",
                            "Mở lại bước chấm điểm tháng để cập nhật trước khi khóa."
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Quay lại chấm điểm
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        onTransitionStatus(
                          "locked",
                          `Khóa ${cycle.name} và lưu lịch sử bất biến.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Khóa kỳ tháng
                    </button>
                  </>
                )}

              {permissions.canUnlock && cycle.status === "locked" && (
                <button
                  type="button"
                  onClick={onOpenUnlockModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
                >
                  <LockOpen className="w-3.5 h-3.5" />
                  Mở khóa kỳ
                </button>
              )}
            </div>
          )}
        </div>

        {/* 3-Step Visual Progress */}
        <div className="grid grid-cols-3 gap-2">
          {WORKFLOW_MONTHLY_3_STEPS.map((label, idx) => {
            const done = idx < activeStepIdx;
            const active = idx === activeStepIdx;
            return (
              <div
                key={label}
                className={cn(
                  "rounded-xl px-3 py-2 text-xs font-bold border text-center",
                  active
                    ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                    : done
                      ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                      : "bg-[#f7f8f5] text-[#54665f] border-[#e3e8e2]"
                )}
              >
                {label}
              </div>
            );
          })}
        </div>

        {/* Summary KPI Strip */}
        {cycle && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-3">
              <p className="text-[11px] text-[#54665f]">Tổng nhân sự kỳ tháng</p>
              <p className="text-lg font-bold font-mono text-[#13221d] mt-0.5">
                {totalCount}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
              <p className="text-[11px] text-emerald-900">Quản lý đã chấm xong</p>
              <p className="text-lg font-bold font-mono text-emerald-900 mt-0.5">
                {completedCount}{" "}
                <span className="text-xs font-semibold">({completionPct}%)</span>
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3">
              <p className="text-[11px] text-amber-900">Có khen thưởng (+5%)</p>
              <p className="text-lg font-bold font-mono text-amber-900 mt-0.5">
                {bonusCount}
              </p>
            </div>
            <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-3">
              <p className="text-[11px] text-sky-900">Đã công bố / Xác nhận</p>
              <p className="text-lg font-bold font-mono text-sky-900 mt-0.5">
                {publishedOrAckCount}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Filter Toolbar + View Mode Switcher */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#54665f] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo Số CD hoặc Họ tên..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#d6ddd5] bg-[#f7f8f5] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25"
            />
          </div>

          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-[#d6ddd5] bg-white font-semibold"
          >
            <option value="all">Tất cả Tổ</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-[#d6ddd5] bg-white font-semibold"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="not_started">Chưa chấm</option>
            <option value="manager_in_progress">Đang lưu nháp</option>
            <option value="manager_submitted">Đã chấm xong</option>
            <option value="published">Đã công bố</option>
            <option value="acknowledged">CD đã xác nhận</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "cd" | "stars_desc" | "stars_asc")
            }
            className="px-3 py-2 text-xs rounded-xl border border-[#d6ddd5] bg-white font-semibold"
          >
            <option value="cd">Sắp xếp: Mã CD</option>
            <option value="stars_desc">Sao: Cao → Thấp</option>
            <option value="stars_asc">Sao: Thấp → Cao</option>
          </select>
        </div>

        {/* View Mode Switch */}
        <div className="inline-flex p-1 rounded-xl bg-[#f7f8f5] border border-[#d6ddd5] shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer",
              viewMode === "grid"
                ? "bg-[#0f4c3a] text-[#f6e2b3]"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Bảng chấm nhanh
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer",
              viewMode === "list"
                ? "bg-[#0f4c3a] text-[#f6e2b3]"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            <List className="w-3.5 h-3.5" />
            Danh sách phiếu (2 cột)
          </button>
        </div>
      </div>

      {/* Main Content: Quick Grid vs Detailed List */}
      {!cycle ? (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-10 text-center text-xs text-[#54665f]">
          Kỳ đánh giá tháng này chưa được mở.
        </div>
      ) : viewMode === "grid" ? (
        <MonthlyQuickGrid
          key={cycle.id}
          cycle={cycle}
          allAssignments={allAssignments}
          assignments={filteredAssignments}
          onBatchSaved={onBatchSaved}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-[#f7f8f5] text-[10px] font-bold uppercase tracking-wider text-[#54665f] border-b border-[#e3e8e2]">
                  <th className="py-3 px-4">Nhân sự</th>
                  <th className="py-3 px-3">Tổ / Hạng</th>
                  <th className="py-3 px-3">Thống kê Ops tháng</th>
                  <th className="py-3 px-3">Trạng thái</th>
                  <th className="py-3 px-3 text-center">Khen thưởng</th>
                  <th className="py-3 px-3 text-right">Điểm &amp; Sao</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed] text-xs">
                {filteredAssignments.map((a) => {
                  const score = a.canViewTotalScore
                    ? a.finalTotalScore ??
                      a.calibratedTotalScore ??
                      a.managerTotalScore
                    : null;
                  const caddieChangeTotal =
                    a.opsQuick.caddieChangeCount ??
                    (a.opsQuick.guestRequestedChangeCount ?? 0) +
                      (a.opsQuick.selfRequestedChangeCount ?? 0);
                  const statusMeta = ASSIGNMENT_STATUS_META[a.status];
                  return (
                    <tr key={a.id} className="hover:bg-[#fafbf9]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <CdCodeBadge
                            code={a.cdCode}
                            fallbackLabel={a.employeeCode}
                            size="sm"
                          />
                          <div>
                            <p className="font-bold text-[#13221d]">
                              {a.employeeName}
                            </p>
                            <p className="text-[11px] text-[#54665f]">
                              {a.positionName}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#13221d]">
                          {a.teamName || "Ban Quản lý"}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {a.caddieGrade && (
                            <span className="text-[10px] font-bold text-[#0f4c3a]">
                              Hạng {a.caddieGrade}
                            </span>
                          )}
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-[#54665f] font-semibold">
                            {a.contractType === "part_time" ? "Part-time" : "Full-time"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1 text-[10px] font-mono">
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded font-bold",
                              a.opsQuick.penaltyCount > 0
                                ? "bg-red-100 text-red-900"
                                : "bg-stone-100 text-[#54665f]"
                            )}
                          >
                            Phạt: {a.opsQuick.penaltyCount}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 font-bold">
                            Nghỉ: {a.opsQuick.leaveCount}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 font-bold">
                            Đổi ca: {a.opsQuick.shiftSwapCount}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-900 font-bold">
                            Đổi CD: {caddieChangeTotal}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={cn(
                            "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                            statusMeta.badgeClass
                          )}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {a.bonusAwarded ? (
                          <span
                            title={a.bonusNote ?? undefined}
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900"
                          >
                            <Award className="w-3 h-3" /> +5%
                          </span>
                        ) : (
                          <span className="text-[#54665f]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {a.canViewTotalScore && score !== null ? (
                          <div className="inline-flex flex-col items-end">
                            <span className="font-mono font-bold text-sm text-[#0f4c3a]">
                              {score.toFixed(2)}
                            </span>
                            {a.showStarBadge && (
                              <StarRatingBadge
                                score={score}
                                size="xs"
                                showNumeric={false}
                              />
                            )}
                          </div>
                        ) : (
                          <span className="text-[#54665f]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          href={`/admin/assessments/${a.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44]"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          {a.canEditManager ? "Chấm phiếu" : "Xem phiếu"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {filteredAssignments.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-8 text-center text-xs text-[#54665f]"
                    >
                      Không có nhân sự phù hợp với bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {cycle && showExcelModal && (
        <MonthlyExcelImportModal
          key={cycle.id}
          open={showExcelModal}
          cycle={cycle}
          teamFilter={teamFilter}
          onClose={() => setShowExcelModal(false)}
          onImported={(updated, count, submitted) =>
            onExcelImported(updated, count, submitted, "excel")
          }
        />
      )}
    </div>
  );
}
