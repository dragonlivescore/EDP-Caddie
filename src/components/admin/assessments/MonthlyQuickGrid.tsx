"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ExternalLink,
  Eye,
  Save,
  Send,
  ShieldAlert,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import { cn, formatPenaltyDays } from "@/lib/utils";
import type {
  AssessmentAssignmentDetail,
  AssessmentAssignmentListItem,
  AssessmentCycleView,
} from "@/types/domain";
import { ASSIGNMENT_STATUS_META } from "./constants";
import { EvaluateOpsReferenceCard } from "./EvaluateOpsReferenceCard";

const MONTHLY_CORE_COLUMNS = [
  { code: "M1", shortLabel: "Ý thức", weight: 30 },
  { code: "M2", shortLabel: "Nghiệp vụ", weight: 30 },
  { code: "M3", shortLabel: "Giao tiếp", weight: 10 },
  { code: "M4", shortLabel: "Ngoại ngữ", weight: 10 },
  { code: "M5", shortLabel: "Kỷ luật", weight: 20 },
] as const;

interface RowDraft {
  scores: Record<string, 1 | 2 | 3 | 4 | 5 | null>;
  bonusAwarded: boolean;
  bonusNote: string;
  generalComment: string;
  dirty: boolean;
}

function buildInitialDraft(item: AssessmentAssignmentListItem): RowDraft {
  const scores: Record<string, 1 | 2 | 3 | 4 | 5 | null> = {};
  for (const col of MONTHLY_CORE_COLUMNS) {
    const found = item.groupScores?.find((g) => g.groupCode === col.code);
    const val = found?.managerScore;
    scores[col.code] =
      val !== null && val !== undefined && [1, 2, 3, 4, 5].includes(Math.round(val))
        ? (Math.round(val) as 1 | 2 | 3 | 4 | 5)
        : null;
  }
  return {
    scores,
    bonusAwarded: Boolean(item.bonusAwarded),
    bonusNote: item.bonusNote ?? "",
    generalComment: item.generalComment ?? "",
    dirty: false,
  };
}

function computeRowLiveScore(
  draft: RowDraft,
  bonusWeightPercent: number
): {
  baseScore: number | null;
  totalScore: number | null;
  answeredCount: number;
} {
  let weightedSum = 0;
  let weightTotal = 0;
  let answeredCount = 0;
  for (const col of MONTHLY_CORE_COLUMNS) {
    const s = draft.scores[col.code];
    if (s !== null && s >= 1 && s <= 5) {
      answeredCount += 1;
      weightedSum += s * col.weight;
      weightTotal += col.weight;
    }
  }
  if (weightTotal === 0) {
    return { baseScore: null, totalScore: null, answeredCount: 0 };
  }
  const baseScore = Math.round((weightedSum / weightTotal) * 100) / 100;
  const bonus = draft.bonusAwarded ? (bonusWeightPercent / 100) * 5 : 0;
  const totalScore = Math.round(Math.min(5, baseScore + bonus) * 100) / 100;
  return { baseScore, totalScore, answeredCount };
}

