"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Plus,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import type { SessionPrefillOptions } from "@/components/admin/CreateTrainingSessionModal";
import {
  formatCompetencyGroupLabel,
  formatCriterionDisplayCode,
} from "@/lib/assessments/scoring";
import { formatDateVi, getCdNameSearchRank, sortCdCodeAsc } from "@/lib/utils";
import type {
  CaddieTrainingHandoverSummary,
  Team,
  TrainingCourseDeliveryMethod,
  TrainingSessionView,
} from "@/types/domain";

const DELIVERY_LABEL: Record<TrainingCourseDeliveryMethod, string> = {
  classroom: "Lý thuyết tại phòng",
  on_field: "Thực hành trên sân",
  blended: "Kết hợp lý thuyết & sân",
};

export function TrainingSessionsTab({
  sessions,
  handoverQueue,
  teams,
  caddies,
  canManageSessions,
  onOpenCreateSession,
  onOpenReportModal,
  onParticipantsAdded,
}: {
  sessions: TrainingSessionView[];
  handoverQueue: CaddieTrainingHandoverSummary[];
  teams: Team[];
  caddies: Array<{
    id: string;
    cdCode: string | null;
    fullName: string;
    teamId: string | null;
    teamCode: string | null;
  }>;
  canManageSessions: boolean;
  onOpenCreateSession: (prefill?: SessionPrefillOptions) => void;
  onOpenReportModal: (session: TrainingSessionView, reportId: string) => void;
  onParticipantsAdded: (updatedSession: TrainingSessionView) => void;
}) {
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "in_progress" | "completed"
  >("all");
  const [addingSessionId, setAddingSessionId] = useState<string | null>(null);
  const [addCaddieId, setAddCaddieId] = useState("");
  const [busyAdd, setBusyAdd] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const visibleHandover = useMemo(() => {
    const trimmed = search.trim();
    const matched: Array<{ item: (typeof handoverQueue)[number]; rank: number }> = [];
    for (const item of handoverQueue) {
      if (teamFilter !== "all" && item.teamId !== teamFilter) continue;
      const rank = trimmed
        ? getCdNameSearchRank(
            {
              cdCode: item.cdCode,
              fullName: item.fullName,
              extraText: `${item.latestReport.improvementNotes} ${item.latestReport.trainerName}`,
            },
            trimmed
          )
        : 0;
      if (rank === null) continue;
      matched.push({ item, rank });
    }
    if (trimmed) {
      matched.sort(
        (a, b) => a.rank - b.rank || sortCdCodeAsc(a.item.cdCode, b.item.cdCode)
      );
    }
    return matched.map(({ item }) => item);
  }, [handoverQueue, teamFilter, search]);

  const visibleSessions = useMemo(() => {
    const trimmed = search.trim();
    const matched: Array<{ sess: TrainingSessionView; rank: number }> = [];
    for (const sess of sessions) {
      if (statusFilter !== "all" && sess.status !== statusFilter) continue;
      if (
        teamFilter !== "all" &&
        !sess.reports.some((r) => r.teamId === teamFilter)
      ) {
        continue;
      }
      let rank = 0;
      if (trimmed) {
        let best: number | null = null;
        for (const r of sess.reports) {
          const rRank = getCdNameSearchRank(
            { cdCode: r.employeeCdCode, fullName: r.employeeName },
            trimmed
          );
          if (rRank !== null && (best === null || rRank < best)) best = rRank;
        }
        const metaRank = getCdNameSearchRank(
          {
            extraText: `${sess.title} ${sess.courseCode ?? ""} ${sess.trainerName}`,
          },
          trimmed
        );
        if (metaRank !== null && (best === null || metaRank < best)) {
          best = metaRank;
        }
        if (best === null) continue;
        rank = best;
      }
      matched.push({ sess, rank });
    }
    if (trimmed) {
      matched.sort((a, b) => a.rank - b.rank);
    }
    return matched.map(({ sess }) => sess);
  }, [sessions, statusFilter, teamFilter, search]);

  async function handleAddParticipant(sessionId: string) {
    if (!addCaddieId) return;
    setBusyAdd(true);
    setAddError(null);
    try {
      const res = await fetch(`/api/training/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_participants",
          employeeIds: [addCaddieId],
        }),
      });
      const json = (await res.json()) as {
        data?: TrainingSessionView;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setAddError(json.error || "Không thể bổ sung CD.");
      } else {
        onParticipantsAdded(json.data);
        setAddCaddieId("");
        setAddingSessionId(null);
      }
    } finally {
      setBusyAdd(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Section 1: Handover Queue — CD cần kèm tiếp */}
      <section className="bg-amber-50/50 rounded-2xl border border-amber-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Danh sách CD cần kèm tiếp / Bàn giao Trainer (
              {visibleHandover.length})
            </h2>
            <p className="text-[11px] text-amber-900/80">
              Tổng hợp các CD có phiếu báo cáo gần nhất ở mức 1–2 hoặc trạng
              thái Cần kèm tiếp — Trainer hôm sau, Tổ trưởng, CD Master &amp; GOM
              xem trực tiếp để nối tiếp đào tạo.
            </p>
          </div>
          {canManageSessions && (
            <button
              type="button"
              onClick={() => onOpenCreateSession()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Mở buổi đào tạo / Kèm thực địa
            </button>
          )}
        </div>

        {visibleHandover.length === 0 ? (
          <div className="bg-white/80 rounded-xl border border-amber-200/70 p-4 text-xs text-[#54665f] text-center">
            Hiện không có CD nào tồn đọng cần kèm tiếp trong phạm vi lọc.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleHandover.map((item) => {
              const rep = item.latestReport;
              return (
                <div
                  key={item.employeeId}
                  className="bg-white rounded-2xl border border-amber-200 p-3.5 space-y-2.5 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <CdCodeBadge code={item.cdCode} size="sm" />
                      <div className="min-w-0">
                        <Link
                          href={`/admin/employees/${item.employeeId}?tab=training`}
                          className="font-bold text-[#13221d] hover:text-[#0f4c3a] hover:underline inline-flex items-center gap-1 truncate"
                        >
                          {item.fullName}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </Link>
                        <p className="text-[11px] text-[#54665f]">
                          {item.teamName || "—"}
                          {item.caddieGrade ? ` · Hạng ${item.caddieGrade}` : ""}{" "}
                          · {item.totalSessionsCount} buổi đã học
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-lg">
                        {rep.overallScore !== null
                          ? `${rep.overallScore.toFixed(2)}/5`
                          : "—"}
                      </span>
                      <p className="text-[10px] text-[#54665f] mt-0.5">
                        {formatDateVi(rep.sessionDate)}
                      </p>
                    </div>
                  </div>

                  {item.lowScoreCriteria.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {item.lowScoreCriteria.map((cs) => (
                        <span
                          key={`${item.employeeId}-${cs.code}`}
                          className="px-2 py-0.5 rounded-md bg-red-50 text-red-800 border border-red-200 text-[10px] font-semibold"
                        >
                          {formatCriterionDisplayCode(cs.code)} {cs.label} (
                          {cs.score}/5)
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 px-3 py-2 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                      Lưu ý từ {rep.trainerName}:
                    </p>
                    <p className="text-[#13221d] leading-relaxed">
                      {rep.improvementNotes || "Cần tiếp tục theo dõi ở buổi sau."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <Link
                      href={`/admin/employees/${item.employeeId}?tab=training`}
                      className="text-[11px] font-semibold text-[#0f4c3a] hover:underline"
                    >
                      Xem lịch sử đào tạo trên Hồ sơ CD →
                    </Link>
                    {canManageSessions && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCreateSession({
                            courseId: rep.courseId,
                            employeeIds: [item.employeeId],
                            contentItems:
                              item.lowScoreCriteria.length > 0
                                ? item.lowScoreCriteria.map((c) => ({
                                    code: c.code,
                                    groupCode: c.groupCode,
                                    label: c.label,
                                  }))
                                : rep.criterionScores.map((c) => ({
                                    code: c.code,
                                    groupCode: c.groupCode,
                                    label: c.label,
                                  })),
                            title: `Kèm tiếp ${item.cdCode ? `CD ${item.cdCode}` : item.fullName} — ${rep.courseTitle || "Thực địa"}`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-[11px] font-bold hover:bg-[#145a44] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Mở buổi kèm tiếp
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#54665f] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên buổi, Mã CD, Trainer..."
              className="pl-8 pr-3 py-2 rounded-xl border border-[#d6ddd5] bg-white w-56"
            />
          </div>
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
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
            onChange={(e) =>
              setStatusFilter(
                e.target.value as "all" | "in_progress" | "completed"
              )
            }
            className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="in_progress">Đang đào tạo / Chờ báo cáo</option>
            <option value="completed">Đã hoàn tất báo cáo</option>
          </select>
        </div>
        <span className="text-[11px] text-[#54665f]">
          Hiển thị <strong>{visibleSessions.length}</strong> buổi / đợt đào tạo
        </span>
      </div>

      {/* Section 3: Training Sessions List */}
      <div className="space-y-3.5">
        {visibleSessions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center text-xs text-[#54665f]">
            Chưa có buổi / đợt đào tạo nào khớp bộ lọc.
          </div>
        ) : (
          visibleSessions.map((sess) => {
            const existingIds = new Set(sess.reports.map((r) => r.employeeId));
            const addableCaddies = caddies.filter((c) => !existingIds.has(c.id));
            return (
              <div
                key={sess.id}
                className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 space-y-3.5 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded-lg bg-[#f3f5f2] text-[#31443d]">
                        <Calendar className="w-3 h-3" />
                        {formatDateVi(sess.sessionDate)}
                        {sess.endDate && sess.endDate !== sess.sessionDate
                          ? ` → ${formatDateVi(sess.endDate)}`
                          : ""}
                      </span>
                      {sess.courseCode ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#0f4c3a]/10 text-[#0f4c3a]">
                          <BookOpen className="w-3 h-3" />
                          {sess.courseCode}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                          Kèm thực địa
                        </span>
                      )}
                      <span className="text-[10px] px-2 py-0.5 rounded bg-stone-100 text-stone-700">
                        {DELIVERY_LABEL[sess.deliveryMethod]}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#e7f3ee] text-[#0f4c3a] font-semibold">
                        {formatCompetencyGroupLabel(sess.competencyGroupCode)}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-[#13221d]">
                      {sess.title}
                    </h3>
                    <p className="text-xs text-[#54665f]">
                      Trainer: <strong>{sess.trainerName}</strong>
                      {sess.summaryNote ? ` · ${sess.summaryNote}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {sess.averageScore !== null && (
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] border border-[#d6e8df]">
                        TB {sess.averageScore.toFixed(2)}/5
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                        sess.status === "completed"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-amber-50 text-amber-900 border-amber-200"
                      }`}
                    >
                      {sess.status === "completed" ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <ClipboardCheck className="w-3.5 h-3.5" />
                      )}
                      {sess.submittedReportsCount}/{sess.totalParticipants} báo cáo
                    </span>
                  </div>
                </div>

                {/* Criteria Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {sess.contentItems.map((ci) => (
                    <span
                      key={`${sess.id}-${ci.groupCode}:${ci.code}`}
                      className="text-[11px] px-2 py-0.5 rounded-lg bg-[#f7f8f5] border border-[#e3e8e2] text-[#31443d]"
                    >
                      <strong className="font-mono text-[#0f4c3a] mr-1">
                        {formatCriterionDisplayCode(ci.code)}
                      </strong>
                      {ci.label}
                    </span>
                  ))}
                </div>

                {/* Participants & Reports List */}
                <div className="space-y-2 pt-1 border-t border-[#eef1ed]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#54665f] flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      Học viên &amp; Phiếu báo cáo ({sess.reports.length})
                    </p>
                    {canManageSessions && sess.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={() => {
                          setAddError(null);
                          setAddingSessionId((prev) =>
                            prev === sess.id ? null : sess.id
                          );
                          setAddCaddieId(addableCaddies[0]?.id ?? "");
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0f4c3a] hover:underline cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Bổ sung CD vào buổi
                      </button>
                    )}
                  </div>

                  {addingSessionId === sess.id && (
                    <div className="rounded-xl border border-[#d6e8df] bg-[#f3f9f6] p-2.5 flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={addCaddieId}
                        onChange={(e) => setAddCaddieId(e.target.value)}
                        className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
                      >
                        {addableCaddies.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.cdCode ? `[CD ${c.cdCode}] ` : ""}
                            {c.fullName} ({c.teamCode || "—"})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busyAdd || !addCaddieId}
                        onClick={() => handleAddParticipant(sess.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f6e2b3] font-bold cursor-pointer disabled:opacity-50"
                      >
                        {busyAdd ? "Đang thêm..." : "Thêm CD"}
                      </button>
                      {addError && (
                        <span className="text-red-700 text-[11px] w-full">
                          {addError}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="divide-y divide-[#eef1ed] rounded-xl border border-[#eef1ed] overflow-hidden">
                    {sess.reports.map((rep) => (
                      <div
                        key={rep.id}
                        className="px-3 py-2.5 bg-[#fbfcfb] hover:bg-[#f4f8f5] flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <CdCodeBadge code={rep.employeeCdCode} size="sm" />
                            <Link
                              href={`/admin/employees/${rep.employeeId}?tab=training`}
                              className="font-bold text-[#13221d] hover:text-[#0f4c3a] hover:underline"
                            >
                              {rep.employeeName}
                            </Link>
                            <span className="text-[11px] text-[#54665f]">
                              {rep.teamCode || "—"}
                            </span>
                            {rep.reportStatus === "pending" ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-200 text-stone-700">
                                Chờ lập báo cáo
                              </span>
                            ) : (
                              <>
                                <span className="font-mono font-bold text-[#0f4c3a]">
                                  {rep.overallScore?.toFixed(2) ?? "—"}/5
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    rep.followUpStatus === "passed"
                                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                      : rep.followUpStatus === "failed"
                                        ? "bg-red-50 text-red-700 border border-red-200"
                                        : "bg-amber-50 text-amber-900 border border-amber-300"
                                  }`}
                                >
                                  {rep.followUpStatus === "passed"
                                    ? "Đạt yêu cầu"
                                    : rep.followUpStatus === "failed"
                                      ? "Chưa đạt"
                                      : "Cần kèm tiếp"}
                                </span>
                              </>
                            )}
                          </div>
                          {rep.reportStatus === "submitted" &&
                            (rep.achievedNotes || rep.improvementNotes) && (
                              <p className="text-[11px] text-[#54665f] line-clamp-1 pl-1">
                                {rep.improvementNotes
                                  ? `Chưa đạt: ${rep.improvementNotes}`
                                  : `Đạt: ${rep.achievedNotes}`}
                              </p>
                            )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenReportModal(sess, rep.id)}
                          className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition ${
                            rep.reportStatus === "pending" && canManageSessions
                              ? "bg-[#0f4c3a] text-[#f6e2b3] hover:bg-[#145a44]"
                              : "bg-white border border-[#d6ddd5] text-[#13221d] hover:bg-stone-50"
                          }`}
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          {rep.reportStatus === "pending"
                            ? canManageSessions
                              ? "Lập báo cáo"
                              : "Xem"
                            : canManageSessions
                              ? "Xem / Sửa phiếu"
                              : "Xem phiếu"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
