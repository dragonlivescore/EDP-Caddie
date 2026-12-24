"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Save,
  Send,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  BEHAVIOR_LEVEL_META,
  formatCriterionDisplayCode,
} from "@/lib/assessments/scoring";
import { formatDateVi } from "@/lib/utils";
import type {
  TrainingCriterionScoreItem,
  TrainingFollowUpStatus,
  TrainingMilestoneCode,
  TrainingSessionReportView,
  TrainingSessionView,
} from "@/types/domain";

const QUICK_ACHIEVED_CHIPS = [
  "Tác phong chuẩn mực, lắng nghe tốt",
  "Ước lượng khoảng cách & chọn gậy tự tin",
  "Lái xe điện êm ái, nhớ cài phanh tay",
  "Hô Fore! kịp thời, bảo vệ an toàn khách",
  "Chăm sóc mặt sân (cào bunker, sửa divot) kỹ",
  "Giao tiếp lịch sự, tạo không khí thoải mái",
];

const QUICK_IMPROVEMENT_CHIPS = [
  "Đọc line green còn chậm, cần kèm thêm hố dốc",
  "Lái xe điện đoạn cua/dốc chưa mượt",
  "Cần ôn lại luật drop bóng & bẫy nước",
  "Phản xạ giao tiếp ngoại ngữ còn ngập ngừng",
  "Cần chủ động quan sát nhu cầu golfer hơn",
  "Kiểm soát tốc độ di chuyển (pace of play)",
];

function appendChipText(current: string, chip: string): string {
  const trimmed = current.trim();
  if (!trimmed) return chip;
  if (trimmed.toLowerCase().includes(chip.toLowerCase())) return current;
  return `${trimmed}; ${chip}`;
}

