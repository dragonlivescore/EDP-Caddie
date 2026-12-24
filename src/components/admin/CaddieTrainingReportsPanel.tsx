"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import {
  BEHAVIOR_LEVEL_META,
  formatCompetencyGroupLabel,
  formatCriterionDisplayCode,
} from "@/lib/assessments/scoring";
import { formatDateVi } from "@/lib/utils";
import type {
  TrainingFollowUpStatus,
  TrainingSessionReportView,
} from "@/types/domain";

const FOLLOW_UP_BADGE: Record<
  TrainingFollowUpStatus,
  { label: string; className: string }
> = {
  passed: {
    label: "Đạt yêu cầu",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  needs_follow_up: {
    label: "Cần kèm tiếp",
    className: "bg-amber-50 text-amber-900 border-amber-300",
  },
  failed: {
    label: "Chưa đạt — học lại",
    className: "bg-red-50 text-red-800 border-red-200",
  },
};

function formatSessionDateRange(start: string, end: string | null): string {
  if (!end || end === start) return formatDateVi(start);
  return `${formatDateVi(start)} → ${formatDateVi(end)}`;
}

export function CaddieTrainingReportsPanel({
  reports,
  perspective = "admin",
  canOpenSession = false,
  employeeId,
}: {
  reports: TrainingSessionReportView[];
  perspective?: "admin" | "self";
  canOpenSession?: boolean;
  employeeId?: string;
}) {
  const submittedReports = reports.filter((r) => r.reportStatus === "submitted");
  const pendingReports = reports.filter((r) => r.reportStatus === "pending");
  const latestSubmitted = submittedReports[0] ?? null;

  // Build progression map for criteria taught >= 2 times (chronological order)
  const criterionTrendMap = new Map<
    string,
    { code: string; label: string; scores: Array<{ date: string; score: number }> }
  >();
  for (const rep of [...submittedReports].reverse()) {
    for (const cs of rep.criterionScores) {
      if (cs.score === null) continue;
      const existing = criterionTrendMap.get(cs.code) ?? {
        code: cs.code,
        label: cs.label,
        scores: [],
      };
      existing.scores.push({ date: rep.sessionDate, score: cs.score });
      criterionTrendMap.set(cs.code, existing);
    }
  }
  const repeatedCriteria = Array.from(criterionTrendMap.values()).filter(
    (item) => item.scores.length >= 2
  );

  const avgAll =
    submittedReports.length > 0
      ? submittedReports.reduce((acc, r) => acc + (r.overallScore ?? 0), 0) /
        submittedReports.filter((r) => r.overallScore !== null).length
      : null;

  return (
    <div className="space-y-4">
      {/* Header + Quick Action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-[#0f4c3a]" />
          <h2 className="text-sm sm:text-base font-bold text-[#13221d]">
            {perspective === "self"
              ? "Phiếu báo cáo đào tạo của tôi"
              : "Lịch sử Đào tạo & Phiếu bàn giao Trainer"}
          </h2>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[#f3f9f6] text-[#0f4c3a] border border-[#d6e8df]">
            {submittedReports.length} phiếu đã nộp
            {pendingReports.length > 0 ? ` · ${pendingReports.length} chờ chấm` : ""}
          </span>
        </div>
        {canOpenSession && (
          <Link
            href={
              employeeId
                ? `/admin/idp?tab=sessions&focusEmployee=${employeeId}`
                : "/admin/idp?tab=sessions"
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44]"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Mở buổi đào tạo / Lập báo cáo
          </Link>
        )}
      </div>

      {/* Pinned Handover Card from Latest Submitted Report */}
      {latestSubmitted ? (
        <div
          className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
            latestSubmitted.followUpStatus === "passed"
              ? "bg-emerald-50/40 border-emerald-200"
              : latestSubmitted.followUpStatus === "failed"
                ? "bg-red-50/50 border-red-200"
                : "bg-amber-50/60 border-amber-300"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4c3a] flex items-center gap-1.5">
                {latestSubmitted.followUpStatus === "passed" ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                )}
                {perspective === "self"
                  ? "Phản hồi buổi đào tạo gần nhất"
                  : "Ghi chú bàn giao gần nhất (cho Trainer hôm sau & Quản lý)"}
              </p>
              <p className="text-sm font-bold text-[#13221d] mt-1">
                {latestSubmitted.sessionTitle}
              </p>
              <p className="text-xs text-[#54665f] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Calendar className="w-3 h-3" />
                  {formatSessionDateRange(
                    latestSubmitted.sessionDate,
                    latestSubmitted.sessionEndDate
                  )}
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3 h-3" />
                  {latestSubmitted.trainerName}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {latestSubmitted.overallScore !== null && (
                <span className="px-2.5 py-1 rounded-xl bg-white border border-[#d6ddd5] font-mono text-sm font-bold text-[#0f4c3a]">
                  {latestSubmitted.overallScore.toFixed(2)} / 5
                </span>
              )}
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  FOLLOW_UP_BADGE[latestSubmitted.followUpStatus].className
                }`}
              >
                {FOLLOW_UP_BADGE[latestSubmitted.followUpStatus].label}
              </span>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
            <div className="bg-white/90 rounded-xl border border-emerald-200/80 p-3 space-y-1">
              <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                Điểm đã làm được
              </p>
              <p className="text-[#13221d] leading-relaxed">
                {latestSubmitted.achievedNotes || (
                  <span className="italic text-[#54665f]">Chưa ghi nhận thêm.</span>
                )}
              </p>
            </div>
            <div className="bg-white/90 rounded-xl border border-amber-200/90 p-3 space-y-1">
              <p className="text-[11px] font-bold text-amber-900 uppercase tracking-wider">
                Điểm chưa đạt &amp; Lưu ý buổi sau
              </p>
              <p className="text-[#13221d] leading-relaxed">
                {latestSubmitted.improvementNotes || (
                  <span className="italic text-[#54665f]">
                    Không có tồn đọng cần kèm thêm.
                  </span>
                )}
              </p>
            </div>
          </div>

          {latestSubmitted.criterionScores.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {latestSubmitted.criterionScores.map((cs) => {
                const meta = cs.score ? BEHAVIOR_LEVEL_META[cs.score] : null;
                return (
                  <span
                    key={`${cs.groupCode}:${cs.code}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-medium ${
                      meta ? meta.badgeClass : "bg-stone-100 text-stone-600 border-stone-200"
                    }`}
                  >
                    <strong className="font-mono">
                      {formatCriterionDisplayCode(cs.code)}
                    </strong>
                    <span className="max-w-[200px] truncate">{cs.label}</span>
                    <strong className="font-mono ml-0.5">
                      {cs.score !== null ? `${cs.score}/5` : "—"}
                    </strong>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-6 text-center text-xs text-[#54665f]">
          {perspective === "self"
            ? "Bạn chưa có phiếu báo cáo đào tạo nào được nộp."
            : "CD này chưa có phiếu báo cáo đào tạo nào. Mở một buổi đào tạo để chấm điểm 1–5 và ghi nhận bàn giao."}
        </div>
      )}

      {/* Progression Summary for Repeated Criteria */}
      {repeatedCriteria.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#13221d] flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#0f4c3a]" />
              Tiến bộ theo từng tiêu chí qua các buổi đào tạo
            </p>
            {avgAll !== null && Number.isFinite(avgAll) && (
              <span className="text-[11px] text-[#54665f]">
                TB toàn bộ các buổi:{" "}
                <strong className="font-mono text-[#0f4c3a]">
                  {avgAll.toFixed(2)}/5
                </strong>
              </span>
            )}
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {repeatedCriteria.map((item) => {
              const first = item.scores[0]?.score ?? 0;
              const last = item.scores[item.scores.length - 1]?.score ?? 0;
              const diff = last - first;
              return (
                <div
                  key={item.code}
                  className="rounded-xl border border-[#eef1ed] bg-[#f7f8f5] px-3 py-2 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#13221d] truncate">
                      <span className="font-mono text-[#0f4c3a] mr-1">
                        {formatCriterionDisplayCode(item.code)}
                      </span>
                      {item.label}
                    </p>
                    <p className="text-[11px] font-mono text-[#54665f] mt-0.5">
                      {item.scores.map((s) => `${s.score}/5`).join(" → ")}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-mono font-bold px-2 py-0.5 rounded-full ${
                      diff > 0
                        ? "bg-emerald-100 text-emerald-800"
                        : diff < 0
                          ? "bg-red-100 text-red-700"
                          : "bg-stone-200 text-stone-700"
                    }`}
                  >
                    {diff > 0 ? `+${diff}` : diff === 0 ? "Ổn định" : `${diff}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full Chronological Timeline of All Session Reports */}
      {reports.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#54665f] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#0f4c3a]" />
            Toàn bộ lịch sử phiếu đào tạo ({reports.length})
          </h3>
          <div className="space-y-3 border-l-2 border-[#e3e8e2] pl-4 ml-1.5">
            {reports.map((rep) => {
              const badge = FOLLOW_UP_BADGE[rep.followUpStatus];
              return (
                <div
                  key={rep.id}
                  className="relative bg-[#fbfcfb] rounded-xl border border-[#e8ece7] p-3.5 space-y-2.5 text-xs"
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full absolute -left-[22px] top-4 ring-4 ring-white ${
                      rep.reportStatus === "pending"
                        ? "bg-stone-400"
                        : rep.followUpStatus === "passed"
                          ? "bg-emerald-600"
                          : rep.followUpStatus === "failed"
                            ? "bg-red-600"
                            : "bg-amber-500"
                    }`}
                  />

                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-[#54665f]">
                          {formatSessionDateRange(
                            rep.sessionDate,
                            rep.sessionEndDate
                          )}
                        </span>
                        {rep.courseCode ? (
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0f4c3a]/10 text-[#0f4c3a]">
                            {rep.courseCode}
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                            Kèm thực địa
                          </span>
                        )}
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                          {formatCompetencyGroupLabel(rep.competencyGroupCode)}
                        </span>
                      </div>
                      <p className="font-bold text-[#13221d] text-sm mt-1">
                        {rep.sessionTitle}
                      </p>
                      <p className="text-[11px] text-[#54665f] mt-0.5">
                        Trainer: <strong>{rep.trainerName}</strong>
                        {rep.linkedMilestone && (
                          <span className="ml-2 inline-flex items-center gap-0.5 text-teal-800 font-semibold">
                            <Award className="w-3 h-3" />
                            {rep.linkedMilestone}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {rep.reportStatus === "pending" ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700 border border-stone-200">
                          Chờ Trainer báo cáo
                        </span>
                      ) : (
                        <>
                          {rep.overallScore !== null && (
                            <span className="font-mono font-bold text-xs px-2 py-0.5 rounded-lg bg-white border border-[#d6ddd5] text-[#0f4c3a]">
                              {rep.overallScore.toFixed(2)}/5
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {rep.reportStatus === "submitted" && (
                    <>
                      {/* Per-criterion scores */}
                      <div className="grid sm:grid-cols-2 gap-1.5">
                        {rep.criterionScores.map((cs) => {
                          const meta = cs.score
                            ? BEHAVIOR_LEVEL_META[cs.score]
                            : null;
                          return (
                            <div
                              key={`${rep.id}-${cs.groupCode}:${cs.code}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-[#eef1ed]"
                            >
                              <span className="truncate text-[#31443d]">
                                <strong className="font-mono text-[#0f4c3a] mr-1">
                                  {formatCriterionDisplayCode(cs.code)}
                                </strong>
                                {cs.label}
                              </span>
                              <span
                                className={`shrink-0 px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${
                                  meta
                                    ? meta.badgeClass
                                    : "bg-stone-100 text-stone-600 border-stone-200"
                                }`}
                              >
                                {meta ? meta.label : "—"}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Achieved & Improvement notes */}
                      {(rep.achievedNotes || rep.improvementNotes) && (
                        <div className="grid sm:grid-cols-2 gap-2 pt-1">
                          {rep.achievedNotes && (
                            <div className="rounded-lg bg-emerald-50/50 border border-emerald-200/70 px-2.5 py-2">
                              <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                                Đã làm được
                              </span>
                              <p className="text-[#13221d] mt-0.5">
                                {rep.achievedNotes}
                              </p>
                            </div>
                          )}
                          {rep.improvementNotes && (
                            <div className="rounded-lg bg-amber-50/60 border border-amber-200/80 px-2.5 py-2">
                              <span className="text-[10px] font-bold uppercase text-amber-900 block">
                                Chưa đạt / Lưu ý buổi sau
                              </span>
                              <p className="text-[#13221d] mt-0.5">
                                {rep.improvementNotes}
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Optional Pre/Post Test */}
                      {(rep.preTestScore !== null ||
                        rep.postTestScore !== null) && (
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#54665f] pt-1 border-t border-[#eef1ed]">
                          <span>
                            Kiểm tra lý thuyết (tùy chọn): Pre{" "}
                            <strong className="font-mono text-[#13221d]">
                              {rep.preTestScore ?? "—"}
                            </strong>{" "}
                            → Post{" "}
                            <strong className="font-mono text-[#13221d]">
                              {rep.postTestScore ?? "—"}
                            </strong>
                            {rep.deltaScore !== null && (
                              <span className="ml-1 font-mono font-bold text-emerald-700">
                                ({rep.deltaScore >= 0 ? "+" : ""}
                                {rep.deltaScore})
                              </span>
                            )}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
