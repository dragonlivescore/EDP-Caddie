"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  MessageSquareWarning,
  Save,
  Send,
  ShieldAlert,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import {
  calculateAssessmentScores,
  formatCompetencyGroupLabel,
  getApplicableGroups,
  isCriterionUnlocked,
  type ResponseInputItem,
} from "@/lib/assessments/scoring";
import { cn } from "@/lib/utils";
import type {
  AssessmentAssignmentDetail,
  AssessmentEvidenceType,
  AssessmentResponderType,
  TrainingMilestoneCode,
} from "@/types/domain";
import {
  EvaluateCriteriaList,
  type DraftEvidenceItem,
} from "./assessments/EvaluateCriteriaList";
import { EvaluateGovernancePanels } from "./assessments/EvaluateGovernancePanels";
import { EvaluateMilestonePanel } from "./assessments/EvaluateMilestonePanel";
import { EvaluateOpsReferenceCard } from "./assessments/EvaluateOpsReferenceCard";

export function AssessmentEvaluateClient({
  initialDetail,
  backHref,
  defaultMode,
}: {
  initialDetail: AssessmentAssignmentDetail;
  backHref: string;
  defaultMode: "self" | "manager" | "trainer" | "readonly";
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<AssessmentAssignmentDetail>(initialDetail);

  const initialTab: AssessmentResponderType = useMemo(() => {
    if (defaultMode === "self") return "self";
    if (defaultMode === "trainer") return "trainer";
    if (detail.permissions.canEditManager) return "manager";
    if (detail.permissions.canEditTrainer) return "trainer";
    if (detail.permissions.canEditSelf) return "self";
    return detail.permissions.canSeeManagerScores ? "manager" : "self";
  }, [defaultMode, detail.permissions]);

  const [responderTab, setResponderTab] =
    useState<AssessmentResponderType>(initialTab);
  const [activeGroupCode, setActiveGroupCode] = useState<string>(
    detail.framework.groups[0]?.code || "A"
  );

  const buildDraftMap = (
    d: AssessmentAssignmentDetail,
    tab: AssessmentResponderType
  ): Record<string, ResponseInputItem> => {
    const source =
      tab === "self"
        ? d.selfResponses
        : tab === "manager"
          ? d.managerResponses
          : d.trainerResponses;
    const map: Record<string, ResponseInputItem> = {};
    for (const g of d.framework.groups) {
      for (const c of g.criteria) {
        const found = source.find((r) => r.criteriaId === c.id);
        map[c.id] = {
          criteriaId: c.id,
          score: found?.score ?? null,
          isNa: found?.isNa ?? false,
          comment: found?.comment ?? "",
        };
      }
    }
    return map;
  };

  const [draftMap, setDraftMap] = useState<Record<string, ResponseInputItem>>(
    () => buildDraftMap(initialDetail, initialTab)
  );
  const [pendingEvidence, setPendingEvidence] = useState<DraftEvidenceItem[]>(
    []
  );
  const [evDraftInputs, setEvDraftInputs] = useState<
    Record<string, { title: string; evidenceType: AssessmentEvidenceType }>
  >({});

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [revisionNote, setRevisionNote] = useState("");
  const [calScore, setCalScore] = useState(
    String(
      detail.assignment.calibratedTotalScore ??
        detail.assignment.managerTotalScore ??
        3.5
    )
  );
  const [calRationale, setCalRationale] = useState("");
  const [appealReason, setAppealReason] = useState("");
  const [resolveNote, setResolveNote] = useState("");
  const [resolveScore, setResolveScore] = useState("");
  const [milestoneNote, setMilestoneNote] = useState("");

  function switchResponderTab(tab: AssessmentResponderType) {
    setResponderTab(tab);
    setDraftMap(buildDraftMap(detail, tab));
    setPendingEvidence([]);
    setEvDraftInputs({});
    setFeedback(null);
  }

  const canEditCurrentTab =
    (responderTab === "self" && detail.permissions.canEditSelf) ||
    (responderTab === "manager" && detail.permissions.canEditManager) ||
    (responderTab === "trainer" && detail.permissions.canEditTrainer);

  const applicableGroups = useMemo(
    () => getApplicableGroups(detail.framework, detail.assignment.teamType),
    [detail.framework, detail.assignment.teamType]
  );

  const draftArray = useMemo(() => Object.values(draftMap), [draftMap]);
  const liveScoring = useMemo(
    () =>
      calculateAssessmentScores(detail.framework, draftArray, {
        employeeTeamType: detail.assignment.teamType,
        cycleType: detail.cycle.cycleType,
        unlockedMilestones: detail.assignment.unlockedMilestones,
      }),
    [
      detail.framework,
      draftArray,
      detail.assignment.teamType,
      detail.cycle.cycleType,
      detail.assignment.unlockedMilestones,
    ]
  );

  const existingEvidenceForTab = useMemo(
    () => detail.evidence.filter((e) => e.responderType === responderTab),
    [detail.evidence, responderTab]
  );

  function addEvidenceLocal(criteriaId: string) {
    const inp = evDraftInputs[criteriaId];
    const title = inp?.title?.trim() || "";
    if (title.length < 3) {
      setFeedback({
        type: "err",
        text: "Nội dung minh chứng cần ít nhất 3 ký tự.",
      });
      return;
    }
    setPendingEvidence((prev) => [
      ...prev,
      {
        criteriaId,
        evidenceType: inp?.evidenceType || "observation",
        title,
      },
    ]);
    setEvDraftInputs((prev) => ({
      ...prev,
      [criteriaId]: {
        title: "",
        evidenceType: inp?.evidenceType || "observation",
      },
    }));
  }

  async function handleSave(submit: boolean) {
    setSaving(true);
    setFeedback(null);
    try {
      const editableCriteriaIds = new Set<string>();
      for (const g of applicableGroups) {
        for (const c of g.criteria) {
          const unlocked = isCriterionUnlocked(
            c,
            detail.cycle.cycleType,
            detail.assignment.unlockedMilestones
          );
          if (!unlocked) continue;
          if (responderTab === "trainer" && !c.evaluatedByTrainer) continue;
          editableCriteriaIds.add(c.id);
        }
      }

      const autoAddedEvidence: DraftEvidenceItem[] = [];
      const mergedCriteriaIds: string[] = [];
      for (const [criteriaId, inp] of Object.entries(evDraftInputs)) {
        if (!editableCriteriaIds.has(criteriaId)) continue;
        const trimmedTitle = inp?.title?.trim() || "";
        if (trimmedTitle.length >= 3) {
          autoAddedEvidence.push({
            criteriaId,
            evidenceType: inp.evidenceType || "observation",
            title: trimmedTitle,
          });
          mergedCriteriaIds.push(criteriaId);
        }
      }
      const evidenceToSend = [...pendingEvidence, ...autoAddedEvidence];

      const res = await fetch(
        `/api/assessments/assignments/${detail.assignment.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            responderType: responderTab,
            submit,
            responses: draftArray,
            evidence: evidenceToSend,
          }),
        }
      );
      const json = (await res.json()) as {
        data?: AssessmentAssignmentDetail;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setFeedback({
          type: "err",
          text: json.error || "Không thể lưu phiếu đánh giá",
        });
        return;
      }
      setDetail(json.data);
      setDraftMap(buildDraftMap(json.data, responderTab));
      setPendingEvidence([]);
      if (mergedCriteriaIds.length > 0) {
        setEvDraftInputs((prev) => {
          const next = { ...prev };
          for (const cid of mergedCriteriaIds) {
            delete next[cid];
          }
          return next;
        });
      }
      router.refresh();
      setFeedback({
        type: "ok",
        text: submit
          ? "Đã nộp chính thức phiếu đánh giá và cập nhật điểm tổng hợp!"
          : "Đã lưu nháp phiếu đánh giá.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAction(
    payload: Record<string, unknown>,
    okMessage: string
  ) {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/assessments/assignments/${detail.assignment.id}/action`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = (await res.json()) as {
        data?: AssessmentAssignmentDetail;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setFeedback({ type: "err", text: json.error || "Thao tác thất bại" });
        return;
      }
      setDetail(json.data);
      setRevisionNote("");
      setCalRationale("");
      setAppealReason("");
      setResolveNote("");
      router.refresh();
      setFeedback({ type: "ok", text: okMessage });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleMilestone(code: TrainingMilestoneCode) {
    if (!detail.permissions.canManageMilestones || saving) return;
    const current = detail.assignment.unlockedMilestones ?? [];
    const exists = current.includes(code);
    const next = exists
      ? current.filter((m) => m !== code)
      : [...current, code];

    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/assessments/assignments/${detail.assignment.id}/milestones`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            unlockedMilestones: next,
            note: milestoneNote.trim() || null,
          }),
        }
      );
      const json = (await res.json()) as {
        data?: AssessmentAssignmentDetail;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setFeedback({
          type: "err",
          text: json.error || "Không thể cập nhật tiến độ mở khóa đào tạo.",
        });
        return;
      }
      setDetail(json.data);
      setMilestoneNote("");
      router.refresh();
      setFeedback({
        type: "ok",
        text: exists
          ? `Đã khóa lại chặng đào tạo (${code}).`
          : `Đã mở khóa tiêu chí thuộc chặng ${code}.`,
      });
    } finally {
      setSaving(false);
    }
  }

  const activeGroup =
    applicableGroups.find((g) => g.code === activeGroupCode) ||
    applicableGroups[0];

  return (
    <div className="max-w-5xl mx-auto space-y-4 sm:space-y-5">
      {/* Back + Employee Header */}
      <div className="flex items-center justify-between gap-2">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#54665f] hover:text-[#0f4c3a]"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại
        </Link>
        <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-white border border-[#d6ddd5] text-[#54665f]">
          {detail.cycle.code} · {detail.cycle.status}
        </span>
      </div>

      {/* Prominent Profile + Score Header */}
      <div className="bg-gradient-to-r from-[#092c22] via-[#0f4c3a] to-[#145a44] text-white rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CdCodeBadge
              code={detail.assignment.cdCode}
              fallbackLabel={detail.assignment.employeeCode}
              size="lg"
              variant="gold"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold">
                  {detail.assignment.employeeName}
                </h1>
                {detail.cycle.cycleType === "new_caddie_onboarding" && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e7cf96] text-[#092c22]">
                    CD Mới · Mở khóa theo đào tạo
                  </span>
                )}
              </div>
              <p className="text-xs text-emerald-100/85">
                {detail.assignment.teamName || "Ban Quản lý"} ·{" "}
                {detail.assignment.caddieGrade
                  ? `Hạng ${detail.assignment.caddieGrade}`
                  : detail.assignment.positionName}{" "}
                · Người chấm:{" "}
                <strong>{detail.assignment.evaluatorName || "Chưa gán"}</strong>
              </p>
            </div>
          </div>

          {detail.permissions.canSeeTotalScore && (
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-center">
                <p className="text-[10px] uppercase text-emerald-100/80">
                  Tự chấm
                </p>
                <p className="text-lg font-bold font-mono text-white">
                  {detail.assignment.selfTotalScore?.toFixed(2) ?? "—"}
                </p>
              </div>
              <div className="bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-center">
                <p className="text-[10px] uppercase text-emerald-100/80">
                  Quản lý
                </p>
                <p className="text-lg font-bold font-mono text-[#e7cf96]">
                  {detail.assignment.managerTotalScore?.toFixed(2) ?? "—"}
                </p>
              </div>
              {(detail.assignment.finalTotalScore ??
                detail.assignment.calibratedTotalScore) !== null && (
                <div className="bg-[#e7cf96] text-[#092c22] rounded-xl px-3 py-2 text-center">
                  <p className="text-[10px] font-bold uppercase">Chốt cuối</p>
                  <p className="text-lg font-bold font-mono">
                    {(
                      detail.assignment.finalTotalScore ??
                      detail.assignment.calibratedTotalScore
                    )?.toFixed(2)}
                  </p>
                </div>
              )}
              {detail.assignment.showStarBadge && (
                <div className="bg-white rounded-xl px-3 py-2 flex flex-col items-center justify-center">
                  <p className="text-[10px] font-bold uppercase text-[#54665f]">
                    Xếp sao
                  </p>
                  <StarRatingBadge
                    size="sm"
                    showNumeric={false}
                    score={
                      detail.assignment.finalTotalScore ??
                      detail.assignment.calibratedTotalScore ??
                      detail.assignment.managerTotalScore ??
                      liveScoring.totalScore
                    }
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-black/20 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>
            Tiến độ phiếu đang mở:{" "}
            <strong className="font-mono text-[#e7cf96]">
              {liveScoring.answeredCount}/{liveScoring.totalCriteriaCount}
            </strong>{" "}
            tiêu chí (N/A: {liveScoring.naCount})
          </span>
          {detail.permissions.canSeeTotalScore && (
            <span>
              Điểm tạm tính theo trọng số:{" "}
              <strong className="font-mono text-sm text-[#e7cf96]">
                {liveScoring.totalScore !== null
                  ? `${liveScoring.totalScore.toFixed(2)} / 5.00`
                  : "—"}
              </strong>
            </span>
          )}
        </div>
      </div>

      {detail.assignment.revisionNote && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
          <MessageSquareWarning className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">CD Master / GOM yêu cầu bổ sung căn cứ:</p>
            <p className="mt-0.5">{detail.assignment.revisionNote}</p>
          </div>
        </div>
      )}

      <EvaluateOpsReferenceCard ops={detail.opsSnapshot} />

      {/* Responder Role Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(detail.permissions.canEditSelf ||
          detail.selfResponses.length > 0 ||
          defaultMode === "self") && (
          <button
            type="button"
            onClick={() => switchResponderTab("self")}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer",
              responderTab === "self"
                ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                : "bg-white text-[#54665f] border-[#d6ddd5]"
            )}
          >
            Tự đánh giá (CD)
          </button>
        )}
        {(detail.permissions.canEditManager ||
          detail.permissions.canSeeManagerScores) && (
          <button
            type="button"
            onClick={() => switchResponderTab("manager")}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer",
              responderTab === "manager"
                ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                : "bg-white text-[#54665f] border-[#d6ddd5]"
            )}
          >
            Quản lý đánh giá (
            {detail.assignment.evaluatorRoleType === "gom"
              ? "GOM"
              : "Tổ trưởng/Master"}
            )
          </button>
        )}
        {(detail.permissions.canEditTrainer ||
          detail.trainerResponses.length > 0) && (
          <button
            type="button"
            onClick={() => switchResponderTab("trainer")}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer",
              responderTab === "trainer"
                ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                : "bg-white text-[#54665f] border-[#d6ddd5]"
            )}
          >
            Trainer chấm chuyên môn
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={cn(
            "p-3.5 rounded-xl border text-xs flex items-start gap-2",
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          {feedback.type === "err" ? (
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {responderTab === "manager" &&
        !detail.permissions.canEditManager &&
        detail.permissions.canSeeManagerScores &&
        detail.cycle.status !== "locked" &&
        detail.cycle.status !== "published" && (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              <strong>Chế độ chỉ đọc (Read-only):</strong> Bạn đang xem phiếu
              đánh giá với quyền trực hộ hoặc chỉ xem — không thể chấm, sửa hoặc
              nộp điểm cho nhân sự ngoài tổ chính của mình.
            </span>
          </div>
        )}

      {/* Group Selector Pills */}
      {applicableGroups.length === 0 || !activeGroup ? (
        <div className="p-6 rounded-2xl bg-white border border-[#e3e8e2] text-center text-xs text-[#54665f]">
          Khung năng lực hiện chưa có nhóm tiêu chí áp dụng cho phiếu đánh giá này.
        </div>
      ) : (
        <>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {applicableGroups.map((g) => {
              const liveG = liveScoring.groups.find((x) => x.groupId === g.id);
              const active = g.code === activeGroup.code;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGroupCode(g.code)}
                  className={cn(
                    "px-3.5 py-2.5 rounded-xl border text-xs font-bold whitespace-nowrap transition cursor-pointer",
                    active
                      ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                      : "bg-white text-[#13221d] border-[#d6ddd5] hover:bg-[#f7f8f5]"
                  )}
                >
                  {formatCompetencyGroupLabel(g.code)}: {g.name} ({g.weightPercent}%)
                  {detail.permissions.canSeeTotalScore &&
                    liveG?.score !== null &&
                    liveG && (
                      <span className="ml-1.5 font-mono opacity-90">
                        · {liveG.score.toFixed(2)}
                      </span>
                    )}
                </button>
              );
            })}
          </div>

          <EvaluateMilestonePanel
            detail={detail}
            activeGroupCode={activeGroup.code}
            milestoneNote={milestoneNote}
            setMilestoneNote={setMilestoneNote}
            saving={saving}
            onToggleMilestone={(code) => void handleToggleMilestone(code)}
          />

          <EvaluateCriteriaList
            detail={detail}
            activeGroup={activeGroup}
            responderTab={responderTab}
            canEditCurrentTab={canEditCurrentTab}
            draftMap={draftMap}
            setDraftMap={setDraftMap}
            existingEvidenceForTab={existingEvidenceForTab}
            pendingEvidence={pendingEvidence}
            evDraftInputs={evDraftInputs}
            setEvDraftInputs={setEvDraftInputs}
            onAddEvidenceLocal={addEvidenceLocal}
          />
        </>
      )}

      {canEditCurrentTab && (
        <div className="sticky bottom-16 lg:bottom-4 z-20 bg-white/95 backdrop-blur border border-[#d6ddd5] rounded-2xl p-3.5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-[#54665f]">
            Lưu nháp bất kỳ lúc nào; khi bấm <strong>Nộp chính thức</strong>, hệ thống kiểm tra đủ nhận xét ≥ 20 ký tự &amp; minh chứng cho mức 1, 2, 5.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(false)}
              className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#0f4c3a] text-[#0f4c3a] text-xs font-bold hover:bg-[#f3f9f6] cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              Lưu nháp
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(true)}
              className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Nộp chính thức
            </button>
          </div>
        </div>
      )}

      <EvaluateGovernancePanels
        detail={detail}
        saving={saving}
        revisionNote={revisionNote}
        setRevisionNote={setRevisionNote}
        calScore={calScore}
        setCalScore={setCalScore}
        calRationale={calRationale}
        setCalRationale={setCalRationale}
        appealReason={appealReason}
        setAppealReason={setAppealReason}
        resolveNote={resolveNote}
        setResolveNote={setResolveNote}
        resolveScore={resolveScore}
        setResolveScore={setResolveScore}
        onAction={(payload, msg) => void handleAction(payload, msg)}
      />
    </div>
  );
}