export function MonthlyQuickGrid({
  cycle,
  allAssignments,
  assignments,
  onBatchSaved,
}: {
  cycle: AssessmentCycleView;
  allAssignments: AssessmentAssignmentListItem[];
  assignments: AssessmentAssignmentListItem[];
  onBatchSaved: (updatedAssignments: AssessmentAssignmentListItem[]) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const bonusWeightPercent = useMemo(() => {
    const sample = allAssignments[0] ?? assignments[0];
    const bonusGrp = sample?.groupScores?.find(
      (g) => g.isBonus || g.groupCode === "M6"
    );
    return bonusGrp?.weightPercent ?? 5;
  }, [allAssignments, assignments]);

  // Ops detail drawer modal
  const [opsModalTarget, setOpsModalTarget] = useState<{
    item: AssessmentAssignmentListItem;
    detail: AssessmentAssignmentDetail | null;
    loading: boolean;
  } | null>(null);

  const getRowDraft = (item: AssessmentAssignmentListItem): RowDraft =>
    drafts[item.id] ?? buildInitialDraft(item);

  function updateRow(
    item: AssessmentAssignmentListItem,
    updater: (prev: RowDraft) => RowDraft
  ) {
    setDrafts((prev) => {
      const current = prev[item.id] ?? buildInitialDraft(item);
      return {
        ...prev,
        [item.id]: { ...updater(current), dirty: true },
      };
    });
  }

  const dirtyRows = useMemo(() => {
    return allAssignments.filter((a) => drafts[a.id]?.dirty && a.canEditManager);
  }, [allAssignments, drafts]);

  async function handleOpenOpsDetail(item: AssessmentAssignmentListItem) {
    setOpsModalTarget({ item, detail: null, loading: true });
    try {
      const res = await fetch(`/api/assessments/assignments/${item.id}`);
      if (res.ok) {
        const json = (await res.json()) as { data?: AssessmentAssignmentDetail };
        setOpsModalTarget({
          item,
          detail: json.data ?? null,
          loading: false,
        });
      } else {
        setOpsModalTarget({ item, detail: null, loading: false });
      }
    } catch {
      setOpsModalTarget({ item, detail: null, loading: false });
    }
  }

  async function handleSaveBatch(submit: boolean) {
    if (dirtyRows.length === 0) return;

    if (submit) {
      for (const item of dirtyRows) {
        const d = getRowDraft(item);
        const label = `${item.cdCode ? `CD ${item.cdCode} — ` : ""}${item.employeeName}`;
        for (const col of MONTHLY_CORE_COLUMNS) {
          if (d.scores[col.code] === null) {
            setMsg({
              type: "err",
              text: `${label}: Chưa chọn điểm nhóm "${col.shortLabel}".`,
            });
            return;
          }
        }
        if (d.bonusAwarded && d.bonusNote.trim().length < 3) {
          setMsg({
            type: "err",
            text: `${label}: Bật Khen thưởng (+5%) bắt buộc nhập ghi chú lý do khen thưởng.`,
          });
          return;
        }
      }
    }

    setSaving(true);
    setMsg(null);
    try {
      const payloadItems = dirtyRows.map((item) => {
        const d = getRowDraft(item);
        return {
          assignmentId: item.id,
          groupScores: d.scores,
          bonusAwarded: d.bonusAwarded,
          bonusNote: d.bonusAwarded ? d.bonusNote.trim() : null,
          generalComment: d.generalComment.trim() || null,
        };
      });

      const res = await fetch(
        `/api/assessments/cycles/${cycle.id}/monthly-batch`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            submit,
            items: payloadItems,
          }),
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
        setMsg({
          type: "err",
          text: json.error || "Không thể lưu bảng chấm nhanh.",
        });
        return;
      }

      setDrafts((prev) => {
        const next = { ...prev };
        for (const item of dirtyRows) {
          delete next[item.id];
        }
        return next;
      });
      onBatchSaved(json.data.assignments);
      setMsg({
        type: "ok",
        text: submit
          ? `Đã nộp điểm thành công cho ${json.data.savedCount} nhân sự!`
          : `Đã lưu nháp cho ${json.data.savedCount} nhân sự.`,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* Batch Save Sticky Bar */}
      <div className="bg-[#f3f9f6] border border-[#cde3d8] rounded-2xl p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="text-xs text-[#13221d]">
          <p className="font-bold">
            Chế độ Bảng chấm nhanh cả Tổ — Bấm chọn trực tiếp bậc 1–5 từng nhóm
          </p>
          <p className="text-[11px] text-[#54665f]">
            Bấm vào chip <strong>Phạt / Nghỉ / Đổi ca / Đổi CD</strong> để xem chi tiết lỗi trong tháng ngay tại chỗ.{" "}
            {dirtyRows.length > 0 && (
              <strong className="text-[#0f4c3a]">
                Đang có {dirtyRows.length} dòng chỉnh sửa chưa lưu.
              </strong>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving || dirtyRows.length === 0}
            onClick={() => void handleSaveBatch(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0f4c3a] bg-white text-[#0f4c3a] text-xs font-bold hover:bg-[#f3f9f6] cursor-pointer disabled:opacity-45"
          >
            <Save className="w-3.5 h-3.5" />
            Lưu nháp ({dirtyRows.length})
          </button>
          <button
            type="button"
            disabled={saving || dirtyRows.length === 0}
            onClick={() => void handleSaveBatch(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-45"
          >
            <Send className="w-3.5 h-3.5" />
            Nộp điểm ({dirtyRows.length})
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={cn(
            "p-3 rounded-xl border text-xs flex items-center justify-between gap-2",
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          <span className="flex items-center gap-1.5">
            {msg.type === "err" ? (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {msg.text}
          </span>
          <button
            type="button"
            onClick={() => setMsg(null)}
            className="font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Quick Grid Table */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1160px]">
            <thead>
              <tr className="bg-[#f7f8f5] text-[10px] font-bold uppercase tracking-wider text-[#54665f] border-b border-[#e3e8e2]">
                <th className="py-3 px-3 sticky left-0 z-10 bg-[#f7f8f5] min-w-[185px] border-r border-[#e3e8e2]">
                  Caddie / Tổ
                </th>
                <th className="py-3 px-2.5 min-w-[175px]">
                  Ops tháng (Phạt · Nghỉ · Đổi)
                </th>
                {MONTHLY_CORE_COLUMNS.map((col) => (
                  <th
                    key={col.code}
                    className="py-3 px-2 text-center min-w-[138px]"
                  >
                    <div>{col.shortLabel}</div>
                    <div className="font-mono text-[#0f4c3a]">{col.weight}%</div>
                  </th>
                ))}
                <th className="py-3 px-2.5 min-w-[180px]">
                  Khen thưởng (+5%)
                </th>
                <th className="py-3 px-2.5 text-center min-w-[115px]">
                  Tổng &amp; Sao
                </th>
                <th className="py-3 px-2.5 text-right min-w-[82px]">
                  Phiếu
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed] text-xs">
              {assignments.map((item) => {
                const draft = getRowDraft(item);
                const live = computeRowLiveScore(draft, bonusWeightPercent);
                const canEdit = Boolean(item.canEditManager);
                const caddieChangeTotal =
                  item.opsQuick.caddieChangeCount ??
                  (item.opsQuick.guestRequestedChangeCount ?? 0) +
                    (item.opsQuick.selfRequestedChangeCount ?? 0);
                const isPublishedOrLocked =
                  cycle.status === "published" || cycle.status === "locked";
                const displayScore = draft.dirty
                  ? live.totalScore
                  : (isPublishedOrLocked ? item.finalTotalScore : null) ??
                    item.calibratedTotalScore ??
                    item.managerTotalScore ??
                    live.totalScore;
                const statusMeta = ASSIGNMENT_STATUS_META[item.status];

                return (
                  <tr
                    key={item.id}
                    className={cn(
                      "transition align-top",
                      draft.dirty
                        ? "bg-emerald-50/40"
                        : "hover:bg-[#fafbf9]"
                    )}
                  >
                    {/* Sticky Employee Column */}
                    <td className="py-2.5 px-3 sticky left-0 z-10 bg-white border-r border-[#eef1ed]">
                      <div className="flex items-center gap-2">
                        <CdCodeBadge
                          code={item.cdCode}
                          fallbackLabel={item.employeeCode}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[#13221d] truncate max-w-[125px]">
                            {item.employeeName}
                          </p>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span className="text-[10px] text-[#54665f]">
                              {item.teamName || "BQL"}
                            </span>
                            <span
                              className={cn(
                                "text-[9px] font-bold px-1.5 py-0.5 rounded-full border",
                                statusMeta.badgeClass
                              )}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Monthly Ops Quick Chips */}
                    <td className="py-2.5 px-2.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenOpsDetail(item)}
                        title="Bấm để xem chi tiết Phạt, Nghỉ, Đổi ca, Đổi CD trong tháng"
                        className="text-left w-full rounded-xl border border-[#e3e8e2] bg-[#f7f8f5] hover:bg-[#eef3ef] p-1.5 space-y-1 transition cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono">
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded font-bold",
                              item.opsQuick.penaltyCount > 0
                                ? "bg-red-100 text-red-900"
                                : "bg-white text-[#54665f]"
                            )}
                          >
                            P:{item.opsQuick.penaltyCount}
                            {item.opsQuick.totalPenaltyDays > 0
                              ? ` (${item.opsQuick.totalPenaltyDays}n)`
                              : ""}
                          </span>
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded font-bold",
                              item.opsQuick.leaveCount > 0
                                ? "bg-amber-100 text-amber-900"
                                : "bg-white text-[#54665f]"
                            )}
                          >
                            N:{item.opsQuick.leaveCount}
                          </span>
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded font-bold",
                              item.opsQuick.shiftSwapCount > 0
                                ? "bg-sky-100 text-sky-900"
                                : "bg-white text-[#54665f]"
                            )}
                          >
                            Ca:{item.opsQuick.shiftSwapCount}
                          </span>
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded font-bold",
                              (item.opsQuick.guestRequestedChangeCount ?? 0) > 0
                                ? "bg-rose-100 text-rose-900"
                                : caddieChangeTotal > 0
                                  ? "bg-violet-100 text-violet-900"
                                  : "bg-white text-[#54665f]"
                            )}
                          >
                            ĐCD:{caddieChangeTotal}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-[#0f4c3a] font-semibold">
                          <span className="inline-flex items-center gap-0.5">
                            <Eye className="w-3 h-3" /> Chi tiết
                          </span>
                          {item.opsQuick.hasAlert && (
                            <span className="inline-flex items-center gap-0.5 text-amber-800">
                              <AlertTriangle className="w-3 h-3" /> Ngưỡng
                            </span>
                          )}
                        </div>
                      </button>
                    </td>

                    {/* 5 Group 1-5 Quick Buttons */}
                    {MONTHLY_CORE_COLUMNS.map((col) => {
                      const val = draft.scores[col.code];
                      return (
                        <td key={col.code} className="py-2.5 px-1.5 text-center">
                          <div className="inline-flex items-center gap-0.5">
                            {([1, 2, 3, 4, 5] as const).map((lvl) => {
                              const active = val === lvl;
                              return (
                                <button
                                  key={lvl}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => {
                                    if (val === lvl) return;
                                    updateRow(item, (prev) => ({
                                      ...prev,
                                      scores: { ...prev.scores, [col.code]: lvl },
                                    }));
                                  }}
                                  className={cn(
                                    "w-6 h-7 rounded-md text-[11px] font-mono font-bold border transition cursor-pointer disabled:cursor-default",
                                    active
                                      ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                                      : "bg-white text-[#13221d] border-[#d6ddd5] hover:bg-[#f3f9f6]"
                                  )}
                                >
                                  {lvl}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      );
                    })}

                    {/* Group 6: Bonus (+5%) Toggle + Mandatory Note */}
                    <td className="py-2.5 px-2.5">
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() =>
                            updateRow(item, (prev) => ({
                              ...prev,
                              bonusAwarded: !prev.bonusAwarded,
                            }))
                          }
                          className={cn(
                            "w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer disabled:cursor-default",
                            draft.bonusAwarded
                              ? "bg-amber-500 text-white border-amber-600"
                              : "bg-white text-[#54665f] border-[#d6ddd5] hover:bg-stone-50"
                          )}
                        >
                          <Award className="w-3.5 h-3.5" />
                          {draft.bonusAwarded ? "Có (+5%)" : "Không"}
                        </button>
                        {draft.bonusAwarded && (
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={draft.bonusNote}
                            onChange={(e) =>
                              updateRow(item, (prev) => ({
                                ...prev,
                                bonusNote: e.target.value,
                              }))
                            }
                            placeholder="Lý do khen thưởng (bắt buộc)..."
                            className={cn(
                              "w-full px-2 py-1 text-[11px] rounded-lg border bg-white disabled:bg-stone-50",
                              draft.bonusNote.trim().length < 3
                                ? "border-red-300 focus:ring-red-300"
                                : "border-amber-300"
                            )}
                          />
                        )}
                      </div>
                    </td>

                    {/* Total Score & Stars */}
                    <td className="py-2.5 px-2.5 text-center">
                      {item.canViewTotalScore ? (
                        <div className="flex flex-col items-center gap-0.5">
                          <span className="font-mono font-bold text-sm text-[#0f4c3a]">
                            {displayScore !== null ? displayScore.toFixed(2) : "—"}
                          </span>
                          {item.showStarBadge && displayScore !== null && (
                            <StarRatingBadge
                              score={displayScore}
                              size="xs"
                              showNumeric={false}
                            />
                          )}
                        </div>
                      ) : (
                        <span className="text-[#54665f]">—</span>
                      )}
                    </td>

                    {/* Open 2-col detail page */}
                    <td className="py-2.5 px-2.5 text-right">
                      <Link
                        href={`/admin/assessments/${item.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f3f9f6] text-[#0f4c3a] border border-[#cde3d8] text-[11px] font-bold hover:bg-[#e6f3ec]"
                      >
                        Mở
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                );
              })}

              {assignments.length === 0 && (
                <tr>
                  <td
                    colSpan={10}
                    className="py-8 text-center text-xs text-[#54665f]"
                  >
                    Không có nhân sự phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ops Detail Modal */}
      {opsModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setOpsModalTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-4 sm:p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#eef1ed] pb-3">
              <div className="flex items-center gap-2.5">
                <CdCodeBadge
                  code={opsModalTarget.item.cdCode}
                  fallbackLabel={opsModalTarget.item.employeeCode}
                  size="sm"
                />
                <div>
                  <h3 className="text-sm font-bold text-[#13221d]">
                    {opsModalTarget.item.employeeName} — Thống kê tháng
                  </h3>
                  <p className="text-[11px] text-[#54665f]">
                    {opsModalTarget.item.teamName || "Ban Quản lý"} · Phạt:{" "}
                    {opsModalTarget.item.opsQuick.penaltyCount} lần (
                    {formatPenaltyDays(opsModalTarget.item.opsQuick.totalPenaltyDays)})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpsModalTarget(null)}
                className="p-1.5 rounded-lg hover:bg-stone-100 text-[#54665f] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {opsModalTarget.loading ? (
              <div className="py-8 text-center text-xs text-[#54665f]">
                Đang tải chi tiết Phạt, Nghỉ, Đổi ca, Đổi CD...
              </div>
            ) : opsModalTarget.detail ? (
              <EvaluateOpsReferenceCard ops={opsModalTarget.detail.opsSnapshot} />
            ) : (
              <div className="py-6 text-center text-xs text-red-700">
                Không thể tải chi tiết vận hành của nhân sự này.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
