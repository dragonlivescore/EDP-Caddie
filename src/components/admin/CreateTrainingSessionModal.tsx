"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckSquare,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { CompetencyGroupOption } from "@/components/admin/CreateTrainingCourseModal";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  formatCompetencyGroupLabel,
  formatCriterionDisplayCode,
} from "@/lib/assessments/scoring";
import { formatDateVi, getCdNameSearchRank, getTodayIsoLocal, normalizeVietnamese, sortCdCodeAsc } from "@/lib/utils";
import type {
  Team,
  TrainingCourse,
  TrainingCourseContentItem,
  TrainingCourseDeliveryMethod,
  TrainingSessionReportView,
  TrainingSessionView,
} from "@/types/domain";

export interface SessionPrefillOptions {
  courseId?: string | null;
  employeeIds?: string[];
  contentItems?: TrainingCourseContentItem[];
  title?: string;
}

export function CreateTrainingSessionModal({
  open,
  onClose,
  courses,
  competencyGroups,
  caddies,
  teams,
  latestReportByEmployeeId,
  prefill,
  onSessionCreated,
}: {
  open: boolean;
  onClose: () => void;
  courses: TrainingCourse[];
  competencyGroups: CompetencyGroupOption[];
  caddies: Array<{
    id: string;
    cdCode: string | null;
    fullName: string;
    teamId: string | null;
    teamCode: string | null;
  }>;
  teams: Team[];
  latestReportByEmployeeId: Record<string, TrainingSessionReportView>;
  prefill?: SessionPrefillOptions | null;
  onSessionCreated: (session: TrainingSessionView) => void;
}) {
  const today = getTodayIsoLocal();
  const [mode, setMode] = useState<"course" | "adhoc">("course");
  const [courseId, setCourseId] = useState<string>(courses[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [sessionDate, setSessionDate] = useState(today);
  const [endDate, setEndDate] = useState("");
  const [deliveryMethod, setDeliveryMethod] =
    useState<TrainingCourseDeliveryMethod>("on_field");
  const [linkedMilestone, setLinkedMilestone] = useState("");
  const [summaryNote, setSummaryNote] = useState("");
  const [selectedItems, setSelectedItems] = useState<
    TrainingCourseContentItem[]
  >([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [criteriaQuery, setCriteriaQuery] = useState("");
  const [caddieQuery, setCaddieQuery] = useState("");
  const [caddieTeamFilter, setCaddieTeamFilter] = useState("all");
  const [onlyHandoverCaddies, setOnlyHandoverCaddies] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync defaults & prefill when modal opens
  useEffect(() => {
    if (!open) return;
    setError(null);
    setSessionDate(getTodayIsoLocal());
    setEndDate("");
    setSummaryNote("");
    setCriteriaQuery("");
    setCaddieQuery("");
    setCaddieTeamFilter("all");
    setOnlyHandoverCaddies(false);

    if (prefill?.contentItems && prefill.contentItems.length > 0 && !prefill.courseId) {
      setMode("adhoc");
      setCourseId("");
      setSelectedItems(prefill.contentItems);
      setTitle(prefill.title ?? "");
      setDeliveryMethod("on_field");
      setLinkedMilestone("");
    } else if (prefill?.courseId) {
      const found = courses.find((c) => c.id === prefill.courseId);
      setMode("course");
      setCourseId(found?.id ?? courses[0]?.id ?? "");
      if (found) {
        setSelectedItems(
          prefill.contentItems && prefill.contentItems.length > 0
            ? prefill.contentItems
            : found.trainingContentItems ?? []
        );
        setDeliveryMethod(found.deliveryMethod ?? "on_field");
        setLinkedMilestone(found.linkedMilestone ?? "");
        setTitle(
          prefill.title ??
            `Buổi đào tạo ${found.title} (${formatDateVi(getTodayIsoLocal())})`
        );
      }
    } else {
      const first = courses[0];
      if (first) {
        setMode("course");
        setCourseId(first.id);
        setSelectedItems(first.trainingContentItems ?? []);
        setDeliveryMethod(first.deliveryMethod ?? "on_field");
        setLinkedMilestone(first.linkedMilestone ?? "");
        setTitle(`Buổi đào tạo ${first.title} (${formatDateVi(getTodayIsoLocal())})`);
      } else {
        setMode("adhoc");
        setCourseId("");
        setSelectedItems([]);
        setTitle("");
      }
    }

    setSelectedEmployeeIds(prefill?.employeeIds ?? []);
  }, [open, prefill, courses]);

  function handleSelectCourse(nextId: string) {
    setCourseId(nextId);
    const found = courses.find((c) => c.id === nextId);
    if (!found) return;
    setSelectedItems(found.trainingContentItems ?? []);
    setDeliveryMethod(found.deliveryMethod ?? "on_field");
    setLinkedMilestone(found.linkedMilestone ?? "");
    setTitle(`Buổi đào tạo ${found.title} (${formatDateVi(sessionDate || today)})`);
  }

  const selectedItemKeys = useMemo(
    () => new Set(selectedItems.map((i) => `${i.groupCode}:${i.code}`)),
    [selectedItems]
  );

  const selectedEmpSet = useMemo(
    () => new Set(selectedEmployeeIds),
    [selectedEmployeeIds]
  );

  const filteredCaddies = useMemo(() => {
    const trimmed = caddieQuery.trim();
    const matched: Array<{ c: (typeof caddies)[number]; rank: number }> = [];
    for (const c of caddies) {
      if (caddieTeamFilter !== "all" && c.teamId !== caddieTeamFilter) {
        continue;
      }
      if (onlyHandoverCaddies) {
        const rep = latestReportByEmployeeId[c.id];
        if (!rep) continue;
        const needs =
          rep.followUpStatus !== "passed" ||
          rep.criterionScores.some((cs) => cs.score !== null && cs.score <= 2);
        if (!needs) continue;
      }
      const rank = trimmed
        ? getCdNameSearchRank({ cdCode: c.cdCode, fullName: c.fullName }, trimmed)
        : 0;
      if (rank === null) continue;
      matched.push({ c, rank });
    }
    if (trimmed) {
      matched.sort(
        (a, b) => a.rank - b.rank || sortCdCodeAsc(a.c.cdCode, b.c.cdCode)
      );
    }
    return matched.map(({ c }) => c);
  }, [
    caddies,
    caddieQuery,
    caddieTeamFilter,
    onlyHandoverCaddies,
    latestReportByEmployeeId,
  ]);

  if (!open) return null;

  function toggleCriterion(groupCode: string, code: string, label: string) {
    const key = `${groupCode}:${code}`;
    setSelectedItems((prev) =>
      prev.some((i) => `${i.groupCode}:${i.code}` === key)
        ? prev.filter((i) => `${i.groupCode}:${i.code}` !== key)
        : [...prev, { code, groupCode, label }]
    );
  }

  function toggleEmployee(empId: string) {
    setSelectedEmployeeIds((prev) =>
      prev.includes(empId)
        ? prev.filter((id) => id !== empId)
        : [...prev, empId]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 3) {
      setError("Vui lòng nhập tên buổi / đợt đào tạo (tối thiểu 3 ký tự).");
      return;
    }
    if (selectedItems.length === 0) {
      setError("Vui lòng chọn ít nhất 1 tiêu chí năng lực để đào tạo & chấm điểm.");
      return;
    }
    if (selectedEmployeeIds.length === 0) {
      setError("Vui lòng chọn ít nhất 1 CD tham gia buổi đào tạo.");
      return;
    }

    const groupCounts: Record<string, number> = {};
    for (const it of selectedItems) {
      groupCounts[it.groupCode] = (groupCounts[it.groupCode] ?? 0) + 1;
    }
    let primaryGroup = "A";
    let bestCount = -1;
    for (const [g, count] of Object.entries(groupCounts)) {
      if (count > bestCount) {
        bestCount = count;
        primaryGroup = g;
      }
    }

    setBusy(true);
    try {
      const res = await fetch("/api/training/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: mode === "course" && courseId ? courseId : null,
          title: title.trim(),
          sessionDate,
          endDate: endDate || null,
          deliveryMethod,
          competencyGroupCode: primaryGroup,
          linkedMilestone: linkedMilestone || null,
          contentItems: selectedItems,
          employeeIds: selectedEmployeeIds,
          summaryNote: summaryNote.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        data?: TrainingSessionView;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "Không thể mở buổi đào tạo.");
        return;
      }
      onSessionCreated(json.data);
      onClose();
    } catch {
      setError("Không thể kết nối máy chủ khi mở buổi đào tạo.");
    } finally {
      setBusy(false);
    }
  }

  const normCritQuery = normalizeVietnamese(criteriaQuery);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mở buổi / đợt đào tạo mới"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={onClose}
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 bg-white w-full sm:max-w-4xl max-h-[95vh] sm:max-h-[92vh] rounded-t-3xl sm:rounded-2xl border border-[#e3e8e2] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#e3e8e2] bg-[#f7f8f5] flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4c3a]">
              Triển khai Đào tạo &amp; Bàn giao Thực địa
            </p>
            <h2 className="text-lg font-bold text-[#13221d] mt-0.5">
              Mở Buổi / Đợt Đào tạo mới
            </h2>
            <p className="text-xs text-[#54665f] mt-0.5">
              Chọn Chuyên đề chuẩn có sẵn (không tạo thêm khóa trùng) hoặc chọn
              nhanh tiêu chí để kèm thực địa ngắn ngày.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-xl hover:bg-stone-200/70 text-[#54665f] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-medium">
              {error}
            </div>
          )}

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMode("course");
                if (courseId) handleSelectCourse(courseId);
                else if (courses[0]) handleSelectCourse(courses[0].id);
              }}
              className={`rounded-2xl border p-3 text-left cursor-pointer transition ${
                mode === "course"
                  ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                  : "bg-white text-[#13221d] border-[#d6ddd5] hover:bg-[#f7f8f5]"
              }`}
            >
              <p className="font-bold flex items-center gap-1.5">
                <BookOpen className="w-4 h-4" />
                Theo Chuyên đề chuẩn
              </p>
              <p
                className={`text-[11px] mt-0.5 ${
                  mode === "course" ? "text-emerald-100/90" : "text-[#54665f]"
                }`}
              >
                Mở đợt/buổi lặp lại từ thư viện chuyên đề cố định
              </p>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("adhoc");
                setCourseId("");
                setLinkedMilestone("");
              }}
              className={`rounded-2xl border p-3 text-left cursor-pointer transition ${
                mode === "adhoc"
                  ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                  : "bg-white text-[#13221d] border-[#d6ddd5] hover:bg-[#f7f8f5]"
              }`}
            >
              <p className="font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                Kèm nhanh theo tiêu chí
              </p>
              <p
                className={`text-[11px] mt-0.5 ${
                  mode === "adhoc" ? "text-emerald-100/90" : "text-[#54665f]"
                }`}
              >
                Kèm thực địa ngắn ngày / bổ túc lỗi — không tạo khóa mới
              </p>
            </button>
          </div>

          {/* Section 1: Session Info */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              1. Thông tin Buổi / Đợt đào tạo
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {mode === "course" && (
                <div className="sm:col-span-12">
                  <label className="block font-semibold text-[#13221d] mb-1">
                    Chọn Chuyên đề chuẩn (*)
                  </label>
                  <select
                    value={courseId}
                    onChange={(e) => handleSelectCourse(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.code}] {c.title} ({c.trainingContentItems.length} tiêu chí)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="sm:col-span-6">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Tên buổi / đợt đào tạo (*)
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Đợt kèm Đọc Green & Xe điện — Tuần 52"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] text-xs"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Ngày bắt đầu (*)
                </label>
                <input
                  type="date"
                  required
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] font-mono"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Đến ngày (nếu là đợt nhiều ngày)
                </label>
                <input
                  type="date"
                  min={sessionDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] font-mono"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Hình thức đào tạo
                </label>
                <select
                  value={deliveryMethod}
                  onChange={(e) =>
                    setDeliveryMethod(
                      e.target.value as TrainingCourseDeliveryMethod
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] bg-white"
                >
                  <option value="on_field">Thực hành trên sân</option>
                  <option value="blended">Kết hợp lý thuyết &amp; sân</option>
                  <option value="classroom">Lý thuyết tại phòng</option>
                </select>
              </div>

              <div className="sm:col-span-8">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Ghi chú chung buổi học (tùy chọn)
                </label>
                <input
                  value={summaryNote}
                  onChange={(e) => setSummaryNote(e.target.value)}
                  placeholder="VD: Kèm ca sáng hố 1–9, tập trung tốc độ đọc line và cài phanh tay xe điện..."
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5]"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Criteria Taught */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a] flex items-center gap-1.5">
                <CheckSquare className="w-3.5 h-3.5" />
                2. Tiêu chí đào tạo &amp; sẽ chấm bậc 1–5 ({selectedItems.length} đã chọn)
              </h3>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-[#54665f] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={criteriaQuery}
                  onChange={(e) => setCriteriaQuery(e.target.value)}
                  placeholder="Lọc tiêu chí..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-[#d6ddd5] text-xs"
                />
              </div>
            </div>

            {selectedItems.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedItems.map((it) => (
                  <span
                    key={`${it.groupCode}:${it.code}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#e7f3ee] text-[#0f4c3a] border border-[#0f4c3a]/25 text-[11px] font-semibold"
                  >
                    <strong className="font-mono">
                      {formatCriterionDisplayCode(it.code)}
                    </strong>
                    <span className="max-w-[200px] truncate">{it.label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        toggleCriterion(it.groupCode, it.code, it.label)
                      }
                      className="ml-0.5 hover:text-red-700 cursor-pointer"
                      aria-label={`Bỏ ${it.code}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
              {competencyGroups.map((grp) => {
                const matching = grp.criteria.filter((c) => {
                  if (!normCritQuery) return true;
                  return normalizeVietnamese(`${c.code} ${c.name}`).includes(
                    normCritQuery
                  );
                });
                if (matching.length === 0) return null;
                return (
                  <div
                    key={grp.code}
                    className="rounded-xl border border-[#e3e8e2] bg-[#fbfcfb] overflow-hidden"
                  >
                    <div className="px-3 py-1.5 bg-[#f3f5f2] border-b border-[#e3e8e2] font-bold text-[11px] text-[#13221d]">
                      {formatCompetencyGroupLabel(grp.code)} — {grp.name}
                    </div>
                    <div className="divide-y divide-[#eef1ed]">
                      {matching.map((c) => {
                        const checked = selectedItemKeys.has(
                          `${grp.code}:${c.code}`
                        );
                        return (
                          <label
                            key={c.code}
                            className={`flex items-start gap-2 px-3 py-2 cursor-pointer ${
                              checked ? "bg-[#eef7f2]" : "hover:bg-white"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                toggleCriterion(grp.code, c.code, c.name)
                              }
                              className="w-3.5 h-3.5 mt-0.5 accent-[#0f4c3a]"
                            />
                            <span className="text-[11px] text-[#13221d]">
                              <strong className="font-mono text-[#0f4c3a] mr-1">
                                {formatCriterionDisplayCode(c.code)}
                              </strong>
                              {c.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section 3: Select Participants (with inline handover preview) */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                3. Chọn CD tham gia ({selectedEmployeeIds.length} đã chọn)
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#54665f] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={caddieQuery}
                    onChange={(e) => setCaddieQuery(e.target.value)}
                    placeholder="Tìm mã CD hoặc tên..."
                    className="pl-8 pr-2.5 py-1.5 rounded-xl border border-[#d6ddd5] text-xs w-44"
                  />
                </div>
                <select
                  value={caddieTeamFilter}
                  onChange={(e) => setCaddieTeamFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-[#d6ddd5] bg-white text-xs"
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
                  onClick={() => setOnlyHandoverCaddies((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                    onlyHandoverCaddies
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-amber-50 text-amber-900 border-amber-200"
                  }`}
                >
                  Cần kèm tiếp
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
              {filteredCaddies.slice(0, 80).map((emp) => {
                const checked = selectedEmpSet.has(emp.id);
                const latest = latestReportByEmployeeId[emp.id];
                const needsHandover =
                  latest &&
                  (latest.followUpStatus !== "passed" ||
                    latest.criterionScores.some(
                      (cs) => cs.score !== null && cs.score <= 2
                    ));
                return (
                  <label
                    key={emp.id}
                    className={`rounded-xl border p-2.5 cursor-pointer transition flex flex-col gap-1 ${
                      checked
                        ? "bg-[#eef7f2] border-[#0f4c3a]"
                        : "bg-white border-[#e3e8e2] hover:bg-[#f7f8f5]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEmployee(emp.id)}
                        className="w-4 h-4 accent-[#0f4c3a] shrink-0"
                      />
                      <CdCodeBadge code={emp.cdCode} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#13221d] truncate">
                          {emp.fullName}
                        </p>
                        <p className="text-[10px] text-[#54665f]">
                          {emp.teamCode || "—"}
                        </p>
                      </div>
                      {needsHandover && (
                        <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          Kèm tiếp
                        </span>
                      )}
                    </div>
                    {needsHandover && latest && (
                      <p className="text-[10px] text-amber-950 bg-amber-50/90 border border-amber-200 rounded-lg px-2 py-1 line-clamp-2">
                        <strong>
                          Buổi trước ({formatDateVi(latest.sessionDate)} ·{" "}
                          {latest.overallScore?.toFixed(1) ?? "—"}/5):
                        </strong>{" "}
                        {latest.improvementNotes || "Cần theo dõi thêm."}
                      </p>
                    )}
                  </label>
                );
              })}
              {filteredCaddies.length === 0 && (
                <p className="text-xs text-[#54665f] col-span-full text-center py-6">
                  Không tìm thấy CD phù hợp bộ lọc.
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-[#e3e8e2] bg-[#f7f8f5] flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#54665f]">
            Đã chọn{" "}
            <strong className="text-[#0f4c3a]">{selectedItems.length}</strong>{" "}
            tiêu chí ·{" "}
            <strong className="text-[#0f4c3a]">
              {selectedEmployeeIds.length}
            </strong>{" "}
            CD tham gia
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
            >
              {busy ? "Đang tạo..." : "Mở buổi đào tạo"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
