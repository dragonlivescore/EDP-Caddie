"use client";

import { useState } from "react";
import {
  Award,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Users,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { formatCompetencyGroupLabel } from "@/lib/assessments/scoring";
import type {
  CourseEnrollmentView,
  TrainingCourse,
  TrainingCourseDeliveryMethod,
  TrainingMilestoneCode,
} from "@/types/domain";

const DELIVERY_LABEL: Record<TrainingCourseDeliveryMethod, string> = {
  classroom: "Lý thuyết tại phòng",
  on_field: "Thực hành trên sân",
  blended: "Kết hợp lý thuyết & sân",
};

export function IdpCoursesTab({
  courses,
  enrollments,
  caddies,
  canManageCourses,
  canManageSessions,
  onOpenCreateCourse,
  onOpenSessionForCourse,
  onEnrollmentRecorded,
}: {
  courses: TrainingCourse[];
  enrollments: CourseEnrollmentView[];
  caddies: Array<{
    id: string;
    cdCode: string | null;
    fullName: string;
    teamCode: string | null;
  }>;
  canManageCourses: boolean;
  canManageSessions: boolean;
  onOpenCreateCourse: () => void;
  onOpenSessionForCourse: (courseId: string) => void;
  onEnrollmentRecorded: (
    enrollment: CourseEnrollmentView,
    unlocked: TrainingMilestoneCode[]
  ) => void;
}) {
  const [groupFilter, setGroupFilter] = useState("all");
  const [expandedCourseIds, setExpandedCourseIds] = useState<Record<string, boolean>>({});
  const [showLegacyPrePost, setShowLegacyPrePost] = useState(false);

  const [enrCourseId, setEnrCourseId] = useState(courses[0]?.id ?? "");
  const [enrEmpId, setEnrEmpId] = useState(caddies[0]?.id ?? "");
  const [preScore, setPreScore] = useState("60");
  const [postScore, setPostScore] = useState("85");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const visibleCourses = courses.filter((c) => {
    if (groupFilter === "all") return true;
    if (c.competencyGroupCode === groupFilter) return true;
    return (c.trainingContentItems ?? []).some(
      (item) => item.groupCode === groupFilter
    );
  });

  function toggleExpandCourse(courseId: string) {
    setExpandedCourseIds((prev) => ({ ...prev, [courseId]: !prev[courseId] }));
  }

  async function handleRecordTest(e: React.FormEvent) {
    e.preventDefault();
    if (!enrCourseId || !enrEmpId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/training/enrollments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: enrCourseId,
          employeeId: enrEmpId,
          preTestScore: preScore === "" ? null : Number(preScore),
          postTestScore: postScore === "" ? null : Number(postScore),
          notes: notes || null,
        }),
      });
      const json = (await res.json()) as {
        data?: {
          enrollment: CourseEnrollmentView;
          unlockedMilestones: TrainingMilestoneCode[];
        };
        error?: string;
      };
      if (!res.ok || !json.data) {
        setMsg(json.error || "Không thể lưu điểm kiểm tra.");
      } else {
        onEnrollmentRecorded(
          json.data.enrollment,
          json.data.unlockedMilestones
        );
        setNotes("");
        setMsg(
          json.data.unlockedMilestones.length > 0
            ? `Đã lưu điểm và tự động mở khóa chặng: ${json.data.unlockedMilestones.join(", ")}`
            : "Đã ghi nhận kết quả Pre/Post Test thành công."
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {msg && (
        <div className="text-xs px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
          {msg}
        </div>
      )}

      <div className="rounded-2xl border border-[#d6e8df] bg-[#f3f9f6] px-4 py-3 text-xs text-[#13221d] flex flex-wrap items-center justify-between gap-2">
        <p>
          <strong>Thư viện Chuyên đề chuẩn (Cố định):</strong> Chỉ GOM / CD
          Master tạo và chuẩn hóa chuyên đề. Khi đào tạo theo ngày hoặc đợt 1
          tuần, Trainer bấm <strong>Mở buổi đào tạo</strong> ngay trên chuyên đề
          tương ứng để không phát sinh khóa trùng lặp.
        </p>
        {canManageCourses && (
          <button
            type="button"
            onClick={onOpenCreateCourse}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Tạo chuyên đề chuẩn
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 flex-wrap">
          {["all", "A", "B", "C", "E"].map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                groupFilter === g
                  ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                  : "bg-white text-[#13221d] border-[#d6ddd5]"
              }`}
            >
              {g === "all" ? "Tất cả nhóm" : formatCompetencyGroupLabel(g)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {visibleCourses.map((c) => {
          const items = c.trainingContentItems ?? [];
          const expanded = Boolean(expandedCourseIds[c.id]);
          const shownItems = expanded ? items : items.slice(0, 4);
          const coveredGroups = Array.from(
            new Set([
              c.competencyGroupCode,
              ...items.map((item) => item.groupCode),
            ])
          );

          return (
            <div
              key={c.id}
              className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-2.5 flex flex-col"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-cd-number text-[11px] font-bold px-2 py-0.5 rounded bg-[#0f4c3a]/10 text-[#0f4c3a] shrink-0">
                  {c.code}
                </span>
                <span className="text-[11px] font-semibold text-[#54665f] text-right font-cd-number">
                  {c.durationHours}h · Đạt ≥ {c.passScore}
                </span>
              </div>

              <div>
                <p className="text-sm font-bold text-[#13221d] leading-snug">
                  {c.title}
                </p>
                <p className="text-[11px] text-[#54665f] mt-0.5">
                  {DELIVERY_LABEL[c.deliveryMethod ?? "blended"]}
                </p>
              </div>

              {/* Covered competency groups */}
              <div className="flex flex-wrap gap-1">
                {coveredGroups.map((g) => (
                  <span
                    key={g}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      g === c.competencyGroupCode
                        ? "bg-[#e7f3ee] text-[#0f4c3a] border-[#0f4c3a]/25"
                        : "bg-stone-50 text-[#54665f] border-[#e3e8e2]"
                    }`}
                  >
                    {formatCompetencyGroupLabel(g)}
                  </span>
                ))}
              </div>

              {/* Target audiences */}
              {(c.targetAudiences ?? []).length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[10px] text-[#54665f]">
                  <Users className="w-3 h-3 text-[#0f4c3a] shrink-0" />
                  <span>{c.targetAudiences.join(" · ")}</span>
                </div>
              )}

              {/* Content checklist */}
              {items.length > 0 ? (
                <div className="pt-1.5 border-t border-[#eef1ed] space-y-1 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#54665f]">
                    Nội dung đào tạo ({items.length})
                  </p>
                  <ul className="space-y-1">
                    {shownItems.map((item) => (
                      <li
                        key={`${item.groupCode}:${item.code}:${item.label}`}
                        className="flex items-start gap-1.5 text-[11px] text-[#31443d]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0f4c3a] shrink-0 mt-0.5" />
                        <span>
                          <strong className="font-cd-number text-[#0f4c3a]">
                            {item.code}:
                          </strong>{" "}
                          {item.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {items.length > 4 && (
                    <button
                      type="button"
                      onClick={() => toggleExpandCourse(c.id)}
                      className="text-[11px] font-bold text-[#0f4c3a] hover:underline pt-0.5 cursor-pointer"
                    >
                      {expanded
                        ? "Thu gọn"
                        : `Xem thêm ${items.length - 4} nội dung`}
                    </button>
                  )}
                </div>
              ) : (
                c.description && (
                  <p className="text-xs text-[#54665f] flex-1">{c.description}</p>
                )
              )}

              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-[#eef1ed]">
                <div className="flex flex-wrap gap-1.5">
                  {c.isMandatoryOnboarding && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#fbf4e4] text-[#8a6315] border border-[#e7cf96]">
                      Bắt buộc Onboarding
                    </span>
                  )}
                  {c.linkedMilestone && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                      <Award className="w-3 h-3" />
                      {c.linkedMilestone}
                    </span>
                  )}
                </div>
                {canManageSessions && (
                  <button
                    type="button"
                    onClick={() => onOpenSessionForCourse(c.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-[11px] font-bold hover:bg-[#145a44] cursor-pointer"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    Mở buổi đào tạo
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {canManageSessions && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowLegacyPrePost((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-[#13221d] hover:bg-[#f7f8f5] cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#0f4c3a]" />
              Ghi nhanh điểm kiểm tra Pre / Post Test độc lập (Tùy chọn cho lớp
              thi lý thuyết)
            </span>
            {showLegacyPrePost ? (
              <ChevronUp className="w-4 h-4 text-[#54665f]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#54665f]" />
            )}
          </button>
          {showLegacyPrePost && (
            <form
              onSubmit={handleRecordTest}
              className="p-4 pt-2 border-t border-[#eef1ed] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
                <select
                  value={enrCourseId}
                  onChange={(e) => setEnrCourseId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white sm:col-span-2"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.code}] {c.title}
                    </option>
                  ))}
                </select>
                <select
                  value={enrEmpId}
                  onChange={(e) => setEnrEmpId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
                >
                  {caddies.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.cdCode ? `[CD ${emp.cdCode}] ` : ""}
                      {emp.fullName}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={preScore}
                    onChange={(e) => setPreScore(e.target.value)}
                    placeholder="Pre"
                    className="w-1/2 px-2.5 py-2 rounded-xl border border-[#d6ddd5] font-cd-number"
                  />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={postScore}
                    onChange={(e) => setPostScore(e.target.value)}
                    placeholder="Post"
                    className="w-1/2 px-2.5 py-2 rounded-xl border border-[#d6ddd5] font-cd-number"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3 py-2 rounded-xl bg-[#0f4c3a] text-white font-bold hover:bg-[#145a44] cursor-pointer"
                >
                  Lưu điểm
                </button>
              </div>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Nhận xét tiến bộ (tùy chọn)..."
                className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] text-xs"
              />
            </form>
          )}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#e3e8e2] overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#f7f8f5] text-[#54665f] border-b border-[#e3e8e2]">
            <tr>
              <th className="px-3.5 py-2.5">CD</th>
              <th className="px-3.5 py-2.5">Khóa học</th>
              <th className="px-3.5 py-2.5">Pre-Test</th>
              <th className="px-3.5 py-2.5">Post-Test</th>
              <th className="px-3.5 py-2.5">Tiến bộ</th>
              <th className="px-3.5 py-2.5">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef1ed]">
            {enrollments.map((enr) => (
              <tr key={enr.id}>
                <td className="px-3.5 py-2.5 font-semibold text-[#13221d]">
                  <div className="flex items-center gap-2">
                    <CdCodeBadge code={enr.employeeCdCode} size="sm" />
                    <span>{enr.employeeName}</span>
                  </div>
                </td>
                <td className="px-3.5 py-2.5">
                  <span className="font-cd-number font-bold text-[#0f4c3a] mr-1">
                    {enr.courseCode}
                  </span>
                  {enr.courseTitle}
                </td>
                <td className="px-3.5 py-2.5 font-cd-number">
                  {enr.preTestScore ?? "—"}
                </td>
                <td className="px-3.5 py-2.5 font-cd-number font-bold">
                  {enr.postTestScore ?? "—"}
                </td>
                <td className="px-3.5 py-2.5 font-cd-number text-emerald-700 font-bold">
                  {enr.deltaScore !== null
                    ? `${enr.deltaScore >= 0 ? "+" : ""}${enr.deltaScore}`
                    : "—"}
                </td>
                <td className="px-3.5 py-2.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      enr.status === "completed"
                        ? "bg-emerald-50 text-emerald-800"
                        : enr.status === "failed"
                          ? "bg-red-50 text-red-700"
                          : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    {enr.status === "completed"
                      ? "Đạt chuẩn"
                      : enr.status === "failed"
                        ? "Chưa đạt"
                        : "Đang học"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
