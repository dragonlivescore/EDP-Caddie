"use client";

import { FilePlus2, Lock } from "lucide-react";
import {
  BEHAVIOR_LEVEL_META,
  formatCriterionDisplayCode,
  isCriterionUnlocked,
  MANDATORY_COMMENT_MIN_LENGTH,
  TRAINING_MILESTONES,
  type ResponseInputItem,
} from "@/lib/assessments/scoring";
import { cn } from "@/lib/utils";
import type {
  AssessmentAssignmentDetail,
  AssessmentEvidenceType,
  AssessmentResponderType,
  CompetencyGroup,
} from "@/types/domain";

export interface DraftEvidenceItem {
  criteriaId: string;
  evidenceType: AssessmentEvidenceType;
  title: string;
  description?: string;
}

const EVIDENCE_TYPE_LABELS: Record<AssessmentEvidenceType, string> = {
  observation: "Quan sát thực địa",
  ops_record: "Dữ liệu vận hành",
  training_record: "Kết quả đào tạo",
  incident_report: "Biên bản sự cố",
  peer_note: "Ghi nhận đồng nghiệp",
};

export function EvaluateCriteriaList({
  detail,
  activeGroup,
  responderTab,
  canEditCurrentTab,
  draftMap,
  setDraftMap,
  existingEvidenceForTab,
  pendingEvidence,
  evDraftInputs,
  setEvDraftInputs,
  onAddEvidenceLocal,
}: {
  detail: AssessmentAssignmentDetail;
  activeGroup: CompetencyGroup;
  responderTab: AssessmentResponderType;
  canEditCurrentTab: boolean;
  draftMap: Record<string, ResponseInputItem>;
  setDraftMap: React.Dispatch<
    React.SetStateAction<Record<string, ResponseInputItem>>
  >;
  existingEvidenceForTab: AssessmentAssignmentDetail["evidence"];
  pendingEvidence: DraftEvidenceItem[];
  evDraftInputs: Record<
    string,
    { title: string; evidenceType: AssessmentEvidenceType }
  >;
  setEvDraftInputs: React.Dispatch<
    React.SetStateAction<
      Record<string, { title: string; evidenceType: AssessmentEvidenceType }>
    >
  >;
  onAddEvidenceLocal: (criteriaId: string) => void;
}) {
  return (
    <div className="space-y-3">
      {activeGroup.criteria.map((crit) => {
        const isUnlocked = isCriterionUnlocked(
          crit,
          detail.cycle.cycleType,
          detail.assignment.unlockedMilestones
        );
        const disabledForTrainer =
          responderTab === "trainer" && !crit.evaluatedByTrainer;
        const criterionDisabled = !isUnlocked || disabledForTrainer;
        const milestoneMeta = crit.trainingMilestone
          ? TRAINING_MILESTONES.find((m) => m.code === crit.trainingMilestone)
          : null;
        const draft = draftMap[crit.id] || {
          criteriaId: crit.id,
          score: null,
          isNa: false,
          comment: "",
        };
        const selfRef = detail.selfResponses.find(
          (r) => r.criteriaId === crit.id
        );
        const requiresStrictEvidence =
          !draft.isNa &&
          (draft.score === 1 || draft.score === 2 || draft.score === 5);

        const attachedEv = [
          ...existingEvidenceForTab.filter((e) => e.criteriaId === crit.id),
          ...pendingEvidence.filter((e) => e.criteriaId === crit.id),
        ];

        const selectedIndicator =
          !draft.isNa && draft.score
            ? crit.behaviorIndicators.find((b) => b.level === draft.score)
            : null;

        return (
          <div
            key={crit.id}
            className={cn(
              "bg-white rounded-2xl border p-4 sm:p-5 space-y-3",
              criterionDisabled
                ? "opacity-60 border-[#e3e8e2] bg-stone-50/50"
                : requiresStrictEvidence
                  ? "border-amber-300"
                  : "border-[#e3e8e2]"
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-bold text-[#13221d]">
                    <span className="font-mono text-[#0f4c3a] mr-1.5">
                      {formatCriterionDisplayCode(crit.code)}
                    </span>
                    {crit.name}
                  </p>
                  {detail.cycle.cycleType === "new_caddie_onboarding" &&
                    milestoneMeta && (
                      <span
                        className={cn(
                          "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                          isUnlocked
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-stone-100 text-stone-600 border-stone-200"
                        )}
                      >
                        {isUnlocked ? "Đã mở" : "Khóa"} ·{" "}
                        {milestoneMeta.shortLabel}
                      </span>
                    )}
                </div>
                <p className="text-xs text-[#54665f] mt-0.5">
                  {crit.description}
                </p>
              </div>
              {responderTab !== "self" && selfRef && (
                <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-sky-50 text-sky-900 border border-sky-200 shrink-0">
                  CD tự chấm:{" "}
                  {selfRef.isNa ? "N/A" : `${selfRef.score ?? "—"}/5`}
                </span>
              )}
            </div>

            {!isUnlocked ? (
              <p className="text-xs text-[#54665f] italic flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Tiêu chí đang khóa — Trainer trở lên cần mở khóa{" "}
                <strong>{milestoneMeta?.label || "chặng đào tạo"}</strong> trước
                khi chấm.
              </p>
            ) : disabledForTrainer ? (
              <p className="text-xs text-[#54665f] italic">
                Tiêu chí này do Tổ trưởng / CD Master đánh giá (ngoài phạm vi chuyên môn Trainer).
              </p>
            ) : (
              <>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {([1, 2, 3, 4, 5] as const).map((lvl) => {
                    const selected = !draft.isNa && draft.score === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        disabled={!canEditCurrentTab}
                        onClick={() =>
                          setDraftMap((prev) => ({
                            ...prev,
                            [crit.id]: {
                              ...draft,
                              score: lvl,
                              isNa: false,
                            },
                          }))
                        }
                        className={cn(
                          "min-h-[44px] px-2 py-2 rounded-xl border text-xs font-bold transition cursor-pointer disabled:cursor-default",
                          selected
                            ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a] shadow-xs"
                            : "bg-[#f7f8f5] text-[#13221d] border-[#d6ddd5] hover:bg-stone-100"
                        )}
                      >
                        {BEHAVIOR_LEVEL_META[lvl].label}
                      </button>
                    );
                  })}
                  {crit.allowNa && (
                    <button
                      type="button"
                      disabled={!canEditCurrentTab}
                      onClick={() =>
                        setDraftMap((prev) => ({
                          ...prev,
                          [crit.id]: {
                            ...draft,
                            score: null,
                            isNa: true,
                          },
                        }))
                      }
                      className={cn(
                        "min-h-[44px] px-2 py-2 rounded-xl border text-xs font-bold transition cursor-pointer disabled:cursor-default",
                        draft.isNa
                          ? "bg-slate-800 text-white border-slate-800"
                          : "bg-white text-[#54665f] border-[#d6ddd5]"
                      )}
                    >
                      N/A
                    </button>
                  )}
                </div>

                {selectedIndicator ? (
                  <div className="p-3 rounded-xl bg-[#f3f9f6] border border-[#cde3d8] text-xs text-[#13221d]">
                    <span className="font-bold text-[#0f4c3a]">
                      Mô tả hành vi mức {selectedIndicator.level}:{" "}
                    </span>
                    {selectedIndicator.behaviorDescription}
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-5 gap-1.5 text-[10px] text-[#54665f]">
                    {crit.behaviorIndicators.map((b) => (
                      <div
                        key={b.level}
                        className="p-2 rounded-lg bg-[#f7f8f5] border border-[#eef1ed]"
                      >
                        <strong className="text-[#13221d]">
                          {b.levelLabel}:
                        </strong>{" "}
                        {b.behaviorDescription}
                      </div>
                    ))}
                  </div>
                )}

                {responderTab !== "self" && selfRef?.comment && (
                  <div className="text-xs bg-sky-50/60 border border-sky-200/70 rounded-xl p-2.5 text-sky-950">
                    <strong>Nhận xét tự đánh giá:</strong> {selfRef.comment}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label className="font-semibold text-[#13221d]">
                      Nhận xét hành vi{" "}
                      {requiresStrictEvidence && (
                        <span className="text-amber-800 font-bold">
                          (Bắt buộc ≥ {MANDATORY_COMMENT_MIN_LENGTH} ký tự cho mức{" "}
                          {draft.score})
                        </span>
                      )}
                    </label>
                    <span className="font-mono text-[#54665f]">
                      {draft.comment.trim().length} ký tự
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    disabled={!canEditCurrentTab}
                    value={draft.comment}
                    onChange={(e) =>
                      setDraftMap((prev) => ({
                        ...prev,
                        [crit.id]: { ...draft, comment: e.target.value },
                      }))
                    }
                    placeholder={
                      requiresStrictEvidence
                        ? "Nhập nhận xét chi tiết (tối thiểu 20 ký tự)..."
                        : "Nhận xét bổ sung (tùy chọn với mức 3–4)..."
                    }
                    className="w-full px-3 py-2 text-base sm:text-xs rounded-xl border border-[#d6ddd5] bg-white disabled:bg-stone-50"
                  />
                </div>

                <div className="bg-[#f7f8f5] rounded-xl p-3 border border-[#e3e8e2] space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[#13221d]">
                      Minh chứng kèm theo ({attachedEv.length})
                      {requiresStrictEvidence && attachedEv.length === 0 && (
                        <span className="text-red-700 ml-1">
                          · Bắt buộc ≥ 1 minh chứng cho mức {draft.score}!
                        </span>
                      )}
                    </span>
                  </div>

                  {attachedEv.map((ev, idx) => (
                    <div
                      key={idx}
                      className="text-xs bg-white rounded-lg px-2.5 py-1.5 border border-[#e3e8e2] flex items-center justify-between gap-2"
                    >
                      <span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 mr-1.5">
                          {EVIDENCE_TYPE_LABELS[ev.evidenceType] ?? ev.evidenceType}
                        </span>
                        {ev.title}
                      </span>
                    </div>
                  ))}

                  {canEditCurrentTab && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={
                          evDraftInputs[crit.id]?.evidenceType || "observation"
                        }
                        onChange={(e) =>
                          setEvDraftInputs((prev) => ({
                            ...prev,
                            [crit.id]: {
                              title: prev[crit.id]?.title || "",
                              evidenceType: e.target
                                .value as AssessmentEvidenceType,
                            },
                          }))
                        }
                        className="px-2.5 py-2 text-base sm:text-xs rounded-lg border border-[#d6ddd5] bg-white"
                      >
                        <option value="observation">Quan sát thực địa</option>
                        <option value="ops_record">
                          Dữ liệu Phạt/Nghỉ/Đổi ca
                        </option>
                        <option value="training_record">Kết quả Đào tạo</option>
                        <option value="incident_report">Biên bản sự cố</option>
                        <option value="peer_note">Ghi nhận đồng nghiệp</option>
                      </select>
                      <input
                        type="text"
                        value={evDraftInputs[crit.id]?.title || ""}
                        onChange={(e) =>
                          setEvDraftInputs((prev) => ({
                            ...prev,
                            [crit.id]: {
                              evidenceType:
                                prev[crit.id]?.evidenceType || "observation",
                              title: e.target.value,
                            },
                          }))
                        }
                        placeholder="Nhập minh chứng cụ thể (VD: Phục vụ đoàn VIP ngày 12/11)..."
                        className="flex-1 px-2.5 py-2 text-base sm:text-xs rounded-lg border border-[#d6ddd5] bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => onAddEvidenceLocal(crit.id)}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#0f4c3a] text-[#0f4c3a] text-xs font-bold hover:bg-[#f3f9f6] cursor-pointer"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        Thêm
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
