"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, Cake, Search } from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import type { BirthdaysYearOverview } from "@/lib/hr/ops-insights";
import { formatDateVi, getCdNameSearchRank, getInitials, sortCdCodeAsc } from "@/lib/utils";
import type { Team } from "@/types/domain";

interface Props {
  overview: BirthdaysYearOverview;
  teams: Team[];
}

export function BirthdaysYearClient({ overview, teams }: Props) {
  const [selectedMonth, setSelectedMonth] = useState<number>(overview.currentMonth);
  const [teamId, setTeamId] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [showMissing, setShowMissing] = useState<boolean>(false);

  const monthItems = useMemo(() => {
    const raw = overview.byMonth[selectedMonth] ?? [];
    const trimmed = search.trim();
    const matched: Array<{ item: (typeof raw)[number]; rank: number }> = [];
    for (const item of raw) {
      if (teamId && item.teamId !== teamId) continue;
      const rank = trimmed
        ? getCdNameSearchRank(
            { cdCode: item.cdCode, fullName: item.fullName },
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
  }, [overview.byMonth, search, selectedMonth, teamId]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 12 Month Pills */}
      <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#15342d]">
            Chọn tháng trong năm {overview.currentYear} (Đã có ngày sinh:{" "}
            <span className="font-mono text-[#08634e]">{overview.totalWithDob}</span>{" "}
            · Thiếu ngày sinh:{" "}
            <span className="font-mono text-amber-700">{overview.missingDobCount}</span>)
          </p>
          {overview.missingDobCount > 0 && (
            <button
              type="button"
              onClick={() => setShowMissing((v) => !v)}
              className="text-xs font-semibold text-amber-800 hover:underline"
            >
              {showMissing
                ? "Ẩn danh sách thiếu ngày sinh"
                : `Xem ${overview.missingDobCount} hồ sơ thiếu ngày sinh`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">
          {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => {
            const count = (overview.byMonth[m] ?? []).length;
            const isSelected = selectedMonth === m;
            const isCurrent = m === overview.currentMonth;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMonth(m)}
                className={`rounded-xl border px-2 py-2.5 text-center transition ${
                  isSelected
                    ? "bg-[#08634e] text-white border-[#08634e] shadow-2xs"
                    : isCurrent
                      ? "bg-[#edf8f2] text-[#08634e] border-[#08634e]/40 hover:bg-[#dff2e7]"
                      : "bg-[#f8fbf9] text-[#15342d] border-[#dce9e1] hover:bg-[#eef6f1]"
                }`}
              >
                <p className="text-xs font-bold">Tháng {m}</p>
                <p
                  className={`text-[11px] font-mono mt-0.5 ${
                    isSelected ? "text-[#f6e2b3] font-bold" : "text-[#536d64]"
                  }`}
                >
                  {count} người
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search & Team Filter */}
      <section className="bg-white rounded-2xl border border-[#dce9e1] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#e8f0eb] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h2 className="text-sm sm:text-base font-bold text-[#15342d] flex items-center gap-2">
            <Cake className="w-4.5 h-4.5 text-rose-600" />
            Sinh nhật Tháng {selectedMonth} ({monthItems.length} người)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full sm:w-auto sm:min-w-[380px]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#536d64] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm số CD hoặc tên..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-xs text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-xs text-[#15342d] focus:outline-none focus:border-[#08634e]"
            >
              <option value="">Tất cả tổ</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {monthItems.length === 0 ? (
          <div className="p-8 text-center text-xs sm:text-sm text-[#536d64]">
            Không có nhân sự nào có sinh nhật trong Tháng {selectedMonth} khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
            {monthItems.map((b) => (
              <Link
                key={b.employeeId}
                href={`/admin/employees/${b.employeeId}`}
                className={`p-3.5 rounded-xl border transition flex items-center justify-between gap-3 ${
                  b.isToday
                    ? "border-rose-300 bg-rose-50/70 hover:bg-rose-50"
                    : "border-[#dce9e1] bg-[#f8fbf9] hover:bg-[#eef6f1]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {b.avatarUrl ? (
                    <img
                      src={b.avatarUrl}
                      alt={b.fullName}
                      className="w-11 h-11 rounded-xl object-cover border border-[#cfe5d8] shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-[#08634e] text-[#f6e2b3] font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(b.fullName)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <CdCodeBadge
                        code={b.cdCode}
                        fallbackLabel={b.employeeCode}
                        size="sm"
                      />
                      {b.isToday && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-600 text-white">
                          Hôm nay 🎂
                        </span>
                      )}
                    </div>
                    <p className="font-bold text-xs sm:text-sm text-[#15342d] truncate mt-1">
                      {b.fullName}
                    </p>
                    <p className="text-[11px] text-[#536d64] truncate">
                      {b.teamName || "Chưa gán tổ"} · {b.positionName}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-sm font-mono font-bold text-[#15342d]">
                    {String(b.day).padStart(2, "0")}/
                    {String(b.month).padStart(2, "0")}
                  </p>
                  <p className="text-[10px] font-mono text-[#536d64]">
                    {formatDateVi(b.dateOfBirth)}
                  </p>
                  {b.turningAge > 0 && (
                    <p className="text-[10px] font-semibold text-[#08634e] mt-0.5">
                      {b.turningAge} tuổi
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Missing DOB Drawer */}
      {showMissing && overview.missingDobEmployees.length > 0 && (
        <section className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-900">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <h3 className="text-xs sm:text-sm font-bold">
              Hồ sơ chưa cập nhật ngày tháng năm sinh ({overview.missingDobEmployees.length})
            </h3>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
            {overview.missingDobEmployees.map((emp) => (
              <Link
                key={emp.employeeId}
                href={`/admin/employees/${emp.employeeId}`}
                className="flex items-center gap-2 p-2 rounded-xl bg-white border border-amber-200/70 hover:bg-amber-50 text-xs"
              >
                <CdCodeBadge
                  code={emp.cdCode}
                  fallbackLabel={emp.employeeCode}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[#15342d] truncate">
                    {emp.fullName}
                  </p>
                  <p className="text-[10px] text-[#536d64] truncate">
                    {emp.teamName || "Chưa gán tổ"}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
