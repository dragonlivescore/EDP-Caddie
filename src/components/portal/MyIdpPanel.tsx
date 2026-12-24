"use client";

import { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Target,
} from "lucide-react";
import type {
  CourseEnrollmentView,
  IdpGoalView,
  OnboardingEmployeeSummary,
  TrainingSessionReportView,
} from "@/types/domain";
import { CaddieTrainingReportsPanel } from "@/components/admin/CaddieTrainingReportsPanel";
import { formatDateVi } from "@/lib/utils";

export function MyIdpPanel({
  initialGoals,
  enrollments,
  trainingReports = [],
  onboarding,
}: {
  initialGoals: IdpGoalView[];
  enrollments: CourseEnrollmentView[];
  trainingReports?: TrainingSessionReportView[];
  onboarding: OnboardingEmployeeSummary | null;
}) {
  const [goals, setGoals] = useState<IdpGoalView[]>(initialGoals);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const overdueCount = goals.filter((g) => g.isOverdue).length;

  async function quickUpdateGoal(
    goalId: string,
    payload: { status: "in_progress" | "completed"; progressPercent: number; note: string }
  ) {
    setBusyId(goalId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/idp/${goalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_progress", ...payload }),
      });
      const json = (await res.json()) as { data?: IdpGoalView; error?: string };
      if (!res.ok || !json.data) {
        setFeedback(json.error || "Không thể cập nhật tiến độ.");
      } else {
        setGoals((prev) => prev.map((g) => (g.id === goalId ? json.data! : g)));
        setFeedback("Đã cập nhật tiến độ IDP thành công.");
      }
    } catch {
      setFeedback("Lỗi kết nối khi cập nhật IDP.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-[#0f4c3a]" />
          <h2 className="text-base font-bold text-[#13221d]">
            Kế hoạch phát triển cá nhân (IDP) &amp; Đào tạo
          </h2>
        </div>
        {overdueCount > 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200">
            <AlertTriangle className="w-3.5 h-3.5" />
            {overdueCount} mục tiêu quá hạn
          </span>
        )}
      </div>

      {feedback && (
        <div className="text-xs px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Goals */}
      <div className="space-y-2.5">
        {goals.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 text-xs text-[#54665f]">
            Chưa có mục tiêu IDP nào được giao trong kỳ hiện tại.
          </div>
        ) : (
          goals.map((g) => (
            <div
              key={g.id}
              className={`bg-white rounded-2xl border p-4 space-y-2.5 ${
                g.isOverdue ? "border-red-300 bg-red-50/30" : "border-[#e3e8e2]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-[#13221d]">{g.title}</p>
                  <p className="text-xs text-[#54665f] mt-0.5">{g.actionPlan}</p>
                </div>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                    g.status === "completed"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : g.isOverdue
                        ? "bg-red-100 text-red-800 border-red-300"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {g.status === "completed"
                    ? "Hoàn thành 100%"
                    : g.isOverdue
                      ? `Quá hạn ${g.daysOverdue} ngày`
                      : `Đang thực hiện (${g.progressPercent}%)`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#54665f]">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Hạn: {formatDateVi(g.dueDate)}
                </span>
                {g.mentorName && (
                  <span>
                    Mentor: <strong className="text-[#13221d]">{g.mentorName}</strong>
                  </span>
                )}
              </div>

              {g.canEdit && g.status !== "completed" && g.status !== "cancelled" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyId === g.id}
                    onClick={() =>
                      quickUpdateGoal(g.id, {
                        status: "in_progress",
                        progressPercent: Math.min(80, Math.max(50, g.progressPercent + 25)),
                        note: "CD cập nhật tiến độ thực hiện trên mobile.",
                      })
                    }
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                  >
                    Cập nhật đang làm
                  </button>
                  <button
                    type="button"
                    disabled={busyId === g.id}
                    onClick={() =>
                      quickUpdateGoal(g.id, {
                        status: "completed",
                        progressPercent: 100,
                        note: "CD đánh dấu hoàn thành mục tiêu trên mobile.",
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-[#0f4c3a] text-white hover:bg-[#145a44] cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Đánh dấu hoàn thành
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Training Session Reports (1-5 per criterion + achieved & improvement notes) */}
      <CaddieTrainingReportsPanel
        reports={trainingReports}
        perspective="self"
      />

      {/* Courses & Onboarding */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#13221d]">
            <BookOpen className="w-4 h-4 text-[#0f4c3a]" />
            Khóa đào tạo đã tham gia ({enrollments.length})
          </div>
          {enrollments.length === 0 ? (
            <p className="text-xs text-[#54665f]">Chưa có khóa học nào được ghi nhận.</p>
          ) : (
            <div className="space-y-2">
              {enrollments.map((enr) => (
                <div
                  key={enr.id}
                  className="text-xs border border-[#e3e8e2] rounded-xl p-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-[#13221d]">
                      [{enr.courseCode}] {enr.courseTitle}
                    </p>
                    <p className="text-[11px] text-[#54665f]">
                      Pre: {enr.preTestScore ?? "—"} · Post: {enr.postTestScore ?? "—"}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      enr.status === "completed"
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-stone-100 text-stone-700"
                    }`}
                  >
                    {enr.status === "completed" ? "Đạt" : "Đang học"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {onboarding && onboarding.items.length > 0 && (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#13221d]">
              <span className="inline-flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#0f4c3a]" />
                Checklist hội nhập CD Mới
              </span>
              <span className="font-mono text-[#0f4c3a]">
                {onboarding.completedCount}/{onboarding.totalCount}
              </span>
            </div>
            <div className="space-y-1.5">
              {onboarding.items.map((item) => (
                <div
                  key={item.id}
                  className="text-xs flex items-center justify-between gap-2 py-1 border-b border-[#f0f3ef] last:border-0"
                >
                  <span
                    className={
                      item.status === "completed"
                        ? "line-through text-[#54665f]"
                        : "text-[#13221d]"
                    }
                  >
                    {item.title}
                  </span>
                  <span className="text-[10px] font-semibold text-[#0f4c3a] shrink-0">
                    {item.status === "completed" ? "Xong" : formatDateVi(item.dueDate)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
