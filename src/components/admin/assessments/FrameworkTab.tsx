"use client";

import {
  ChevronDown,
  ChevronUp,
  Copy,
  Lock,
  Sparkles,
} from "lucide-react";
import {
  BEHAVIOR_LEVEL_META,
  formatCompetencyGroupLabel,
  formatCriterionDisplayCode,
} from "@/lib/assessments/scoring";
import { cn } from "@/lib/utils";
import type { CompetencyFramework } from "@/types/domain";

export function FrameworkTab({
  frameworks,
  editingFramework,
  canManageFrameworks,
  loading,
  weightDraft,
  setWeightDraft,
  sumEditingWeights,
  expandedGroupIds,
  setExpandedGroupIds,
  cloneVersionLabel,
  setCloneVersionLabel,
  onSelectFramework,
  onCloneFramework,
  onSaveFrameworkWeights,
}: {
  frameworks: CompetencyFramework[];
  editingFramework: CompetencyFramework;
  canManageFrameworks: boolean;
  loading: boolean;
  weightDraft: Record<string, number>;
  setWeightDraft: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  sumEditingWeights: number;
  expandedGroupIds: Record<string, boolean>;
  setExpandedGroupIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  cloneVersionLabel: string;
  setCloneVersionLabel: (v: string) => void;
  onSelectFramework: (fwId: string) => void;
  onCloneFramework: () => void;
  onSaveFrameworkWeights: () => void;
}) {
  const visibleGroups = editingFramework.groups.filter(
    (g) => g.isActive !== false
  );
  const isMonthlyFw =
    editingFramework.frameworkScope === "monthly" ||
    editingFramework.scoringMode === "group_direct";

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={editingFramework.id}
                onChange={(e) => onSelectFramework(e.target.value)}
                className="text-sm font-bold text-[#13221d] bg-[#f7f8f5] border border-[#d6ddd5] rounded-xl px-3 py-2"
              >
                {frameworks.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.frameworkScope === "monthly" ? "[Tháng] " : "[Kỳ/Năm & CD Mới] "}
                    {f.versionLabel} — {f.name}
                  </option>
                ))}
              </select>
              <span
                className={cn(
                  "text-[11px] font-bold px-2.5 py-1 rounded-full border",
                  isMonthlyFw
                    ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                    : "bg-sky-50 text-sky-900 border-sky-200"
                )}
              >
                {isMonthlyFw
                  ? "6 nhóm · Chấm trực tiếp 5 bậc"
                  : "3 nhóm cốt lõi · Đào tạo CD Mới & Kỳ/Năm"}
              </span>
              {editingFramework.isLocked ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                  <Lock className="w-3 h-3" /> Đã khóa (đang dùng trong kỳ)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <Sparkles className="w-3 h-3" /> Có thể chỉnh trọng số
                </span>
              )}
            </div>
            <p className="text-xs text-[#54665f] mt-1">
              {editingFramework.description}
            </p>
          </div>

          {canManageFrameworks && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={cloneVersionLabel}
                onChange={(e) => setCloneVersionLabel(e.target.value)}
                placeholder="Phiên bản mới (VD: v1.1)"
                className="px-3 py-2 text-xs rounded-xl border border-[#d6ddd5] w-44"
              />
              <button
                type="button"
                disabled={loading || !cloneVersionLabel.trim()}
                onClick={onCloneFramework}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#0f4c3a] text-[#0f4c3a] text-xs font-bold hover:bg-[#f3f9f6] cursor-pointer disabled:opacity-50"
              >
                <Copy className="w-3.5 h-3.5" />
                Nhân bản phiên bản
              </button>
            </div>
          )}
        </div>

        {/* Group Weights */}
        <div
          className={cn(
            "grid gap-2.5",
            visibleGroups.length >= 6
              ? "sm:grid-cols-3 lg:grid-cols-6"
              : "sm:grid-cols-3"
          )}
        >
          {visibleGroups.map((g) => (
            <div
              key={g.id}
              className={cn(
                "rounded-xl border p-3 space-y-1.5",
                g.isBonus
                  ? "bg-amber-50/70 border-amber-200"
                  : "bg-[#f7f8f5] border-[#e3e8e2]"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0f4c3a]">
                  {formatCompetencyGroupLabel(g.code)}
                </span>
                <span className="text-[10px] font-mono text-[#54665f]">
                  {g.isBonus
                    ? "Điểm cộng"
                    : isMonthlyFw
                      ? "5 bậc trực tiếp"
                      : `${g.criteria.length} tiêu chí`}
                </span>
              </div>
              <p className="text-xs font-semibold text-[#13221d] line-clamp-1">
                {g.name}
              </p>
              <div className="flex items-center gap-1.5">
                {g.isBonus && (
                  <span className="text-xs font-bold text-amber-800">+</span>
                )}
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!canManageFrameworks || editingFramework.isLocked}
                  value={weightDraft[g.id] ?? g.weightPercent}
                  onChange={(e) =>
                    setWeightDraft((prev) => ({
                      ...prev,
                      [g.id]: Number(e.target.value),
                    }))
                  }
                  className="w-20 px-2 py-1 text-sm font-mono font-bold rounded-lg border border-[#d6ddd5] bg-white disabled:bg-stone-100"
                />
                <span className="text-xs font-bold text-[#54665f]">%</span>
              </div>
            </div>
          ))}
        </div>

        {canManageFrameworks && !editingFramework.isLocked && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p
              className={cn(
                "text-xs font-semibold",
                Math.abs(sumEditingWeights - 100) < 0.01
                  ? "text-emerald-800"
                  : "text-red-700"
              )}
            >
              {isMonthlyFw
                ? `Tổng trọng số 5 nhóm chính: ${sumEditingWeights}% (bắt buộc = 100% · Khen thưởng +5% ốp thẳng khi có khen thưởng)`
                : `Tổng trọng số 3 nhóm cốt lõi (Nhóm 1 + 2 + 3): ${sumEditingWeights}% (bắt buộc = 100%)`}
            </p>
            <button
              type="button"
              disabled={loading || Math.abs(sumEditingWeights - 100) >= 0.01}
              onClick={onSaveFrameworkWeights}
              className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
            >
              Lưu trọng số khung
            </button>
          </div>
        )}
      </div>

      {/* Criteria & 5 Behavioral Anchors */}
      <div className="space-y-3">
        {visibleGroups.map((g) => {
          const isOpen = Boolean(expandedGroupIds[g.id]);
          return (
            <div
              key={g.id}
              className="bg-white rounded-2xl border border-[#e3e8e2] overflow-hidden"
            >
              <button
                type="button"
                onClick={() =>
                  setExpandedGroupIds((prev) => ({
                    ...prev,
                    [g.id]: !isOpen,
                  }))
                }
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#f9fbf8] cursor-pointer"
              >
                <div>
                  <p className="text-sm font-bold text-[#13221d]">
                    {formatCompetencyGroupLabel(g.code)}: {g.name}{" "}
                    <span className="font-mono text-[#0f4c3a]">
                      ({g.weightPercent}%)
                    </span>
                    {g.applicableTeamTypes && g.applicableTeamTypes.length > 0 && (
                      <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                        Chỉ hiện cho Team Hỗ trợ &amp; Trainer
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-[#54665f]">{g.description}</p>
                </div>
                {isOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#54665f] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#54665f] shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="border-t border-[#e3e8e2] divide-y divide-[#eef1ed]">
                  {g.criteria.map((c) => (
                    <div key={c.id} className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs sm:text-sm font-bold text-[#13221d]">
                          <span className="font-mono text-[#0f4c3a] mr-1.5">
                            {formatCriterionDisplayCode(c.code)}
                          </span>
                          {c.name}
                        </p>
                        <div className="flex items-center gap-1.5">
                          {c.evaluatedByTrainer && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                              Trainer chấm chuyên môn
                            </span>
                          )}
                          {g.opsReferenceEnabled && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              Tham chiếu Phạt/Nghỉ/Đổi ca
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-[#54665f]">{c.description}</p>
                      <div className="grid sm:grid-cols-5 gap-2">
                        {c.behaviorIndicators.map((b) => (
                          <div
                            key={b.level}
                            className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-2.5 text-[11px]"
                          >
                            <span
                              className={cn(
                                "inline-block font-bold px-1.5 py-0.5 rounded border mb-1",
                                BEHAVIOR_LEVEL_META[b.level].badgeClass
                              )}
                            >
                              {b.levelLabel}
                            </span>
                            <p className="text-[#13221d] leading-snug">
                              {b.behaviorDescription}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