export function TrainingReportDrawerModal({
  session,
  initialReportId,
  allReports,
  canEdit,
  onClose,
  onReportSaved,
}: {
  session: TrainingSessionView | null;
  initialReportId: string | null;
  allReports: TrainingSessionReportView[];
  canEdit: boolean;
  onClose: () => void;
  onReportSaved: (payload: {
    report: TrainingSessionReportView;
    session: TrainingSessionView;
    unlockedMilestones: TrainingMilestoneCode[];
  }) => void;
}) {
  const [activeReportId, setActiveReportId] = useState<string | null>(
    initialReportId
  );
  const [criterionScores, setCriterionScores] = useState<
    TrainingCriterionScoreItem[]
  >([]);
  const [followUpStatus, setFollowUpStatus] =
    useState<TrainingFollowUpStatus>("passed");
  const [followUpTouched, setFollowUpTouched] = useState(false);
  const [achievedNotes, setAchievedNotes] = useState("");
  const [improvementNotes, setImprovementNotes] = useState("");
  const [showOptionalTests, setShowOptionalTests] = useState(false);
  const [preTestScore, setPreTestScore] = useState("");
  const [postTestScore, setPostTestScore] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    const targetId =
      initialReportId && session.reports.some((r) => r.id === initialReportId)
        ? initialReportId
        : session.reports[0]?.id ?? null;
    setActiveReportId(targetId);
    setSuccessMsg(null);
    setError(null);
  }, [session?.id, initialReportId]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeReport = useMemo(() => {
    if (!session || !activeReportId) return null;
    return session.reports.find((r) => r.id === activeReportId) ?? null;
  }, [session, activeReportId]);

  useEffect(() => {
    if (!activeReport) return;
    setCriterionScores(
      activeReport.criterionScores.map((c) => ({ ...c }))
    );
    setFollowUpStatus(activeReport.followUpStatus);
    setFollowUpTouched(activeReport.reportStatus === "submitted");
    setAchievedNotes(activeReport.achievedNotes ?? "");
    setImprovementNotes(activeReport.improvementNotes ?? "");
    const hasTests =
      activeReport.preTestScore !== null || activeReport.postTestScore !== null;
    setShowOptionalTests(hasTests);
    setPreTestScore(
      activeReport.preTestScore !== null ? String(activeReport.preTestScore) : ""
    );
    setPostTestScore(
      activeReport.postTestScore !== null
        ? String(activeReport.postTestScore)
        : ""
    );
    setError(null);
  }, [activeReport?.id, activeReport?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const scoredItems = useMemo(
    () => criterionScores.filter((c) => c.score !== null),
    [criterionScores]
  );
  const liveOverallScore = useMemo(() => {
    if (scoredItems.length === 0) return null;
    const sum = scoredItems.reduce((acc, c) => acc + (c.score ?? 0), 0);
    return Math.round((sum / scoredItems.length) * 100) / 100;
  }, [scoredItems]);
  const hasLowScore = useMemo(
    () => scoredItems.some((c) => (c.score ?? 5) <= 2),
    [scoredItems]
  );

  // Auto-derive suggested follow-up when trainer picks scores (unless manually overridden)
  useEffect(() => {
    if (followUpTouched || liveOverallScore === null) return;
    if (liveOverallScore < 2.0) setFollowUpStatus("failed");
    else if (liveOverallScore < 3.0 || hasLowScore)
      setFollowUpStatus("needs_follow_up");
    else setFollowUpStatus("passed");
  }, [liveOverallScore, hasLowScore, followUpTouched]);

  if (!session || !activeReport) return null;

  const previousHandover = (() => {
    const activeTime = activeReport.submittedAt ?? activeReport.createdAt;
    return (
      allReports.find((r) => {
        if (r.employeeId !== activeReport.employeeId) return false;
        if (r.id === activeReport.id) return false;
        if (r.reportStatus !== "submitted") return false;
        if (r.sessionDate < session.sessionDate) return true;
        if (r.sessionDate === session.sessionDate) {
          return (r.submittedAt ?? r.createdAt) < activeTime;
        }
        return false;
      }) ?? null
    );
  })();

  const requiresImprovementNote =
    hasLowScore || followUpStatus !== "passed";

  const nextPendingReport = session.reports.find(
    (r) => r.id !== activeReport.id && r.reportStatus === "pending"
  );

  function setScoreForCriterion(
    groupCode: string,
    code: string,
    score: 1 | 2 | 3 | 4 | 5
  ) {
    if (!canEdit) return;
    setCriterionScores((prev) =>
      prev.map((c) =>
        c.groupCode === groupCode && c.code === code ? { ...c, score } : c
      )
    );
  }

  async function saveReport(submit: boolean, advanceNext: boolean) {
    if (!activeReport) return;
    setError(null);
    setSuccessMsg(null);

    if (submit) {
      const missing = criterionScores.find((c) => c.score === null);
      if (missing) {
        setError(
          `Vui lòng chấm điểm bậc 1–5 cho tiêu chí [${formatCriterionDisplayCode(missing.code)}] ${missing.label}.`
        );
        return;
      }
      if (requiresImprovementNote && improvementNotes.trim().length < 5) {
        setError(
          "Học viên có tiêu chí mức 1–2 hoặc cần kèm tiếp — vui lòng ghi rõ Điểm chưa đạt & Lưu ý cho buổi sau (tối thiểu 5 ký tự)."
        );
        return;
      }
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/training/reports/${activeReport.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          criterionScores,
          followUpStatus,
          achievedNotes,
          improvementNotes,
          preTestScore: preTestScore === "" ? null : Number(preTestScore),
          postTestScore: postTestScore === "" ? null : Number(postTestScore),
          submit,
        }),
      });
      const json = (await res.json()) as {
        data?: {
          report: TrainingSessionReportView;
          session: TrainingSessionView;
          unlockedMilestones: TrainingMilestoneCode[];
        };
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "Không thể lưu phiếu báo cáo đào tạo.");
        return;
      }

      onReportSaved(json.data);

      const unlockedText =
        json.data.unlockedMilestones.length > 0
          ? ` · Tự mở khóa chặng: ${json.data.unlockedMilestones.join(", ")}`
          : "";

      if (advanceNext && nextPendingReport) {
        setActiveReportId(nextPendingReport.id);
        setSuccessMsg(
          `Đã nộp phiếu cho ${activeReport.employeeName}${unlockedText}. Đang chuyển sang CD tiếp theo.`
        );
      } else {
        setSuccessMsg(
          submit
            ? `Đã nộp phiếu báo cáo cho ${activeReport.employeeName}${unlockedText}.`
            : "Đã lưu nháp phiếu báo cáo."
        );
      }
    } catch {
      setError("Lỗi kết nối máy chủ khi lưu phiếu báo cáo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Phiếu báo cáo đào tạo học viên"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 bg-white w-full sm:max-w-4xl max-h-[95vh] sm:max-h-[92vh] rounded-t-3xl sm:rounded-2xl border border-[#e3e8e2] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#e3e8e2] bg-[#f7f8f5] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4c3a] flex items-center gap-1.5">
              <ClipboardCheck className="w-3.5 h-3.5" />
              Phiếu Báo cáo Đào tạo (Bậc 1–5 theo Khung Năng lực)
            </p>
            <h2 className="text-base sm:text-lg font-bold text-[#13221d] truncate mt-0.5">
              {session.title}
            </h2>
            <p className="text-xs text-[#54665f]">
              {formatDateVi(session.sessionDate)}
              {session.endDate && session.endDate !== session.sessionDate
                ? ` → ${formatDateVi(session.endDate)}`
                : ""}{" "}
              · Trainer: <strong>{session.trainerName}</strong> · Tiến độ:{" "}
              <strong>
                {session.submittedReportsCount}/{session.totalParticipants}
              </strong>{" "}
              phiếu
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng phiếu báo cáo"
            className="p-2 rounded-xl hover:bg-stone-200/70 text-[#54665f] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Participant Switcher Strip */}
        {session.reports.length > 1 && (
          <div className="px-5 py-2.5 border-b border-[#eef1ed] bg-white flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] font-semibold text-[#54665f] shrink-0">
              Học viên ({session.reports.length}):
            </span>
            {session.reports.map((rep) => {
              const selected = rep.id === activeReport.id;
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => {
                    setSuccessMsg(null);
                    setError(null);
                    setActiveReportId(rep.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap cursor-pointer transition ${
                    selected
                      ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                      : "bg-[#f7f8f5] text-[#13221d] border-[#e3e8e2] hover:bg-[#eef4f0]"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      rep.reportStatus === "submitted"
                        ? rep.followUpStatus === "passed"
                          ? "bg-emerald-400"
                          : "bg-amber-400"
                        : "bg-stone-400"
                    }`}
                  />
                  <span>
                    {rep.employeeCdCode ? `CD ${rep.employeeCdCode} · ` : ""}
                    {rep.employeeName.split(" ").slice(-2).join(" ")}
                  </span>
                  {rep.overallScore !== null && (
                    <span className="font-mono text-[10px] opacity-85">
                      ({rep.overallScore.toFixed(1)})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Active Caddie Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#f7f8f5] rounded-2xl border border-[#e3e8e2] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <CdCodeBadge code={activeReport.employeeCdCode} size="md" />
              <div>
                <p className="text-sm font-bold text-[#13221d]">
                  {activeReport.employeeName}
                </p>
                <p className="text-[11px] text-[#54665f]">
                  {activeReport.teamName || "Chưa gán tổ"}
                  {activeReport.caddieGrade
                    ? ` · Hạng ${activeReport.caddieGrade}`
                    : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-[#54665f]">
                  Điểm TB buổi
                </p>
                <p className="text-lg font-mono font-bold text-[#0f4c3a]">
                  {liveOverallScore !== null
                    ? `${liveOverallScore.toFixed(2)} / 5`
                    : "— / 5"}
                </p>
              </div>
              {activeReport.reportStatus === "submitted" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[11px]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã nộp
                </span>
              )}
            </div>
          </div>

          {/* Handover Reminder from Previous Session */}
          {previousHandover && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-1.5">
              <p className="text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Bàn giao từ buổi trước ({formatDateVi(previousHandover.sessionDate)} ·{" "}
                {previousHandover.trainerName} · TB{" "}
                {previousHandover.overallScore?.toFixed(2) ?? "—"}/5):
              </p>
              <p className="text-[#13221d]">
                <strong>Chưa đạt / cần kiểm tra lại:</strong>{" "}
                {previousHandover.improvementNotes || "Không có ghi chú tồn đọng."}
              </p>
              {previousHandover.achievedNotes && (
                <p className="text-[#54665f]">
                  <strong>Đã đạt ở buổi trước:</strong>{" "}
                  {previousHandover.achievedNotes}
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-medium">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">
              {successMsg}
            </div>
          )}

          {/* Section 1: Per-criterion 1-5 scoring */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a]">
                1. Chấm điểm năng lực từng tiêu chí đã dạy (Bậc 1–5)
              </h3>
              <span className="text-[11px] text-[#54665f]">
                Đã chấm {scoredItems.length}/{criterionScores.length} tiêu chí
              </span>
            </div>

            <div className="space-y-2.5">
              {criterionScores.map((crit) => {
                const isLow = crit.score !== null && crit.score <= 2;
                return (
                  <div
                    key={`${crit.groupCode}:${crit.code}`}
                    className={`rounded-2xl border p-3.5 space-y-2.5 ${
                      isLow
                        ? "border-amber-300 bg-amber-50/30"
                        : "border-[#e3e8e2] bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-[#13221d] text-xs sm:text-sm">
                        <span className="font-mono text-[#0f4c3a] mr-1.5">
                          {formatCriterionDisplayCode(crit.code)}
                        </span>
                        {crit.label}
                      </p>
                      {crit.score && (
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            BEHAVIOR_LEVEL_META[crit.score].badgeClass
                          }`}
                        >
                          {BEHAVIOR_LEVEL_META[crit.score].label}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {([1, 2, 3, 4, 5] as const).map((lvl) => {
                        const selected = crit.score === lvl;
                        const meta = BEHAVIOR_LEVEL_META[lvl];
                        return (
                          <button
                            key={lvl}
                            type="button"
                            disabled={!canEdit}
                            onClick={() =>
                              setScoreForCriterion(crit.groupCode, crit.code, lvl)
                            }
                            className={`py-2 px-1 rounded-xl border text-center transition cursor-pointer disabled:cursor-default ${
                              selected
                                ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a] shadow-xs font-bold"
                                : "bg-[#f7f8f5] text-[#13221d] border-[#e3e8e2] hover:border-[#0f4c3a]/40"
                            }`}
                          >
                            <div className="font-mono text-sm font-bold leading-none">
                              {lvl}
                            </div>
                            <div className="text-[10px] mt-1 truncate">
                              {meta.shortLabel}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section 2: Follow-up conclusion */}
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a]">
              2. Kết luận sau buổi đào tạo
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    value: "passed",
                    label: "Đạt yêu cầu",
                    hint: "Nắm vững nội dung buổi, chuyển nội dung mới",
                    activeClass:
                      "bg-emerald-700 text-white border-emerald-700",
                  },
                  {
                    value: "needs_follow_up",
                    label: "Cần kèm tiếp",
                    hint: "Đưa vào danh sách bàn giao cho Trainer buổi sau",
                    activeClass: "bg-amber-600 text-white border-amber-600",
                  },
                  {
                    value: "failed",
                    label: "Chưa đạt — học lại",
                    hint: "Cần bố trí đào tạo lại chuyên đề này",
                    activeClass: "bg-red-700 text-white border-red-700",
                  },
                ] as const
              ).map((opt) => {
                const active = followUpStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => {
                      setFollowUpTouched(true);
                      setFollowUpStatus(opt.value);
                    }}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer disabled:cursor-default ${
                      active
                        ? opt.activeClass
                        : "bg-white text-[#13221d] border-[#d6ddd5] hover:bg-[#f7f8f5]"
                    }`}
                  >
                    <p className="font-bold text-xs">{opt.label}</p>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        active ? "text-white/90" : "text-[#54665f]"
                      }`}
                    >
                      {opt.hint}
                    </p>
                  </button>
                );
              })}
            </div>
            {session.linkedMilestone && followUpStatus === "passed" && (
              <p className="text-[11px] text-teal-800 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 shrink-0" />
                Khi nộp với kết luận <strong>Đạt yêu cầu</strong>, hệ thống tự
                động mở khóa chặng CD mới <strong>{session.linkedMilestone}</strong>{" "}
                &amp; cập nhật checklist Onboarding tương ứng.
              </p>
            )}
          </section>

          {/* Section 3: Structured Achieved & Improvement Notes */}
          <section className="grid sm:grid-cols-2 gap-3.5">
            <div className="space-y-2">
              <label className="block font-bold text-emerald-900">
                3a. Điểm đã làm được
              </label>
              <textarea
                rows={4}
                disabled={!canEdit}
                value={achievedNotes}
                onChange={(e) => setAchievedNotes(e.target.value)}
                placeholder="Ghi rõ kỹ năng, thao tác, thái độ CD đã thực hiện tốt trong buổi..."
                className="w-full px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/20 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/25 disabled:bg-stone-50"
              />
              {canEdit && (
                <div className="flex flex-wrap gap-1">
                  {QUICK_ACHIEVED_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setAchievedNotes((prev) => appendChipText(prev, chip))
                      }
                      className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10px] hover:bg-emerald-100 cursor-pointer"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="block font-bold text-amber-900">
                3b. Điểm chưa đạt &amp; Lưu ý cho buổi sau (Bàn giao Trainer){" "}
                {requiresImprovementNote && (
                  <span className="text-red-600">(*)</span>
                )}
              </label>
              <textarea
                rows={4}
                disabled={!canEdit}
                value={improvementNotes}
                onChange={(e) => setImprovementNotes(e.target.value)}
                placeholder="Ghi rõ lỗi còn mắc, tình huống hay lúng túng để Trainer hôm sau kiểm tra và kèm nối tiếp..."
                className={`w-full px-3 py-2.5 rounded-xl border text-xs focus:outline-none focus:ring-2 disabled:bg-stone-50 ${
                  requiresImprovementNote
                    ? "border-amber-400 bg-amber-50/30 focus:ring-amber-500/25"
                    : "border-[#d6ddd5] bg-white focus:ring-[#0f4c3a]/20"
                }`}
              />
              {canEdit && (
                <div className="flex flex-wrap gap-1">
                  {QUICK_IMPROVEMENT_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setImprovementNotes((prev) =>
                          appendChipText(prev, chip)
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 text-[10px] hover:bg-amber-100 cursor-pointer"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Section 4: Optional Pre/Post Test (0-100) */}
          <section className="rounded-2xl border border-[#e3e8e2] bg-[#f7f8f5] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOptionalTests((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-[#13221d] cursor-pointer"
            >
              <span>
                4. Điểm kiểm tra lý thuyết Pre / Post Test (Thang 0–100 · Tùy
                chọn)
              </span>
              {showOptionalTests ? (
                <ChevronUp className="w-4 h-4 text-[#54665f]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#54665f]" />
              )}
            </button>
            {showOptionalTests && (
              <div className="px-4 pb-3.5 pt-1 grid grid-cols-2 gap-3 border-t border-[#e3e8e2]">
                <div>
                  <label className="block font-semibold text-[#54665f] mb-1">
                    Điểm Pre-Test (0–100)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    disabled={!canEdit}
                    value={preTestScore}
                    onChange={(e) => setPreTestScore(e.target.value)}
                    placeholder="Bỏ trống nếu không thi"
                    className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white font-mono disabled:bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#54665f] mb-1">
                    Điểm Post-Test (0–100)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    disabled={!canEdit}
                    value={postTestScore}
                    onChange={(e) => setPostTestScore(e.target.value)}
                    placeholder="Bỏ trống nếu không thi"
                    className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white font-mono disabled:bg-stone-50"
                  />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-[#e3e8e2] bg-[#f7f8f5] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer"
          >
            Đóng
          </button>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => saveReport(false, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0f4c3a]/35 bg-white text-[#0f4c3a] text-xs font-bold hover:bg-[#f3f9f6] cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Lưu nháp
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => saveReport(true, false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {busy ? "Đang lưu..." : "Nộp phiếu báo cáo"}
              </button>
              {nextPendingReport && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => saveReport(true, true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                >
                  Nộp &amp; chấm CD tiếp theo →
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
