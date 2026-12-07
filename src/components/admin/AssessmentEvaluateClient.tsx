"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FilePlus2,
  Gavel,
  MessageSquareWarning,
  Save,
  Scale,
  Send,
  ShieldAlert,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  BEHAVIOR_LEVEL_META,
  calculateAssessmentScores,
  MANDATORY_COMMENT_MIN_LENGTH,
  type ResponseInputItem,
} from "@/lib/assessments/scoring";
import { cn, formatDateVi, formatPenaltyDays } from "@/lib/utils";
import type {
  AssessmentAssignmentDetail,
  AssessmentEvidenceType,
  AssessmentResponderType,
} from "@/types/domain";

interface DraftEvidenceItem {
  criteriaId: string;
  evidenceType: AssessmentEvidenceType;
  title: string;
  description?: string;
}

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

  // Build initial editable draft map for the active responderTab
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

  const [draftMap, setDraftMap] = useState<Record<string, ResponseInputItem>>(() =>
    buildDraftMap(initialDetail, initialTab)
  );
  const [pendingEvidence, setPendingEvidence] = useState<DraftEvidenceItem[]>([]);
  const [evDraftInputs, setEvDraftInputs] = useState<
    Record<string, { title: string; evidenceType: AssessmentEvidenceType }>
  >({});

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Revision, Calibration & Appeal states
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

  function switchResponderTab(tab: AssessmentResponderType) {
    setResponderTab(tab);
    setDraftMap(buildDraftMap(detail, tab));
    setPendingEvidence([]);
    setFeedback(null);
  }

  const canEditCurrentTab =
    (responderTab === "self" && detail.permissions.canEditSelf) ||
    (responderTab === "manager" && detail.permissions.canEditManager) ||
    (responderTab === "trainer" && detail.permissions.canEditTrainer);

  const draftArray = useMemo(() => Object.values(draftMap), [draftMap]);
  const liveScoring = useMemo(
    () => calculateAssessmentScores(detail.framework, draftArray),
    [detail.framework, draftArray]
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
      [criteriaId]: { title: "", evidenceType: inp?.evidenceType || "observation" },
    }));
  }

  async function handleSave(submit: boolean) {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/assessments/assignments/${detail.assignment.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            responderType: responderTab,
            submit,
            responses: draftArray,
            evidence: pendingEvidence,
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

  async function handleAction(payload: Record<string, unknown>, okMessage: string) {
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

  const activeGroup =
    detail.framework.groups.find((g) => g.code === activeGroupCode) ||
    detail.framework.groups[0];

  const ops = detail.opsSnapshot;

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
              <h1 className="text-lg sm:text-xl font-bold">
                {detail.assignment.employeeName}
              </h1>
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
            <div className="flex items-center gap-2 sm:gap-3">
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
            </div>
          )}
        </div>

        {/* Live calculation preview for current responder */}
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

      {/* Revision Note Alert if requested */}
      {detail.assignment.revisionNote && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
          <MessageSquareWarning className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">CD Master / GOM yêu cầu bổ sung căn cứ:</p>
            <p className="mt-0.5">{detail.assignment.revisionNote}</p>
          </div>
        </div>
      )}

      {/* Auto-Linked Phase 2 Ops Reference Card */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#13221d] flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-[#0f4c3a]" />
            Dữ liệu Phạt · Xin nghỉ · Xin đổi ca trong kỳ ({formatDateVi(ops.fromDate)} →{" "}
            {formatDateVi(ops.toDate)}) — Tự động liên kết Nhóm C
          </p>
          {ops.hasAlert && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
              <AlertTriangle className="w-3 h-3" /> Vượt ngưỡng mềm
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-2.5">
            <p className="text-[11px] text-[#54665f]">Vi phạm / Phạt</p>
            <p className="font-bold font-mono text-[#13221d] mt-0.5">
              {ops.penaltyCount} lần · {formatPenaltyDays(ops.totalPenaltyDays)}
            </p>
          </div>
          <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-2.5">
            <p className="text-[11px] text-[#54665f]">Xin nghỉ</p>
            <p className="font-bold font-mono text-[#13221d] mt-0.5">
              {ops.leaveCount} lần
            </p>
          </div>
          <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-2.5">
            <p className="text-[11px] text-[#54665f]">Xin đổi ca</p>
            <p className="font-bold font-mono text-[#13221d] mt-0.5">
              {ops.shiftSwapCount} lần
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5">
            <p className="text-[11px] text-emerald-900">Hỗ trợ đổi ca (tích cực)</p>
            <p className="font-bold font-mono text-emerald-900 mt-0.5">
              {ops.swapSupportCount} lần
            </p>
          </div>
        </div>

        {ops.recentPenalties.length > 0 && (
          <div className="text-[11px] bg-red-50/60 border border-red-200/70 rounded-xl p-2.5 space-y-1">
            <p className="font-bold text-red-900 flex items-center gap-1">
              <Gavel className="w-3.5 h-3.5" /> Chi tiết lỗi phạt trong kỳ (tham chiếu
              chưa trừ điểm cứng):
            </p>
            {ops.recentPenalties.map((p) => (
              <p key={p.id} className="text-red-950">
                • <span className="font-mono">{formatDateVi(p.incidentDate)}</span>:{" "}
                {p.violationContent} (<strong>{formatPenaltyDays(p.penaltyDays)}</strong>)
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Responder Role Tabs (Self / Manager / Trainer) */}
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
            Quản lý đánh giá ({detail.assignment.evaluatorRoleType === "gom" ? "GOM" : "Tổ trưởng/Master"})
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
            Trainer chấm chuyên môn (Nhóm A &amp; An toàn)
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

      {/* Group Selector Pills (A - E) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {detail.framework.groups.map((g) => {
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
              Nhóm {g.code} ({g.weightPercent}%)
              {detail.permissions.canSeeTotalScore && liveG?.score !== null && liveG && (
                <span className="ml-1.5 font-mono opacity-90">
                  · {liveG.score.toFixed(2)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Criteria List for Active Group */}
      <div className="space-y-3">
        {activeGroup.criteria.map((crit) => {
          const disabledForTrainer =
            responderTab === "trainer" && !crit.evaluatedByTrainer;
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
                disabledForTrainer
                  ? "opacity-55 border-[#e3e8e2]"
                  : requiresStrictEvidence
                    ? "border-amber-300"
                    : "border-[#e3e8e2]"
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-[#13221d]">
                    <span className="font-mono text-[#0f4c3a] mr-1.5">
                      {crit.code}
                    </span>
                    {crit.name}
                  </p>
                  <p className="text-xs text-[#54665f] mt-0.5">{crit.description}</p>
                </div>
                {responderTab !== "self" && selfRef && (
                  <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-sky-50 text-sky-900 border border-sky-200 shrink-0">
                    CD tự chấm: {selfRef.isNa ? "N/A" : `${selfRef.score ?? "—"}/5`}
                  </span>
                )}
              </div>

              {disabledForTrainer ? (
                <p className="text-xs text-[#54665f] italic">
                  Tiêu chí này do Tổ trưởng / CD Master đánh giá (ngoài phạm vi chuyên môn Trainer).
                </p>
              ) : (
                <>
                  {/* 5-Level + N/A Touch Buttons (>= 44px) */}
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

                  {/* Behavioral Anchor Description */}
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
                          <strong className="text-[#13221d]">{b.levelLabel}:</strong>{" "}
                          {b.behaviorDescription}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Self comment reference when Manager reviews */}
                  {responderTab !== "self" && selfRef?.comment && (
                    <div className="text-xs bg-sky-50/60 border border-sky-200/70 rounded-xl p-2.5 text-sky-950">
                      <strong>Nhận xét tự đánh giá:</strong> {selfRef.comment}
                    </div>
                  )}

                  {/* Comment Input */}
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
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#d6ddd5] bg-white disabled:bg-stone-50"
                    />
                  </div>

                  {/* Evidence Box */}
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
                          <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 mr-1.5">
                            {ev.evidenceType}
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
                                evidenceType: e.target.value as AssessmentEvidenceType,
                              },
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-[#d6ddd5] bg-white"
                        >
                          <option value="observation">Quan sát thực địa</option>
                          <option value="ops_record">Dữ liệu Phạt/Nghỉ/Đổi ca</option>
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
                          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#d6ddd5] bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => addEvidenceLocal(crit.id)}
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

      {/* Save / Submit Action Bar */}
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

      {/* Governance Panels: Step 6 Revision Request & Step 7 Calibration */}
      {(detail.permissions.canRequestRevision || detail.permissions.canCalibrate) && (
        <div className="grid md:grid-cols-2 gap-4">
          {detail.permissions.canRequestRevision && (
            <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                <MessageSquareWarning className="w-4 h-4 text-red-700" />
                Bước 6: CD Master / GOM Yêu cầu bổ sung căn cứ
              </h3>
              <textarea
                rows={2}
                value={revisionNote}
                onChange={(e) => setRevisionNote(e.target.value)}
                placeholder="Ghi rõ nội dung cần CD hoặc Tổ trưởng bổ sung (≥ 10 ký tự)..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#d6ddd5]"
              />
              <button
                type="button"
                disabled={saving || revisionNote.trim().length < 10}
                onClick={() =>
                  void handleAction(
                    { action: "revision_request", note: revisionNote },
                    "Đã gửi yêu cầu bổ sung căn cứ."
                  )
                }
                className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer disabled:opacity-50"
              >
                Gửi yêu cầu bổ sung
              </button>
            </div>
          )}

          {detail.permissions.canCalibrate && (
            <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-[#0f4c3a]" />
                Bước 7: Hiệu chỉnh điểm (Calibration)
              </h3>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max="5"
                  value={calScore}
                  onChange={(e) => setCalScore(e.target.value)}
                  className="px-3 py-2 text-xs font-mono font-bold rounded-xl border border-[#d6ddd5]"
                  placeholder="3.80"
                />
                <input
                  type="text"
                  value={calRationale}
                  onChange={(e) => setCalRationale(e.target.value)}
                  placeholder="Lý do hiệu chỉnh (≥ 15 ký tự)..."
                  className="col-span-2 px-3 py-2 text-xs rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <button
                type="button"
                disabled={saving || calRationale.trim().length < 15}
                onClick={() =>
                  void handleAction(
                    {
                      action: "calibrate",
                      calibratedScore: Number(calScore),
                      rationale: calRationale,
                    },
                    "Đã hiệu chỉnh điểm thành công."
                  )
                }
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
              >
                Lưu điểm hiệu chỉnh
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step 9: CD Acknowledge or Appeal when Published */}
      {detail.permissions.canAcknowledgeOrAppeal && (
        <div className="bg-white rounded-2xl border-2 border-[#0f4c3a] p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0f4c3a]" />
            Bước 9: Xác nhận kết quả đã công bố hoặc Gửi đề nghị xem xét lại
          </h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void handleAction(
                  { action: "acknowledge" },
                  "Bạn đã xác nhận kết quả đánh giá kỳ này."
                )
              }
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer"
            >
              Xác nhận đồng ý kết quả
            </button>
            <div className="flex-1 flex gap-2">
              <input
                type="text"
                value={appealReason}
                onChange={(e) => setAppealReason(e.target.value)}
                placeholder="Nếu cần xem xét lại, nhập lý do (≥ 15 ký tự)..."
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#d6ddd5]"
              />
              <button
                type="button"
                disabled={saving || appealReason.trim().length < 15}
                onClick={() =>
                  void handleAction(
                    { action: "appeal", reason: appealReason },
                    "Đã gửi đề nghị xem xét lại tới CD Master & GOM."
                  )
                }
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer disabled:opacity-50"
              >
                Gửi đề nghị xem xét lại
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pending Appeals Resolution (GOM / CD Master) */}
      {detail.appeals.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#13221d]">
            Lịch sử đề nghị xem xét lại ({detail.appeals.length})
          </h3>
          {detail.appeals.map((ap) => (
            <div
              key={ap.id}
              className="p-3 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] text-xs space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold">
                  Trạng thái: <span className="uppercase">{ap.status}</span>
                </span>
                <span className="text-[#54665f]">{formatDateVi(ap.createdAt)}</span>
              </div>
              <p>Lý do CD gửi: “{ap.reason}”</p>
              {ap.resolutionNote && (
                <p className="text-emerald-900 font-medium">
                  Phản hồi ({ap.resolvedByName}): {ap.resolutionNote}
                </p>
              )}
              {ap.status === "pending" && detail.permissions.canResolveAppeal && (
                <div className="pt-2 border-t border-[#e3e8e2] flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={resolveNote}
                    onChange={(e) => setResolveNote(e.target.value)}
                    placeholder="Nội dung phản hồi (≥ 10 ký tự)..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    max="5"
                    value={resolveScore}
                    onChange={(e) => setResolveScore(e.target.value)}
                    placeholder="Điểm mới (nếu sửa)"
                    className="w-36 px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white font-mono"
                  />
                  <button
                    type="button"
                    disabled={saving || resolveNote.trim().length < 10}
                    onClick={() =>
                      void handleAction(
                        {
                          action: "resolve_appeal",
                          appealId: ap.id,
                          decision: "accepted",
                          resolutionNote: resolveNote,
                          ...(resolveScore ? { adjustedFinalScore: Number(resolveScore) } : {}),
                        },
                        "Đã xử lý đề nghị xem xét lại."
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f6e2b3] font-bold cursor-pointer disabled:opacity-50"
                  >
                    Chấp nhận &amp; Cập nhật
                  </button>
                  <button
                    type="button"
                    disabled={saving || resolveNote.trim().length < 10}
                    onClick={() =>
                      void handleAction(
                        {
                          action: "resolve_appeal",
                          appealId: ap.id,
                          decision: "rejected",
                          resolutionNote: resolveNote,
                        },
                        "Đã phản hồi giữ nguyên kết quả."
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-[#d6ddd5] bg-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Giữ nguyên điểm
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
