"use client";

import { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Plus,
  Sparkles,
  Target,
  UserCheck,
} from "lucide-react";
import type { IdpHubResult, TrainingSessionsResult } from "@/lib/idp/interface";
import type {
  CourseEnrollmentView,
  IdpGoalView,
  OnboardingEmployeeSummary,
  Team,
  TrainingCourse,
  TrainingMilestoneCode,
  TrainingSessionView,
} from "@/types/domain";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  CreateTrainingCourseModal,
  type CompetencyGroupOption,
} from "@/components/admin/CreateTrainingCourseModal";
import {
  CreateTrainingSessionModal,
  type SessionPrefillOptions,
} from "@/components/admin/CreateTrainingSessionModal";
import { TrainingReportDrawerModal } from "@/components/admin/TrainingReportDrawerModal";
import { TrainingSessionsTab } from "@/components/admin/TrainingSessionsTab";
import { IdpCoursesTab } from "@/components/admin/IdpCoursesTab";
import { IdpOnboardingTab } from "@/components/admin/IdpOnboardingTab";
import { formatDateVi } from "@/lib/utils";

export function IdpTrainingHubClient({
  initialIdpHub,
  initialCourses,
  initialEnrollments,
  initialTrainingSessions,
  initialOnboarding,
  caddies,
  teams,
  cycles,
  competencyGroups,
  canApprove,
  canManageCourses,
  canManageSessions,
  initialTab = "sessions",
  focusEmployeeId,
}: {
  initialIdpHub: IdpHubResult;
  initialCourses: TrainingCourse[];
  initialEnrollments: CourseEnrollmentView[];
  initialTrainingSessions: TrainingSessionsResult;
  initialOnboarding: OnboardingEmployeeSummary[];
  caddies: Array<{
    id: string;
    cdCode: string | null;
    fullName: string;
    teamId: string | null;
    teamCode: string | null;
  }>;
  teams: Team[];
  cycles: Array<{ id: string; code: string; name: string; status: string }>;
  competencyGroups: CompetencyGroupOption[];
  canApprove: boolean;
  canManageCourses: boolean;
  canManageSessions: boolean;
  initialTab?: "sessions" | "courses" | "idp" | "onboarding";
  focusEmployeeId?: string;
}) {
  const [activeTab, setActiveTab] = useState<
    "sessions" | "courses" | "idp" | "onboarding"
  >(initialTab);
  const [idpHub, setIdpHub] = useState<IdpHubResult>(initialIdpHub);
  const [courses, setCourses] = useState<TrainingCourse[]>(initialCourses);
  const [enrollments, setEnrollments] =
    useState<CourseEnrollmentView[]>(initialEnrollments);
  const [trainingData, setTrainingData] = useState<TrainingSessionsResult>(
    initialTrainingSessions
  );
  const [onboarding, setOnboarding] =
    useState<OnboardingEmployeeSummary[]>(initialOnboarding);

  const [teamFilter, setTeamFilter] = useState("all");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [selectedCycleId, setSelectedCycleId] = useState(cycles[0]?.id ?? "");
  const [gapThreshold, setGapThreshold] = useState("2.5");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);
  const [showCreateSessionModal, setShowCreateSessionModal] = useState(
    Boolean(focusEmployeeId && canManageSessions)
  );
  const [sessionPrefill, setSessionPrefill] =
    useState<SessionPrefillOptions | null>(
      focusEmployeeId ? { employeeIds: [focusEmployeeId] } : null
    );
  const [activeReportModal, setActiveReportModal] = useState<{
    sessionId: string;
    reportId: string;
  } | null>(null);

  const activeModalSession: TrainingSessionView | null = activeReportModal
    ? trainingData.sessions.find((s) => s.id === activeReportModal.sessionId) ??
      null
    : null;

  async function refreshTrainingSessions() {
    const res = await fetch("/api/training/sessions");
    const json = (await res.json()) as { data?: TrainingSessionsResult };
    if (res.ok && json.data) setTrainingData(json.data);
  }

  const visibleGoals = idpHub.goals.filter((g) => {
    if (teamFilter !== "all" && g.teamId !== teamFilter) return false;
    if (onlyOverdue && !g.isOverdue) return false;
    return true;
  });

  async function refreshIdpHub() {
    const res = await fetch("/api/idp");
    const json = (await res.json()) as { data?: IdpHubResult };
    if (res.ok && json.data) setIdpHub(json.data);
  }

  async function handleGenerateFromCycle() {
    if (!selectedCycleId) return;
    setBusyId("generate");
    setBanner(null);
    try {
      const res = await fetch("/api/idp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_from_cycle",
          cycleId: selectedCycleId,
          gapThreshold: Number(gapThreshold) || 2.5,
        }),
      });
      const json = (await res.json()) as {
        data?: { plansCreated: number; goalsCreated: number };
        error?: string;
      };
      if (!res.ok || !json.data) {
        setBanner(json.error || "Không thể sinh bản nháp IDP.");
      } else {
        await refreshIdpHub();
        setBanner(
          `Đã sinh ${json.data.plansCreated} kế hoạch & ${json.data.goalsCreated} mục tiêu IDP nháp (ngưỡng ≤ ${gapThreshold}).`
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function patchGoal(goalId: string, body: Record<string, unknown>) {
    setBusyId(goalId);
    setBanner(null);
    try {
      const res = await fetch(`/api/idp/${goalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { data?: IdpGoalView; error?: string };
      if (!res.ok || !json.data) {
        setBanner(json.error || "Không thể cập nhật mục tiêu IDP.");
      } else {
        await refreshIdpHub();
        setBanner("Đã cập nhật mục tiêu IDP.");
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5">
          <p className="text-[11px] text-[#54665f]">Buổi / Đợt đào tạo</p>
          <p className="text-xl font-bold text-[#0f4c3a]">
            {trainingData.sessions.length}
          </p>
        </div>
        <div className="bg-amber-50/60 rounded-2xl border border-amber-200 p-3.5">
          <p className="text-[11px] text-amber-900 font-semibold">
            CD cần kèm tiếp
          </p>
          <p className="text-xl font-bold text-amber-900">
            {trainingData.handoverQueue.length}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5">
          <p className="text-[11px] text-[#54665f]">Chuyên đề chuẩn</p>
          <p className="text-xl font-bold text-[#13221d]">{courses.length}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5">
          <p className="text-[11px] text-[#54665f]">Mục tiêu IDP</p>
          <p className="text-xl font-bold text-[#13221d]">
            {idpHub.summary.totalGoals}
            {idpHub.summary.overdueCount > 0 && (
              <span className="ml-1.5 text-xs font-bold text-red-700">
                ({idpHub.summary.overdueCount} quá hạn)
              </span>
            )}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 col-span-2 sm:col-span-1">
          <p className="text-[11px] text-[#54665f]">Onboarding CD mới</p>
          <p className="text-xl font-bold text-[#13221d]">
            {onboarding.length}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="flex gap-2 overflow-x-auto">
          {(
            [
              {
                id: "sessions",
                label: `Buổi đào tạo & Báo cáo (${trainingData.sessions.length})`,
                icon: ClipboardCheck,
              },
              {
                id: "courses",
                label: `Chuyên đề chuẩn (${courses.length})`,
                icon: BookOpen,
              },
              { id: "idp", label: "Kế hoạch IDP & Mentor", icon: Target },
              {
                id: "onboarding",
                label: "Onboarding CD Mới",
                icon: ClipboardList,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer ${
                  active
                    ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                    : "bg-white text-[#13221d] border-[#d6ddd5] hover:bg-[#f7f8f5]"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          {canManageSessions && (
            <button
              type="button"
              onClick={() => {
                setSessionPrefill(null);
                setShowCreateSessionModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer whitespace-nowrap"
            >
              <CalendarPlus className="w-4 h-4" />
              Mở buổi đào tạo
            </button>
          )}
          {canManageCourses && (
            <button
              type="button"
              onClick={() => setShowCreateCourseModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#0f4c3a]/35 bg-white text-[#0f4c3a] text-xs font-bold hover:bg-[#f3f9f6] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tạo chuyên đề chuẩn
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className="text-xs px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
          {banner}
        </div>
      )}

      {activeTab === "idp" && (
        <div className="space-y-4">
          {canApprove && cycles.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-bold text-[#13221d] inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#0f4c3a]" />
                Tự sinh IDP từ khoảng cách năng lực:
              </span>
              <select
                value={selectedCycleId}
                onChange={(e) => setSelectedCycleId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.5"
                min="1"
                max="4"
                value={gapThreshold}
                onChange={(e) => setGapThreshold(e.target.value)}
                className="w-20 px-2.5 py-2 rounded-xl border border-[#d6ddd5]"
                title="Ngưỡng điểm sinh IDP"
              />
              <button
                type="button"
                disabled={busyId === "generate"}
                onClick={handleGenerateFromCycle}
                className="px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-white font-bold hover:bg-[#145a44] cursor-pointer"
              >
                Sinh bản nháp IDP
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs">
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
            <button
              type="button"
              onClick={() => setOnlyOverdue((v) => !v)}
              className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border font-bold cursor-pointer ${
                onlyOverdue
                  ? "bg-red-600 text-white border-red-600"
                  : "bg-white text-red-700 border-red-200"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Chỉ xem quá hạn ({idpHub.summary.overdueCount})
            </button>
          </div>

          <div className="space-y-3">
            {visibleGoals.map((goal) => (
              <div
                key={goal.id}
                className={`bg-white rounded-2xl border p-4 space-y-3 ${
                  goal.isOverdue
                    ? "border-red-300 bg-red-50/20"
                    : "border-[#e3e8e2]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {goal.employeeCdCode && (
                      <CdCodeBadge code={goal.employeeCdCode} size="sm" />
                    )}
                    <div>
                      <p className="text-sm font-bold text-[#13221d]">
                        {goal.title}
                      </p>
                      <p className="text-xs text-[#54665f]">
                        {goal.employeeName} · {goal.teamName || "—"} · Hạn:{" "}
                        <strong>{formatDateVi(goal.dueDate)}</strong>
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                      goal.status === "completed"
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : goal.isOverdue
                          ? "bg-red-100 text-red-800 border-red-300"
                          : goal.status === "draft"
                            ? "bg-stone-100 text-stone-700 border-stone-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {goal.status === "completed"
                      ? "Hoàn thành 100%"
                      : goal.isOverdue
                        ? `Quá hạn ${goal.daysOverdue} ngày`
                        : goal.status === "draft"
                          ? "Bản nháp"
                          : `Đang làm (${goal.progressPercent}%)`}
                  </span>
                </div>

                <p className="text-xs text-[#3f524b]">{goal.actionPlan}</p>

                {/* Mentor selector & 3-tap actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <label className="inline-flex items-center gap-1.5 text-[#54665f]">
                    <UserCheck className="w-3.5 h-3.5 text-[#0f4c3a]" />
                    Mentor:
                    <select
                      value={goal.mentorEmployeeId ?? ""}
                      disabled={!goal.canEdit || busyId === goal.id}
                      onChange={(e) =>
                        patchGoal(goal.id, {
                          action: "assign_mentor",
                          mentorEmployeeId: e.target.value || null,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white text-[#13221d]"
                    >
                      <option value="">Chưa gán Mentor</option>
                      {idpHub.mentors.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.cdCode ? `[CD ${m.cdCode}] ` : ""}
                          {m.fullName} ({m.roleLabel})
                        </option>
                      ))}
                    </select>
                  </label>

                  {goal.status === "draft" && goal.canApprove && (
                    <button
                      type="button"
                      disabled={busyId === goal.id}
                      onClick={() => patchGoal(goal.id, { action: "approve" })}
                      className="px-3 py-1.5 rounded-xl bg-sky-700 text-white font-bold cursor-pointer"
                    >
                      Duyệt kích hoạt
                    </button>
                  )}

                  {goal.status !== "completed" && goal.canMentorCheckin && (
                    <button
                      type="button"
                      disabled={busyId === goal.id}
                      onClick={() =>
                        patchGoal(goal.id, {
                          action: "mentor_checkin",
                          status: "in_progress",
                          progressPercent: Math.min(90, goal.progressPercent + 25),
                          note: "Mentor xác nhận tiến độ kèm cặp định kỳ.",
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 font-semibold cursor-pointer"
                    >
                      Mentor xác nhận (+25%)
                    </button>
                  )}

                  {goal.status !== "completed" && goal.canEdit && (
                    <button
                      type="button"
                      disabled={busyId === goal.id}
                      onClick={() =>
                        patchGoal(goal.id, {
                          action: "update_progress",
                          status: "completed",
                          progressPercent: 100,
                          note: "Đánh dấu hoàn thành mục tiêu IDP.",
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0f4c3a] text-white font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Hoàn thành 100%
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "sessions" && (
        <TrainingSessionsTab
          sessions={trainingData.sessions}
          handoverQueue={trainingData.handoverQueue}
          teams={teams}
          caddies={caddies}
          canManageSessions={canManageSessions}
          onOpenCreateSession={(prefill) => {
            setSessionPrefill(prefill ?? null);
            setShowCreateSessionModal(true);
          }}
          onOpenReportModal={(sess, reportId) =>
            setActiveReportModal({ sessionId: sess.id, reportId })
          }
          onParticipantsAdded={(updatedSession) => {
            setTrainingData((prev) => ({
              ...prev,
              sessions: prev.sessions.map((s) =>
                s.id === updatedSession.id ? updatedSession : s
              ),
            }));
            setBanner(`Đã bổ sung học viên vào buổi "${updatedSession.title}".`);
          }}
        />
      )}

      {activeTab === "courses" && (
        <IdpCoursesTab
          courses={courses}
          enrollments={enrollments}
          caddies={caddies}
          canManageCourses={canManageCourses}
          canManageSessions={canManageSessions}
          onOpenCreateCourse={() => setShowCreateCourseModal(true)}
          onOpenSessionForCourse={(courseId) => {
            setSessionPrefill({ courseId });
            setShowCreateSessionModal(true);
          }}
          onEnrollmentRecorded={(
            enrollment,
            _unlocked: TrainingMilestoneCode[]
          ) => {
            void _unlocked;
            setEnrollments((prev) => [
              enrollment,
              ...prev.filter((e) => e.id !== enrollment.id),
            ]);
          }}
        />
      )}

      {activeTab === "onboarding" && (
        <IdpOnboardingTab
          summaries={onboarding}
          onUpdated={(updated) =>
            setOnboarding((prev) =>
              prev.map((s) =>
                s.employeeId === updated.employeeId ? updated : s
              )
            )
          }
        />
      )}
      <CreateTrainingCourseModal
        open={showCreateCourseModal}
        onClose={() => setShowCreateCourseModal(false)}
        competencyGroups={competencyGroups}
        onCourseCreated={(course) => {
          setCourses((prev) => [course, ...prev]);
          setActiveTab("courses");
          setBanner(
            `Đã tạo chuyên đề chuẩn [${course.code}] ${course.title} (${course.trainingContentItems.length} tiêu chí gắn khung năng lực).`
          );
        }}
      />
      <CreateTrainingSessionModal
        open={showCreateSessionModal}
        onClose={() => setShowCreateSessionModal(false)}
        courses={courses}
        competencyGroups={competencyGroups}
        caddies={caddies}
        teams={teams}
        latestReportByEmployeeId={trainingData.latestReportByEmployeeId}
        prefill={sessionPrefill}
        onSessionCreated={(created) => {
          setTrainingData((prev) => ({
            ...prev,
            sessions: [created, ...prev.sessions],
          }));
          setActiveTab("sessions");
          setBanner(
            `Đã mở buổi đào tạo "${created.title}" (${created.totalParticipants} CD). Nhấn "Lập báo cáo" để chấm điểm 1–5 và ghi bàn giao sau buổi.`
          );
        }}
      />
      <TrainingReportDrawerModal
        session={activeModalSession}
        initialReportId={activeReportModal?.reportId ?? null}
        allReports={trainingData.reports}
        canEdit={canManageSessions}
        onClose={() => setActiveReportModal(null)}
        onReportSaved={({ report, session: updatedSess, unlockedMilestones }) => {
          setTrainingData((prev) => ({
            ...prev,
            sessions: prev.sessions.map((s) =>
              s.id === updatedSess.id ? updatedSess : s
            ),
          }));
          void refreshTrainingSessions();
          if (unlockedMilestones.length > 0) {
            setBanner(
              `Đã lưu phiếu báo cáo cho ${report.employeeName} và tự động mở khóa chặng: ${unlockedMilestones.join(", ")}.`
            );
          }
        }}
      />
    </div>
  );
}
