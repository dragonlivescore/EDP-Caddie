"use client";

import { useState } from "react";
import { Award, BookOpen, Plus } from "lucide-react";
import { formatCompetencyGroupLabel } from "@/lib/assessments/scoring";
import type {
  CourseEnrollmentView,
  TrainingCourse,
  TrainingMilestoneCode,
} from "@/types/domain";

export function IdpCoursesTab({
  courses,
  enrollments,
  caddies,
  canManageCourses,
  onCourseCreated,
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
  onCourseCreated: (course: TrainingCourse) => void;
  onEnrollmentRecorded: (
    enrollment: CourseEnrollmentView,
    unlocked: TrainingMilestoneCode[]
  ) => void;
}) {
  const [groupFilter, setGroupFilter] = useState("all");
  const [showNewCourse, setShowNewCourse] = useState(false);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [groupCode, setGroupCode] = useState<"A" | "B" | "C" | "E">("A");
  const [milestone, setMilestone] = useState<string>("");
  const [hours, setHours] = useState("4");
  const [passScore, setPassScore] = useState("75");

  const [enrCourseId, setEnrCourseId] = useState(courses[0]?.id ?? "");
  const [enrEmpId, setEnrEmpId] = useState(caddies[0]?.id ?? "");
  const [preScore, setPreScore] = useState("60");
  const [postScore, setPostScore] = useState("85");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const visibleCourses = courses.filter(
    (c) => groupFilter === "all" || c.competencyGroupCode === groupFilter
  );

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/training/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          title,
          competencyGroupCode: groupCode,
          linkedMilestone: milestone || null,
          durationHours: Number(hours),
          passScore: Number(passScore),
        }),
      });
      const json = (await res.json()) as { data?: TrainingCourse; error?: string };
      if (!res.ok || !json.data) {
        setMsg(json.error || "Không thể tạo khóa học.");
      } else {
        onCourseCreated(json.data);
        setCode("");
        setTitle("");
        setShowNewCourse(false);
        setMsg(`Đã tạo khóa học ${json.data.code}.`);
      }
    } finally {
      setBusy(false);
    }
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
        {canManageCourses && (
          <button
            type="button"
            onClick={() => setShowNewCourse((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0f4c3a] text-white text-xs font-bold hover:bg-[#145a44] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm khóa học
          </button>
        )}
      </div>

      {showNewCourse && canManageCourses && (
        <form
          onSubmit={handleCreateCourse}
          className="bg-white rounded-2xl border border-[#e3e8e2] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
        >
          <input
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Mã khóa (VD: CRS-B-COMM)"
            className="px-3 py-2 rounded-xl border border-[#d6ddd5]"
          />
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tên khóa đào tạo"
            className="px-3 py-2 rounded-xl border border-[#d6ddd5] sm:col-span-2"
          />
          <select
            value={groupCode}
            onChange={(e) => setGroupCode(e.target.value as "A" | "B" | "C" | "E")}
            className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
          >
            <option value="A">Nhóm 1 — Chuyên môn sân</option>
            <option value="B">Nhóm 2 — Dịch vụ &amp; Ngoại ngữ</option>
            <option value="C">Nhóm 3 — Ý thức &amp; Kỷ luật</option>
            <option value="E">Nhóm 4 — Hỗ trợ &amp; Đào tạo</option>
          </select>
          <select
            value={milestone}
            onChange={(e) => setMilestone(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
          >
            <option value="">Không gắn milestone CD mới</option>
            <option value="M1_ORIENTATION">M1 — Hội nhập</option>
            <option value="M2_GOLF_BASICS">M2 — Luật Golf căn bản</option>
            <option value="M3_CART_SAFETY">M3 — An toàn xe điện</option>
            <option value="M4_FIELD_PRACTICE">M4 — Thực địa 18 hố</option>
          </select>
          <div className="flex gap-2">
            <input
              type="number"
              min="1"
              step="0.5"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              placeholder="Giờ"
              className="w-20 px-2.5 py-2 rounded-xl border border-[#d6ddd5]"
            />
            <input
              type="number"
              min="1"
              max="100"
              value={passScore}
              onChange={(e) => setPassScore(e.target.value)}
              placeholder="Điểm đạt"
              className="w-24 px-2.5 py-2 rounded-xl border border-[#d6ddd5]"
            />
            <button
              type="submit"
              disabled={busy}
              className="flex-1 px-3 py-2 rounded-xl bg-[#0f4c3a] text-white font-bold cursor-pointer"
            >
              Lưu
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {visibleCourses.map((c) => (
          <div
            key={c.id}
            className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#0f4c3a]/10 text-[#0f4c3a]">
                {c.code}
              </span>
              <span className="text-[11px] font-semibold text-[#54665f]">
                {formatCompetencyGroupLabel(c.competencyGroupCode)} · {c.durationHours}h · Đạt ≥{" "}
                {c.passScore}
              </span>
            </div>
            <p className="text-sm font-bold text-[#13221d]">{c.title}</p>
            {c.description && (
              <p className="text-xs text-[#54665f]">{c.description}</p>
            )}
            {c.linkedMilestone && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                <Award className="w-3 h-3" />
                Tự mở khóa: {c.linkedMilestone}
              </span>
            )}
          </div>
        ))}
      </div>

      {canManageCourses && (
        <form
          onSubmit={handleRecordTest}
          className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3"
        >
          <p className="text-xs font-bold text-[#13221d] flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-[#0f4c3a]" />
            Ghi nhận điểm kiểm tra Trước / Sau (Pre/Post Test)
          </p>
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
              {caddies.slice(0, 80).map((emp) => (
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
                className="w-1/2 px-2.5 py-2 rounded-xl border border-[#d6ddd5]"
              />
              <input
                type="number"
                min="0"
                max="100"
                value={postScore}
                onChange={(e) => setPostScore(e.target.value)}
                placeholder="Post"
                className="w-1/2 px-2.5 py-2 rounded-xl border border-[#d6ddd5]"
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
                  {enr.employeeCdCode ? `[${enr.employeeCdCode}] ` : ""}
                  {enr.employeeName}
                </td>
                <td className="px-3.5 py-2.5">
                  <span className="font-mono text-[#0f4c3a] mr-1">
                    {enr.courseCode}
                  </span>
                  {enr.courseTitle}
                </td>
                <td className="px-3.5 py-2.5 font-mono">
                  {enr.preTestScore ?? "—"}
                </td>
                <td className="px-3.5 py-2.5 font-mono font-bold">
                  {enr.postTestScore ?? "—"}
                </td>
                <td className="px-3.5 py-2.5 font-mono text-emerald-700 font-bold">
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
