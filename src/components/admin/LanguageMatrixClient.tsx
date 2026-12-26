"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Globe2, Pencil, Search, X } from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  CORE_LANGUAGES,
  CORE_LANGUAGE_LEVELS,
  applyFourLanguageLevels,
  buildLanguageMatrixSummary,
  getCoreLanguageLevel,
  type CoreLanguageCode,
} from "@/lib/hr/ops-insights";
import { getCdNameSearchRank, sortCdCodeAsc } from "@/lib/utils";
import type { EmployeeViewModel, Team } from "@/types/domain";

interface Props {
  initialEmployees: EmployeeViewModel[];
  teams: Team[];
}

function levelBadgeClass(level: string): string {
  const l = level.toLowerCase();
  if (!l) return "text-stone-300";
  if (l.includes("thành thạo")) {
    return "bg-[#e5f4df] text-[#08634e] border border-[#b7dfc8] font-bold";
  }
  if (l.includes("khá") || l.includes("tốt")) {
    return "bg-sky-50 text-sky-800 border border-sky-200 font-semibold";
  }
  if (l.includes("giao tiếp")) {
    return "bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold";
  }
  return "bg-amber-50 text-amber-800 border border-amber-200 font-medium";
}

export function LanguageMatrixClient({ initialEmployees, teams }: Props) {
  const router = useRouter();
  const [employees, setEmployees] = useState<EmployeeViewModel[]>(initialEmployees);
  const [activeLang, setActiveLang] = useState<CoreLanguageCode | "all">("all");
  const [onlyWithAnyLang, setOnlyWithAnyLang] = useState<boolean>(false);
  const [teamId, setTeamId] = useState<string>("");
  const [search, setSearch] = useState<string>("");

  // Quick edit modal
  const [editTarget, setEditTarget] = useState<EmployeeViewModel | null>(null);
  const [editLevels, setEditLevels] = useState<Record<CoreLanguageCode, string>>({
    en: "",
    zh: "",
    ko: "",
    ja: "",
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const summary = useMemo(() => buildLanguageMatrixSummary(employees), [employees]);

  const filtered = useMemo(() => {
    const trimmed = search.trim();
    const matched: Array<{ emp: EmployeeViewModel; rank: number }> = [];
    for (const emp of employees) {
      if (emp.employmentStatus === "resigned") continue;
      if (teamId && emp.teamId !== teamId) continue;
      if (activeLang !== "all") {
        if (!getCoreLanguageLevel(emp.languages, activeLang)) continue;
      } else if (onlyWithAnyLang) {
        const hasAny = CORE_LANGUAGES.some((l) =>
          Boolean(getCoreLanguageLevel(emp.languages, l.code))
        );
        if (!hasAny) continue;
      }
      const rank = trimmed
        ? getCdNameSearchRank(
            { cdCode: emp.cdCode, fullName: emp.fullName },
            trimmed
          )
        : 0;
      if (rank === null) continue;
      matched.push({ emp, rank });
    }
    if (trimmed) {
      matched.sort(
        (a, b) => a.rank - b.rank || sortCdCodeAsc(a.emp.cdCode, b.emp.cdCode)
      );
    }
    return matched.map(({ emp }) => emp);
  }, [activeLang, employees, onlyWithAnyLang, search, teamId]);

  function openEdit(emp: EmployeeViewModel) {
    setEditTarget(emp);
    setEditLevels({
      en: getCoreLanguageLevel(emp.languages, "en"),
      zh: getCoreLanguageLevel(emp.languages, "zh"),
      ko: getCoreLanguageLevel(emp.languages, "ko"),
      ja: getCoreLanguageLevel(emp.languages, "ja"),
    });
  }

  async function handleSaveLevels(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextLanguages = applyFourLanguageLevels(editTarget.languages, editLevels);
      const res = await fetch(`/api/employees/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          languages: nextLanguages,
          changeReason: "Cập nhật trình độ Ngoại ngữ 4 thứ tiếng (Anh/Trung/Hàn/Nhật)",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Không thể cập nhật ngoại ngữ");
      }
      setEmployees((prev) =>
        prev.map((emp) =>
          emp.id === editTarget.id ? { ...emp, languages: nextLanguages } : emp
        )
      );
      setEditTarget(null);
      setFeedback({
        type: "ok",
        text: `Đã cập nhật trình độ ngoại ngữ cho ${editTarget.fullName}.`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Cập nhật thất bại",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 4 Language Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {summary.byLanguage.map((lang) => {
          const isSelected = activeLang === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() =>
                setActiveLang((prev) => (prev === lang.code ? "all" : lang.code))
              }
              className={`rounded-2xl border p-4 text-left transition shadow-2xs ${
                isSelected
                  ? "bg-[#08634e] text-white border-[#08634e]"
                  : "bg-white text-[#15342d] border-[#dce9e1] hover:border-[#08634e]/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded-lg font-mono ${
                    isSelected
                      ? "bg-white/20 text-[#f6e2b3]"
                      : "bg-[#e5f4df] text-[#08634e]"
                  }`}
                >
                  {lang.flagLabel}
                </span>
                <Globe2
                  className={`w-4 h-4 ${
                    isSelected ? "text-[#f6e2b3]" : "text-[#08634e]"
                  }`}
                />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono mt-2.5">
                {lang.total}
              </p>
              <p className="text-xs sm:text-sm font-semibold mt-0.5">
                {lang.label}
              </p>
              <p
                className={`text-[11px] mt-0.5 ${
                  isSelected ? "text-emerald-100" : "text-[#536d64]"
                }`}
              >
                Giao tiếp tốt trở lên: <strong>{lang.fluentOrGood}</strong>
              </p>
            </button>
          );
        })}
      </section>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter & Matrix Table */}
      <section className="bg-white rounded-2xl border border-[#dce9e1] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#e8f0eb] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs sm:text-sm font-bold text-[#15342d]">
              Danh sách nhân sự ({filtered.length} / {summary.totalActiveCaddies} đang làm việc ·{" "}
              <span className="text-[#08634e]">{summary.bilingualCount} người có ngoại ngữ</span>)
            </p>
            <div className="flex items-center gap-3 text-xs text-[#536d64]">
              {activeLang !== "all" && (
                <button
                  type="button"
                  onClick={() => setActiveLang("all")}
                  className="font-semibold text-[#08634e] hover:underline"
                >
                  Bỏ lọc ngôn ngữ
                </button>
              )}
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyWithAnyLang}
                  onChange={(e) => setOnlyWithAnyLang(e.target.checked)}
                  className="rounded border-[#cfe5d8]"
                />
                Chỉ hiện người có ngoại ngữ
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-7 relative">
              <Search className="w-4 h-4 text-[#536d64] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo Số CD hoặc Họ tên..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-xs sm:text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>
            <div className="sm:col-span-5">
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-xs sm:text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
              >
                <option value="">Tất cả tổ trong phạm vi</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#e8f0eb]">
          {filtered.map((emp) => (
            <div key={emp.id} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/admin/employees/${emp.id}`}
                  className="flex items-center gap-2 min-w-0"
                >
                  <CdCodeBadge
                    code={emp.cdCode}
                    fallbackLabel={emp.employeeCode}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#15342d] truncate">
                      {emp.fullName}
                    </p>
                    <p className="text-[11px] text-[#536d64]">
                      {emp.teamName || "Chưa gán tổ"}
                    </p>
                  </div>
                </Link>
                {emp.canEdit && (
                  <button
                    type="button"
                    onClick={() => openEdit(emp)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#cfe5d8] text-xs font-semibold text-[#08634e]"
                  >
                    <Pencil className="w-3 h-3" /> Sửa
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {CORE_LANGUAGES.map((lang) => {
                  const lvl = getCoreLanguageLevel(emp.languages, lang.code);
                  return (
                    <div
                      key={lang.code}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#f8fbf9] border border-[#e8f0eb]"
                    >
                      <span className="font-semibold text-[#536d64]">
                        {lang.shortLabel}:
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] ${
                          lvl ? levelBadgeClass(lvl) : "text-stone-400"
                        }`}
                      >
                        {lvl || "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Matrix Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f0f7f2] text-left font-semibold text-[#31594c] border-b border-[#dce9e1]">
                <th className="px-4 py-3">CD / Họ và tên</th>
                <th className="px-3 py-3">Tổ</th>
                {CORE_LANGUAGES.map((l) => (
                  <th key={l.code} className="px-3 py-3 text-center">
                    {l.label}
                  </th>
                ))}
                <th className="px-4 py-3 text-right">Cập nhật</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e8f0eb]">
              {filtered.map((emp) => (
                <tr key={emp.id} className="hover:bg-[#f6fbf8]">
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/admin/employees/${emp.id}`}
                      className="flex items-center gap-2 hover:text-[#08634e]"
                    >
                      <CdCodeBadge
                        code={emp.cdCode}
                        fallbackLabel={emp.employeeCode}
                        size="sm"
                      />
                      <span className="font-semibold text-[#15342d]">
                        {emp.fullName}
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[#536d64]">
                    {emp.teamCode || "—"}
                  </td>
                  {CORE_LANGUAGES.map((lang) => {
                    const lvl = getCoreLanguageLevel(emp.languages, lang.code);
                    return (
                      <td key={lang.code} className="px-3 py-2.5 text-center">
                        {lvl ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] ${levelBadgeClass(
                              lvl
                            )}`}
                          >
                            {lvl}
                          </span>
                        ) : (
                          <span className="text-stone-300">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-4 py-2.5 text-right">
                    {emp.canEdit ? (
                      <button
                        type="button"
                        onClick={() => openEdit(emp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#cfe5d8] text-[#08634e] font-semibold hover:bg-[#edf8f2]"
                      >
                        <Pencil className="w-3 h-3" /> Sửa
                      </button>
                    ) : (
                      <span className="text-stone-300">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quick Edit 4-Language Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLevels}
            className="bg-white rounded-2xl border border-[#dce9e1] max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#15342d]">
                  Cập nhật Ngoại ngữ 4 thứ tiếng
                </h3>
                <p className="text-xs text-[#536d64] mt-0.5">
                  CD {editTarget.cdCode ?? editTarget.employeeCode} · {editTarget.fullName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CORE_LANGUAGES.map((lang) => (
                <div key={lang.code} className="space-y-1">
                  <label className="block text-xs font-semibold text-[#15342d]">
                    {lang.label}
                  </label>
                  <select
                    value={editLevels[lang.code]}
                    onChange={(e) =>
                      setEditLevels((prev) => ({
                        ...prev,
                        [lang.code]: e.target.value,
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-xs sm:text-sm"
                  >
                    <option value="">Chưa có</option>
                    {CORE_LANGUAGE_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#dce9e1] text-xs font-semibold text-[#536d64]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#08634e] text-white text-xs font-bold hover:bg-[#0f4c3a] disabled:opacity-60"
              >
                {saving ? "Đang lưu..." : "Lưu ngoại ngữ"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
