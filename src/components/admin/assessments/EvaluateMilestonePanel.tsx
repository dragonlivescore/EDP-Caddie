"use client";

import { Lock, LockOpen } from "lucide-react";
import {
  formatCompetencyGroupLabel,
  TRAINING_MILESTONES,
} from "@/lib/assessments/scoring";
import { cn } from "@/lib/utils";
import type {
  AssessmentAssignmentDetail,
  TrainingMilestoneCode,
} from "@/types/domain";

export function EvaluateMilestonePanel({
  detail,
  activeGroupCode,
  milestoneNote,
  setMilestoneNote,
  saving,
  onToggleMilestone,
}: {
  detail: AssessmentAssignmentDetail;
  activeGroupCode: string;
  milestoneNote: string;
  setMilestoneNote: (v: string) => void;
  saving: boolean;
  onToggleMilestone: (code: TrainingMilestoneCode) => void;
}) {
  const groupEvidence = (detail.trainingEvidence ?? []).filter(
    (ev) => !ev.competencyGroupCode || ev.competencyGroupCode === activeGroupCode
  );

  return (
    <>
      {detail.cycle.cycleType === "new_caddie_onboarding" && (
        <div className="bg-white rounded-2xl border border-teal-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0f4c3a] flex items-center gap-1.5">
                <LockOpen className="w-4 h-4" />
                Tiến độ mở khóa tiêu chí đào tạo CD Mới (
                {detail.assignment.unlockedMilestones.length}/4 chặng)
              </p>
              <p className="text-[11px] text-[#54665f]">
                Tiêu chí thuộc chặng chưa mở khóa sẽ tạm khóa và không tính vào mẫu số điểm.
              </p>
            </div>
            {detail.permissions.canManageMilestones && (
              <input
                type="text"
                value={milestoneNote}
                onChange={(e) => setMilestoneNote(e.target.value)}
                placeholder="Ghi chú khi mở/thu hồi chặng (tuỳ chọn)..."
                className="text-xs px-3 py-1.5 rounded-lg border border-[#d6ddd5] w-full sm:w-64"
              />
            )}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {TRAINING_MILESTONES.map((ms) => {
              const unlocked = detail.assignment.unlockedMilestones.includes(
                ms.code
              );
              return (
                <div
                  key={ms.code}
                  className={cn(
                    "rounded-xl border p-2.5 flex flex-col justify-between gap-2 text-xs",
                    unlocked
                      ? "bg-emerald-50/70 border-emerald-200"
                      : "bg-stone-50 border-[#e3e8e2]"
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-[#13221d]">
                        {ms.shortLabel}
                      </span>
                      {unlocked ? (
                        <LockOpen className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#54665f] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#54665f] mt-1 line-clamp-2">
                      {ms.description}
                    </p>
                  </div>
                  {detail.permissions.canManageMilestones && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => onToggleMilestone(ms.code)}
                      className={cn(
                        "w-full py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer disabled:opacity-50",
                        unlocked
                          ? "bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-100"
                          : "bg-[#0f4c3a] border-[#0f4c3a] text-[#f6e2b3] hover:bg-[#145a44]"
                      )}
                    >
                      {unlocked ? "Đã mở · Thu hồi" : "Mở khóa chặng"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {groupEvidence.length > 0 && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-2xl p-3.5 sm:p-4 space-y-2">
          <p className="text-xs font-bold text-teal-950">
            Minh chứng Đào tạo &amp; IDP ({formatCompetencyGroupLabel(activeGroupCode)}) ·{" "}
            {groupEvidence.length} mục
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {groupEvidence.map((ev, idx) => (
              <div
                key={`${ev.sourceType}-${idx}`}
                className="bg-white/90 border border-teal-200/80 rounded-xl px-3 py-2 text-xs"
              >
                <p className="font-semibold text-[#13221d]">{ev.title}</p>
                <p className="text-[11px] text-[#54665f] mt-0.5">{ev.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
