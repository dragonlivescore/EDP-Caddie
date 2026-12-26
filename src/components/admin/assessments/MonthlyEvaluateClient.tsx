"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Save,
  Send,
  ShieldAlert,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import {
  BEHAVIOR_LEVEL_META,
  calculateAssessmentScores,
  getApplicableGroups,
  type ResponseInputItem,
} from "@/lib/assessments/scoring";
import { cn, formatDateVi } from "@/lib/utils";
import type { AssessmentAssignmentDetail } from "@/types/domain";
import { EvaluateGovernancePanels } from "./EvaluateGovernancePanels";
import { EvaluateOpsReferenceCard } from "./EvaluateOpsReferenceCard";

export function MonthlyEvaluateClient({
  initialDetail,
  backHref,
  nextAssignmentId,
  nextAssignmentLabel,
}: {
  initialDetail: AssessmentAssignmentDetail;
  backHref: string;
  nextAssignmentId?: string | null;
  nextAssignmentLabel?: string | null;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<AssessmentAssignmentDetail>(initialDetail);

  const applicableGroups = useMemo(
    () => getApplicableGroups(detail.framework, detail.assignment.teamType),
    [detail.framework, detail.assignment.teamType]
  );
  const coreGroups = useMemo(
    () => applicableGroups.filter((g) => !g.isBonus),
    [applicableGroups]
  );
  const bonusGroup = useMemo(
    () => applicableGroups.find((g) => g.isBonus) ?? null,
    [applicableGroups]
  );

  const buildScoresFromDetail = (
    d: AssessmentAssignmentDetail
  ): Record<string, 1 | 2 | 3 | 4 | 5 | null> => {
    const map: Record<string, 1 | 2 | 3 | 4 | 5 | null> = {};
    for (const g of d.framework.groups) {
      if (g.isBonus) continue;
      const crit = g.criteria[0];
      if (!crit) continue;
      const resp = d.managerResponses.find((r) => r.criteriaId === crit.id);
      map[crit.id] = resp?.score ?? null;
    }
    return map;
  };

  const [scoresByCriteriaId, setScoresByCriteriaId] = useState<
    Record<string, 1 | 2 | 3 | 4 | 5 | null>
  >(() => buildScoresFromDetail(initialDetail));
  const [bonusAwarded, setBonusAwarded] = useState<boolean>(
    Boolean(initialDetail.assignment.bonusAwarded)
  );
  const [bonusNote, setBonusNote] = useState<string>(
    initialDetail.assignment.bonusNote ?? ""
  );
  const [generalComment, setGeneralComment] = useState<string>(
    initialDetail.assignment.generalComment ?? ""
  );
  const [expandedGuideGroupId, setExpandedGuideGroupId] = useState<string | null>(
    null
  );

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Governance states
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

  const canEdit = detail.permissions.canEditManager;

  const responseArray: ResponseInputItem[] = useMemo(() => {
    const arr: ResponseInputItem[] = [];
    for (const g of coreGroups) {
      const crit = g.criteria[0];
      if (!crit) continue;
      arr.push({
        criteriaId: crit.id,
        score: scoresByCriteriaId[crit.id] ?? null,
        isNa: false,
        comment: "",
      });
    }
    if (bonusGroup?.criteria[0]) {
      arr.push({
        criteriaId: bonusGroup.criteria[0].id,
        score: bonusAwarded ? 5 : null,
        isNa: !bonusAwarded,
        comment: bonusAwarded ? bonusNote.trim() : "",
      });
    }
    return arr;
  }, [coreGroups, bonusGroup, scoresByCriteriaId, bonusAwarded, bonusNote]);

  const liveScoring = useMemo(
    () =>
      calculateAssessmentScores(detail.framework, responseArray, {
        employeeTeamType: detail.assignment.teamType,
        cycleType: "monthly",
        bonusAwarded,
        bonusNote,
      }),
    [detail.framework, responseArray, detail.assignment.teamType, bonusAwarded, bonusNote]
  );

  const isPublishedOrLocked =
    detail.cycle.status === "published" || detail.cycle.status === "locked";
  const displayScore =
    (isPublishedOrLocked ? detail.assignment.finalTotalScore : null) ??
    detail.assignment.calibratedTotalScore ??
    liveScoring.totalScore ??
    detail.assignment.managerTotalScore;
  const displayPercent =
    displayScore !== null ? Math.round((displayScore / 5) * 100) : null;
  const configuredBonusPoints = bonusGroup
    ? Math.round((bonusGroup.weightPercent / 100) * 5 * 100) / 100
    : 0.25;

  async function handleSave(submit: boolean, goNextAfter = false) {
    if (submit && bonusAwarded && bonusNote.trim().length < 3) {
      setFeedback({
        type: "err",
        text: "Khi bật Khen thưởng (+5%), vui lòng nhập ghi chú lý do khen thưởng (tối thiểu 3 ký tự).",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/assessments/assignments/${detail.assignment.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            responderType: "manager",
            submit,
            responses: responseArray,
            bonusAwarded,
            bonusNote: bonusAwarded ? bonusNote.trim() : null,
            generalComment: generalComment.trim() || null,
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
          text: json.error || "Không thể lưu phiếu đánh giá tháng.",
        });
        return;
      }

      setDetail(json.data);
      setScoresByCriteriaId(buildScoresFromDetail(json.data));
      setBonusAwarded(Boolean(json.data.assignment.bonusAwarded));
      setBonusNote(json.data.assignment.bonusNote ?? "");
      setGeneralComment(json.data.assignment.generalComment ?? "");
      router.refresh();

      if (goNextAfter && nextAssignmentId) {
        router.push(`/admin/assessments/${nextAssignmentId}`);
        return;
      }

      setFeedback({
        type: "ok",
        text: submit
          ? "Đã nộp điểm đánh giá tháng thành công!"
          : "Đã lưu nháp điểm đánh giá tháng.",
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

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      {/* Top breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#54665f] hover:text-[#0f4c3a]"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại danh sách Đánh giá tháng
        </Link>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-white border border-[#d6ddd5] text-[#54665f]">
            {detail.cycle.code} · {formatDateVi(detail.cycle.startDate)} →{" "}
            {formatDateVi(detail.cycle.endDate)}
          </span>
        </div>
      </div>

      {/* Header Banner with Real-time Score & Star */}
      <div className="bg-gradient-to-r from-[#092c22] via-[#0f4c3a] to-[#145a44] text-white rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e7cf96] text-[#092c22]">
                  Đánh giá Hàng tháng
                </span>
                {bonusAwarded && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-300 text-amber-950">
                    <Award className="w-3 h-3" /> Khen thưởng +5%
                  </span>
                )}
              </div>
              <p className="text-xs text-emerald-100/85 mt-0.5">
                {detail.assignment.teamName || "Ban Quản lý"} ·{" "}
                {detail.assignment.caddieGrade
                  ? `Hạng ${detail.assignment.caddieGrade}`
                  : detail.assignment.positionName}{" "}
                · Người chấm:{" "}
                <strong>{detail.assignment.evaluatorName || "Quản lý trực tiếp"}</strong>
              </p>
            </div>
          </div>

          {detail.permissions.canSeeTotalScore && (
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-center">
                <p className="text-[10px] uppercase text-emerald-100/80">
                  5 nhóm (100%)
                </p>
                <p className="text-base font-bold font-mono text-white">
                  {liveScoring.baseScore !== null && liveScoring.baseScore !== undefined
                    ? liveScoring.baseScore.toFixed(2)
                    : "—"}
                </p>
              </div>
              <div className="bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-center">
                <p className="text-[10px] uppercase text-emerald-100/80">
                  Khen thưởng
                </p>
                <p className="text-base font-bold font-mono text-amber-300">
                  {bonusAwarded ? `+${configuredBonusPoints.toFixed(2)}` : "+0"}
                </p>
              </div>
              <div className="bg-[#e7cf96] text-[#092c22] rounded-xl px-3.5 py-2 text-center">
                <p className="text-[10px] font-bold uppercase">
                  Tổng điểm ({displayPercent ?? "—"}%)
                </p>
                <p className="text-lg font-bold font-mono">
                  {displayScore !== null ? displayScore.toFixed(2) : "—"}
                </p>
              </div>
              {detail.assignment.showStarBadge && (
                <div className="bg-white rounded-xl px-3 py-2 flex flex-col items-center justify-center">
                  <p className="text-[10px] font-bold uppercase text-[#54665f]">
                    Sao hồ sơ
                  </p>
                  <StarRatingBadge
                    size="sm"
                    showNumeric={false}
                    score={displayScore}
                  />
                </div>
              )}
            </div>
          )}
        </div>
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

      {!detail.permissions.canSeeManagerScores &&
        detail.cycle.status !== "published" &&
        detail.cycle.status !== "locked" && (
          <div className="p-3.5 rounded-xl border border-sky-200 bg-sky-50 text-sky-900 text-xs flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-700" />
            <span>
              <strong>Đang trong giai đoạn Quản lý chấm điểm tháng:</strong>{" "}
              Đánh giá hàng tháng không yêu cầu tự đánh giá. Kết quả điểm chi tiết và số sao sẽ hiển thị tại đây ngay sau khi Ban Quản lý công bố kỳ tháng.
            </span>
          </div>
        )}

      {!canEdit &&
        detail.permissions.canSeeManagerScores &&
        detail.cycle.status !== "locked" &&
        detail.cycle.status !== "published" && (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              <strong>Chế độ chỉ đọc:</strong> Bạn chỉ xem phiếu đánh giá này và không có quyền chấm điểm cho nhân sự ngoài tổ chính.
            </span>
          </div>
        )}

      {/* 2-Column Side-by-Side Layout: Left = 6 Groups, Right = Sticky Ops Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Mobile: Ops card collapsed/on top; Desktop: right sticky column */}
        <div className="lg:hidden">
          <EvaluateOpsReferenceCard
            ops={detail.opsSnapshot}
            layout="sidebar"
            title="Đối chiếu Phạt · Nghỉ · Đổi ca · Đổi CD trong tháng"
          />
        </div>

        {/* Left Column: 6 Groups Direct Scoring */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef1ed] pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#13221d]">
                  Phiếu chấm 6 nhóm năng lực hàng tháng
                </h2>
                <p className="text-[11px] text-[#54665f]">
                  Chấm trực tiếp theo khung 5 bậc cho 5 nhóm cơ bản (= 100% của 5 sao) và bật Khen thưởng (+5% ốp thẳng) nếu có.
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-[#f3f9f6] text-[#0f4c3a] border border-[#cde3d8]">
                {liveScoring.answeredCount}/{coreGroups.length} nhóm chính
              </span>
            </div>

            {coreGroups.map((group, idx) => {
              const crit = group.criteria[0];
              if (!crit) return null;
              const currentScore = scoresByCriteriaId[crit.id] ?? null;
              const isGuideOpen = expandedGuideGroupId === group.id;
              const selectedIndicator = currentScore
                ? crit.behaviorIndicators.find((b) => b.level === currentScore)
                : null;

              return (
                <div
                  key={group.id}
                  className={cn(
                    "rounded-xl border p-3.5 space-y-2.5 transition",
                    currentScore !== null
                      ? "bg-[#fcfdfb] border-[#cde3d8]"
                      : "bg-[#f7f8f5]/60 border-[#e3e8e2]"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[#0f4c3a]">
                          {idx + 1}. {group.name}
                        </span>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#0f4c3a]/10 text-[#0f4c3a]">
                          {group.weightPercent}%
                        </span>
                        {group.opsReferenceEnabled && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            Đối chiếu bảng bên phải →
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#54665f] mt-0.5">
                        {group.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGuideGroupId(isGuideOpen ? null : group.id)
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#54665f] hover:text-[#0f4c3a] shrink-0 cursor-pointer"
                    >
                      <Info className="w-3.5 h-3.5" />
                      Gợi ý
                      {isGuideOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* 5-Level Selector Buttons */}
                  <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                    {([1, 2, 3, 4, 5] as const).map((lvl) => {
                      const selected = currentScore === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          disabled={!canEdit}
                          onClick={() =>
                            setScoresByCriteriaId((prev) => ({
                              ...prev,
                              [crit.id]: lvl,
                            }))
                          }
                          className={cn(
                            "min-h-[46px] px-1.5 py-2 rounded-xl border text-center transition cursor-pointer disabled:cursor-default",
                            selected
                              ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a] shadow-xs"
                              : "bg-white text-[#13221d] border-[#d6ddd5] hover:bg-[#f3f9f6]"
                          )}
                        >
                          <div className="text-sm font-bold font-mono leading-none">
                            {lvl}
                          </div>
                          <div
                            className={cn(
                              "text-[10px] font-semibold mt-1 leading-tight truncate",
                              selected ? "text-[#f6e2b3]" : "text-[#54665f]"
                            )}
                          >
                            {BEHAVIOR_LEVEL_META[lvl].shortLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {selectedIndicator && !isGuideOpen && (
                    <p className="text-[11px] text-[#13221d] bg-[#f3f9f6] border border-[#cde3d8] rounded-lg px-2.5 py-1.5">
                      <strong className="text-[#0f4c3a]">
                        Mức {selectedIndicator.level}:
                      </strong>{" "}
                      {selectedIndicator.behaviorDescription}
                    </p>
                  )}

                  {isGuideOpen && (
                    <div className="grid sm:grid-cols-5 gap-1.5 text-[10px] text-[#54665f] pt-1">
                      {crit.behaviorIndicators.map((b) => (
                        <div
                          key={b.level}
                          className="p-2 rounded-lg bg-white border border-[#e3e8e2]"
                        >
                          <strong className="text-[#13221d] block mb-0.5">
                            {b.levelLabel}
                          </strong>
                          {b.behaviorDescription}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Group 6: Bonus (+5% straight add) */}
            {bonusGroup && (
              <div
                className={cn(
                  "rounded-xl border p-3.5 space-y-2.5 transition",
                  bonusAwarded
                    ? "bg-amber-50/70 border-amber-300"
                    : "bg-[#f7f8f5]/60 border-[#e3e8e2]"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[#13221d] flex items-center gap-1">
                        <Award className="w-4 h-4 text-amber-600" />
                        6. {bonusGroup.name}
                      </span>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        +{bonusGroup.weightPercent}% (+{configuredBonusPoints.toFixed(2)} sao ốp thẳng)
                      </span>
                    </div>
                    <p className="text-[11px] text-[#54665f] mt-0.5">
                      Không có khen thưởng sẽ không tính vào điểm; có khen thưởng sẽ cộng thẳng +5% (+0.25 sao) vào tổng điểm (tối đa 5.00 sao).
                    </p>
                  </div>

                  <div className="inline-flex rounded-xl border border-[#d6ddd5] bg-white p-1">
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setBonusAwarded(false)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:cursor-default",
                        !bonusAwarded
                          ? "bg-slate-800 text-white"
                          : "text-[#54665f] hover:text-[#13221d]"
                      )}
                    >
                      Không (+0%)
                    </button>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setBonusAwarded(true)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:cursor-default",
                        bonusAwarded
                          ? "bg-amber-500 text-white"
                          : "text-[#54665f] hover:text-[#13221d]"
                      )}
                    >
                      Có khen thưởng (+5%)
                    </button>
                  </div>
                </div>

                {bonusAwarded && (
                  <div>
                    <label className="block text-[11px] font-bold text-amber-950 mb-1">
                      Ghi chú lý do khen thưởng{" "}
                      <span className="text-red-700">(Bắt buộc)</span>
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={bonusNote}
                      onChange={(e) => setBonusNote(e.target.value)}
                      placeholder="VD: Khách VIP viết thư khen ngợi ngày 15/12, đạt thành tích nổi bật giải..."
                      className="w-full px-3 py-2 text-base sm:text-xs rounded-xl border border-amber-300 bg-white disabled:bg-stone-50 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Optional General Monthly Comment */}
            <div className="pt-1">
              <label className="block text-xs font-semibold text-[#13221d] mb-1">
                Ghi chú đánh giá tháng{" "}
                <span className="text-[#54665f] font-normal">(Tùy chọn)</span>
              </label>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={generalComment}
                onChange={(e) => setGeneralComment(e.target.value)}
                placeholder="Ghi chú ngắn cho nhân sự trong tháng (không bắt buộc)..."
                className="w-full px-3 py-2 text-base sm:text-xs rounded-xl border border-[#d6ddd5] bg-white disabled:bg-stone-50"
              />
            </div>
          </div>

          {/* Sticky Submit Bar */}
          {canEdit && (
            <div className="sticky bottom-16 lg:bottom-4 z-20 bg-white/95 backdrop-blur border border-[#d6ddd5] rounded-2xl p-3.5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-xs text-[#54665f]">
                Điểm tháng:{" "}
                <strong className="font-mono text-[#0f4c3a]">
                  {liveScoring.totalScore !== null
                    ? `${liveScoring.totalScore.toFixed(2)} / 5.00`
                    : "Chưa đủ 5 nhóm"}
                </strong>
                {bonusAwarded && (
                  <span className="ml-1.5 text-amber-800 font-semibold">
                    (đã ốp +5%)
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(false, false)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0f4c3a] text-[#0f4c3a] text-xs font-bold hover:bg-[#f3f9f6] cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  Lưu nháp
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(true, false)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  Nộp điểm
                </button>
                {nextAssignmentId && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave(true, true)}
                    title={nextAssignmentLabel ? `Tiếp theo: ${nextAssignmentLabel}` : undefined}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                  >
                    Nộp &amp; CD tiếp theo
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Governance Panels (Calibration / CD Acknowledge / Appeal) */}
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

        {/* Right Sticky Column (Desktop): Monthly Ops Stats */}
        <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-4">
          <EvaluateOpsReferenceCard
            ops={detail.opsSnapshot}
            layout="sidebar"
            title="Đối chiếu Phạt · Nghỉ · Đổi ca · Đổi CD trong tháng"
          />
        </div>
      </div>
    </div>
  );
}
