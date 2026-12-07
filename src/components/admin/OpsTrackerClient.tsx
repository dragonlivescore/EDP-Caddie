"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Gavel,
  Handshake,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { COMMON_VIOLATION_SUGGESTIONS } from "@/lib/data/seed-200";
import {
  cn,
  formatDateVi,
  formatMonthLabelVi,
  formatPenaltyDays,
  getCurrentMonthKey,
  getMonthDateRange,
  getTodayIsoLocal,
  matchesCdCodeExact,
  normalizeCdCode,
  normalizeVietnamese,
} from "@/lib/utils";
import type {
  EmployeeViewModel,
  OpsStatisticsResult,
  PenaltyMode,
  PenaltyRecordView,
  Team,
} from "@/types/domain";

type PeriodMode = "month" | "custom";
type ViewTab = "summary" | "penalties" | "attendance";
type QuickActionType = "leave" | "shift_swap" | "penalty";

function shiftMonth(monthKey: string, delta: number): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  const y = m ? Number(m[1]) : new Date().getFullYear();
  const mo = m ? Number(m[2]) : new Date().getMonth() + 1;
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function OpsTrackerClient({
  initialStats,
  initialMonth,
  caddies,
  teams,
  canWrite,
}: {
  initialStats: OpsStatisticsResult;
  initialMonth: string;
  caddies: EmployeeViewModel[];
  teams: Team[];
  canWrite: boolean;
}) {
  const [stats, setStats] = useState<OpsStatisticsResult>(initialStats);
  const [loading, setLoading] = useState(false);
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);
  const [fromDate, setFromDate] = useState(initialStats.fromDate);
  const [toDate, setToDate] = useState(initialStats.toDate);
  const [teamFilter, setTeamFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [onlyWithActivity, setOnlyWithActivity] = useState(false);
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [viewTab, setViewTab] = useState<ViewTab>("summary");
  const [attendanceSubFilter, setAttendanceSubFilter] = useState<
    "all" | "leave" | "shift_swap"
  >("all");
  const [sortKey, setSortKey] = useState<
    "cd" | "penaltyDays" | "penaltyCount" | "leaveCount" | "shiftSwapCount"
  >("cd");

  // Toast message
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Quick Mark Modal (Mobile-First 3-Tap Workflow)
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickType, setQuickType] = useState<QuickActionType>("leave");
  const [quickCdSearch, setQuickCdSearch] = useState("");
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [actionDate, setActionDate] = useState(getTodayIsoLocal());
  const [violationContent, setViolationContent] = useState("");
  const [penaltyMode, setPenaltyMode] = useState<PenaltyMode>("days");
  const [penaltyDays, setPenaltyDays] = useState<string>("1");
  const [customHandling, setCustomHandling] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [partnerSearch, setPartnerSearch] = useState("");
  const [partnerEmpId, setPartnerEmpId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  // Supplement Penalty Modal
  const [suppTarget, setSuppTarget] = useState<PenaltyRecordView | null>(null);
  const [suppMode, setSuppMode] = useState<PenaltyMode>("days");
  const [suppDays, setSuppDays] = useState("1");
  const [suppCustom, setSuppCustom] = useState("");
  const [suppReason, setSuppReason] = useState("");

  // Soft Void Modal
  const [voidTarget, setVoidTarget] = useState<{
    kind: "penalty" | "attendance";
    recordId: string;
    label: string;
  } | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const squadTeams = useMemo(
    () => teams.filter((t) => t.teamType === "caddie_squad"),
    [teams]
  );

  const writableCaddies = useMemo(
    () => caddies.filter((c) => Boolean(c.cdCode) && c.canRecordOps),
    [caddies]
  );

  const fetchStats = useCallback(
    async (opts: {
      mode: PeriodMode;
      month: string;
      from: string;
      to: string;
      team: string;
    }) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (opts.mode === "month") {
          qs.set("month", opts.month);
        } else {
          qs.set("fromDate", opts.from);
          qs.set("toDate", opts.to);
        }
        if (opts.team !== "all") qs.set("teamId", opts.team);

        const res = await fetch(`/api/ops/stats?${qs.toString()}`);
        const json = (await res.json()) as {
          data?: OpsStatisticsResult;
          error?: string;
        };
        if (res.ok && json.data) {
          setStats(json.data);
          setFromDate(json.data.fromDate);
          setToDate(json.data.toDate);
        } else if (json.error) {
          setToast({ type: "err", text: json.error });
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const refreshCurrent = useCallback(() => {
    void fetchStats({
      mode: periodMode,
      month: selectedMonth,
      from: fromDate,
      to: toDate,
      team: teamFilter,
    });
  }, [fetchStats, periodMode, selectedMonth, fromDate, toDate, teamFilter]);

  function handleMonthChange(nextMonth: string) {
    setPeriodMode("month");
    setSelectedMonth(nextMonth);
    const range = getMonthDateRange(nextMonth);
    setFromDate(range.fromDate);
    setToDate(range.toDate);
    void fetchStats({
      mode: "month",
      month: nextMonth,
      from: range.fromDate,
      to: range.toDate,
      team: teamFilter,
    });
  }

  function applyPreset(
    preset: "this_month" | "last_month" | "quarter" | "six_months" | "year"
  ) {
    const curMonth = getCurrentMonthKey();
    if (preset === "this_month") {
      handleMonthChange(curMonth);
      return;
    }
    if (preset === "last_month") {
      handleMonthChange(shiftMonth(curMonth, -1));
      return;
    }
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    let f = "";
    let t = "";
    if (preset === "quarter") {
      const qStartMonth = Math.floor((m - 1) / 3) * 3 + 1;
      f = `${y}-${String(qStartMonth).padStart(2, "0")}-01`;
      const endRange = getMonthDateRange(curMonth);
      t = endRange.toDate;
    } else if (preset === "six_months") {
      const startKey = shiftMonth(curMonth, -5);
      f = getMonthDateRange(startKey).fromDate;
      t = getMonthDateRange(curMonth).toDate;
    } else {
      f = `${y}-01-01`;
      t = `${y}-12-31`;
    }
    setPeriodMode("custom");
    setFromDate(f);
    setToDate(t);
    void fetchStats({
      mode: "custom",
      month: selectedMonth,
      from: f,
      to: t,
      team: teamFilter,
    });
  }

  function handleTeamChange(nextTeam: string) {
    setTeamFilter(nextTeam);
    void fetchStats({
      mode: periodMode,
      month: selectedMonth,
      from: fromDate,
      to: toDate,
      team: nextTeam,
    });
  }

  function openQuickModal(type: QuickActionType, preselectEmpId?: string) {
    setQuickType(type);
    setActionDate(getTodayIsoLocal());
    setViolationContent("");
    setPenaltyMode("days");
    setPenaltyDays("1");
    setCustomHandling("");
    setActionNote("");
    setPartnerSearch("");
    setPartnerEmpId("");
    if (preselectEmpId) {
      setSelectedEmpId(preselectEmpId);
      const found = writableCaddies.find((c) => c.id === preselectEmpId);
      setQuickCdSearch(found?.cdCode || "");
    } else {
      setSelectedEmpId("");
      setQuickCdSearch("");
    }
    setQuickOpen(true);
  }

  // Lọc nhanh CD theo Mã số CD (ưu tiên khớp đúng Mã số CD lên đầu!)
  const quickCdMatches = useMemo(() => {
    const raw = quickCdSearch.trim();
    if (!raw) return writableCaddies.slice(0, 12);
    const norm = normalizeVietnamese(raw);
    const normCd = normalizeCdCode(raw);
    return writableCaddies
      .filter((c) => {
        if (normCd && c.cdCode === normCd) return true;
        const hay = `${c.cdCode || ""} ${c.fullNameNormalized}`.toLowerCase();
        return hay.includes(norm);
      })
      .sort((a, b) => {
        const ae = matchesCdCodeExact(a.cdCode, raw) ? 0 : 1;
        const be = matchesCdCodeExact(b.cdCode, raw) ? 0 : 1;
        return ae - be;
      })
      .slice(0, 12);
  }, [writableCaddies, quickCdSearch]);

  const partnerMatches = useMemo(() => {
    const raw = partnerSearch.trim();
    if (!raw) return [];
    const norm = normalizeVietnamese(raw);
    const normCd = normalizeCdCode(raw);
    return caddies
      .filter((c) => Boolean(c.cdCode) && c.id !== selectedEmpId)
      .filter((c) => {
        if (normCd && c.cdCode === normCd) return true;
        return `${c.cdCode || ""} ${c.fullNameNormalized}`
          .toLowerCase()
          .includes(norm);
      })
      .slice(0, 8);
  }, [caddies, partnerSearch, selectedEmpId]);

  const selectedEmp = useMemo(
    () => writableCaddies.find((c) => c.id === selectedEmpId) ?? null,
    [writableCaddies, selectedEmpId]
  );

  const selectedPartner = useMemo(
    () => caddies.find((c) => c.id === partnerEmpId) ?? null,
    [caddies, partnerEmpId]
  );

  async function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEmpId) {
      setToast({ type: "err", text: "Vui lòng chọn Mã số CD trước." });
      return;
    }
    setSubmitting(true);
    setToast(null);
    try {
      if (quickType === "penalty") {
        const res = await fetch("/api/ops/penalties", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeId: selectedEmpId,
            incidentDate: actionDate,
            violationContent,
            penaltyMode,
            penaltyDays: penaltyMode === "custom" ? Number(penaltyDays || 0) : Number(penaltyDays),
            customHandling: penaltyMode === "custom" ? customHandling : null,
            notes: actionNote || null,
          }),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) {
          setToast({ type: "err", text: json.error || "Không thể ghi nhận phạt." });
          return;
        }
        setToast({
          type: "ok",
          text:
            penaltyMode === "custom"
              ? `Đã ghi nhận phạt cho CD ${selectedEmp?.cdCode ?? ""} (${customHandling}).`
              : `Đã ghi nhận phạt cho CD ${selectedEmp?.cdCode ?? ""} (${penaltyDays} ngày).`,
        });
      } else {
        const res = await fetch("/api/ops/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeId: selectedEmpId,
            markType: quickType,
            markDate: actionDate,
            swapPartnerEmployeeId:
              quickType === "shift_swap" ? partnerEmpId || null : null,
            note: actionNote || null,
          }),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) {
          setToast({ type: "err", text: json.error || "Không thể đánh dấu." });
          return;
        }
        setToast({
          type: "ok",
          text:
            quickType === "leave"
              ? `Đã đánh dấu Xin nghỉ cho CD ${selectedEmp?.cdCode ?? ""} ngày ${formatDateVi(actionDate)}.`
              : `Đã đánh dấu Xin đổi ca cho CD ${selectedEmp?.cdCode ?? ""}${selectedPartner?.cdCode ? ` (hỗ trợ: CD ${selectedPartner.cdCode})` : ""} ngày ${formatDateVi(actionDate)}.`,
        });
      }
      setQuickOpen(false);
      refreshCurrent();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmSupplement(e: React.FormEvent) {
    e.preventDefault();
    if (!suppTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/ops/penalties/${suppTarget.id}/supplement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplementMode: suppMode,
          additionalPenaltyDays: suppMode === "days" ? Number(suppDays) : Number(suppDays || 0),
          customHandling: suppMode === "custom" ? suppCustom : null,
          reason: suppReason,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setToast({ type: "err", text: json.error || "Không thể bổ sung xử lý." });
        return;
      }
      setSuppTarget(null);
      setSuppCustom("");
      setSuppReason("");
      setToast({
        type: "ok",
        text: "Đã bổ sung xử lý phạt vào phiếu và lưu Audit Log.",
      });
      refreshCurrent();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/ops/void", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: voidTarget.kind,
          recordId: voidTarget.recordId,
          reason: voidReason,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setToast({ type: "err", text: json.error || "Hủy bản ghi thất bại." });
        return;
      }
      setToast({
        type: "ok",
        text: "Đã hủy bản ghi nhập nhầm và lưu Audit Log.",
      });
      setVoidTarget(null);
      setVoidReason("");
      refreshCurrent();
    } finally {
      setSubmitting(false);
    }
  }

  // Filtered & sorted per-CD summary
  const filteredSummary = useMemo(() => {
    const raw = search.trim();
    const norm = raw ? normalizeVietnamese(raw) : "";
    const normCd = raw ? normalizeCdCode(raw) : null;

    return stats.byCaddie
      .filter((c) => {
        if (
          onlyWithActivity &&
          c.penaltyCount === 0 &&
          c.leaveCount === 0 &&
          c.shiftSwapCount === 0 &&
          c.swapSupportCount === 0
        ) {
          return false;
        }
        if (onlyAlerts && !c.hasAlert) return false;
        if (norm) {
          if (normCd && c.cdCode === normCd) return true;
          const hay = `${c.cdCode || ""} ${normalizeVietnamese(c.fullName)} ${c.teamName || ""}`.toLowerCase();
          if (!hay.includes(norm)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (raw) {
          const ae = matchesCdCodeExact(a.cdCode, raw) ? 0 : 1;
          const be = matchesCdCodeExact(b.cdCode, raw) ? 0 : 1;
          if (ae !== be) return ae - be;
        }
        if (sortKey === "penaltyDays") {
          return (
            b.totalPenaltyDays - a.totalPenaltyDays ||
            b.penaltyCount - a.penaltyCount
          );
        }
        if (sortKey === "penaltyCount") {
          return (
            b.penaltyCount - a.penaltyCount ||
            b.totalPenaltyDays - a.totalPenaltyDays
          );
        }
        if (sortKey === "leaveCount") {
          return b.leaveCount - a.leaveCount;
        }
        if (sortKey === "shiftSwapCount") {
          return b.shiftSwapCount - a.shiftSwapCount;
        }
        return 0; // already sorted by cdCode asc
      });
  }, [stats.byCaddie, search, onlyWithActivity, onlyAlerts, sortKey]);

  // Filtered Penalties list
  const filteredPenalties = useMemo(() => {
    const raw = search.trim();
    const norm = raw ? normalizeVietnamese(raw) : "";
    const normCd = raw ? normalizeCdCode(raw) : null;
    return stats.penalties
      .filter((p) => {
        if (!norm) return true;
        const hay = `${p.employeeCdCode || ""} ${normalizeVietnamese(p.employeeName)} ${normalizeVietnamese(p.violationContent)} ${normalizeVietnamese(p.customHandling || "")}`.toLowerCase();
        return Boolean(normCd && p.employeeCdCode === normCd) || hay.includes(norm);
      })
      .sort(
        (a, b) =>
          b.incidentDate.localeCompare(a.incidentDate) ||
          b.createdAt.localeCompare(a.createdAt)
      );
  }, [stats.penalties, search]);

  // Filtered Leave & Shift-Swap list (Tiêu chí phụ)
  const filteredAttendance = useMemo(() => {
    const raw = search.trim();
    const norm = raw ? normalizeVietnamese(raw) : "";
    const normCd = raw ? normalizeCdCode(raw) : null;
    return stats.attendanceMarks
      .filter((m) => {
        if (attendanceSubFilter !== "all" && m.markType !== attendanceSubFilter) {
          return false;
        }
        if (!norm) return true;
        const hay = `${m.employeeCdCode || ""} ${normalizeVietnamese(m.employeeName)} ${m.swapPartnerCdCode || ""} ${normalizeVietnamese(m.note || "")}`.toLowerCase();
        return (
          Boolean(normCd && (m.employeeCdCode === normCd || m.swapPartnerCdCode === normCd)) ||
          hay.includes(norm)
        );
      })
      .sort(
        (a, b) =>
          b.markDate.localeCompare(a.markDate) || b.createdAt.localeCompare(a.createdAt)
      );
  }, [stats.attendanceMarks, attendanceSubFilter, search]);

  const exportUrl = useMemo(() => {
    const qs = new URLSearchParams();
    if (periodMode === "month") qs.set("month", selectedMonth);
    else {
      qs.set("fromDate", fromDate);
      qs.set("toDate", toDate);
    }
    if (teamFilter !== "all") qs.set("teamId", teamFilter);
    return `/api/ops/export?${qs.toString()}`;
  }, [periodMode, selectedMonth, fromDate, toDate, teamFilter]);

  const maxTrendValue = useMemo(() => {
    const vals = stats.monthlyTrend.map(
      (p) => p.penaltyCount + p.leaveCount + p.shiftSwapCount
    );
    return Math.max(1, ...vals);
  }, [stats.monthlyTrend]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Toast Notification */}
      {toast && (
        <div
          className={cn(
            "p-3.5 rounded-2xl text-xs sm:text-sm border flex items-center justify-between gap-2 shadow-xs",
            toast.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          )}
        >
          <div className="flex items-center gap-2">
            {toast.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium">{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* QUICK ACTION BAR (Mobile-First 1-tap buttons cho Tổ trưởng / Assistant / CD Master / GOM) */}
      {canWrite && (
        <div className="bg-gradient-to-r from-[#092c22] to-[#0f4c3a] text-white rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#e7cf96]">
                Đánh dấu nhanh thực địa · Không cần duyệt đơn
              </p>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-0.5">
                Tổ trưởng &amp; Assistant đánh dấu trực tiếp ngày xin nghỉ / đổi ca và ghi nhận lỗi phạt (theo số ngày bị phạt) để tổng hợp cuối tháng / cuối năm.
              </p>
            </div>
            <div className="grid grid-cols-3 sm:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openQuickModal("leave")}
                className="flex items-center justify-center gap-1.5 px-3 py-3 sm:py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs sm:text-sm font-semibold cursor-pointer active:scale-[0.98] transition"
              >
                <CalendarOff className="w-4 h-4 text-[#e7cf96] shrink-0" />
                <span>Xin nghỉ</span>
              </button>
              <button
                type="button"
                onClick={() => openQuickModal("shift_swap")}
                className="flex items-center justify-center gap-1.5 px-3 py-3 sm:py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs sm:text-sm font-semibold cursor-pointer active:scale-[0.98] transition"
              >
                <ArrowLeftRight className="w-4 h-4 text-[#e7cf96] shrink-0" />
                <span>Đổi ca</span>
              </button>
              <button
                type="button"
                onClick={() => openQuickModal("penalty")}
                className="flex items-center justify-center gap-1.5 px-3 py-3 sm:py-2.5 rounded-xl bg-[#e7cf96] text-[#092c22] hover:bg-[#f1dca9] text-xs sm:text-sm font-bold cursor-pointer active:scale-[0.98] transition"
              >
                <Gavel className="w-4 h-4 shrink-0" />
                <span>Ghi Phạt</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TIME RANGE & FILTER TOOLBAR */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Period mode + Date Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-[#f3f5f2] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleMonthChange(selectedMonth)}
                className={cn(
                  "px-3 py-1.5 rounded-lg cursor-pointer transition",
                  periodMode === "month"
                    ? "bg-[#0f4c3a] text-white shadow-xs"
                    : "text-[#54665f]"
                )}
              >
                Theo Tháng
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode("custom")}
                className={cn(
                  "px-3 py-1.5 rounded-lg cursor-pointer transition",
                  periodMode === "custom"
                    ? "bg-[#0f4c3a] text-white shadow-xs"
                    : "text-[#54665f]"
                )}
              >
                Tùy chọn ngày
              </button>
            </div>

            {periodMode === "month" ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleMonthChange(shiftMonth(selectedMonth, -1))}
                  aria-label="Tháng trước"
                  className="w-9 h-9 rounded-xl border border-[#d6ddd5] flex items-center justify-center hover:bg-stone-50 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    if (e.target.value) handleMonthChange(e.target.value);
                  }}
                  className="h-9 px-3 rounded-xl border border-[#d6ddd5] text-xs sm:text-sm font-semibold text-[#13221d] bg-white"
                />
                <button
                  type="button"
                  onClick={() => handleMonthChange(shiftMonth(selectedMonth, 1))}
                  aria-label="Tháng sau"
                  className="w-9 h-9 rounded-xl border border-[#d6ddd5] flex items-center justify-center hover:bg-stone-50 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-[#d6ddd5] font-mono bg-white"
                />
                <span className="text-[#54665f]">→</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-[#d6ddd5] font-mono bg-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    void fetchStats({
                      mode: "custom",
                      month: selectedMonth,
                      from: fromDate,
                      to: toDate,
                      team: teamFilter,
                    })
                  }
                  className="h-9 px-3.5 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer"
                >
                  Xem thống kê
                </button>
              </div>
            )}
          </div>

          {/* Export Excel */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-[#54665f] hidden sm:inline">
              {formatDateVi(stats.fromDate)} → {formatDateVi(stats.toDate)}
            </span>
            <a
              href={exportUrl}
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl border border-[#0f4c3a]/30 bg-[#f3f9f6] text-[#0f4c3a] hover:bg-[#e7f3ee] w-full sm:w-auto"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel (3 sheet)
            </a>
          </div>
        </div>

        {/* Quick Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[#54665f] mr-1 font-medium">Chọn nhanh:</span>
          {[
            { id: "this_month", label: "Tháng này" },
            { id: "last_month", label: "Tháng trước" },
            { id: "quarter", label: "Quý hiện tại" },
            { id: "six_months", label: "6 tháng gần nhất" },
            { id: "year", label: "Cả năm nay" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                applyPreset(
                  p.id as
                    | "this_month"
                    | "last_month"
                    | "quarter"
                    | "six_months"
                    | "year"
                )
              }
              className="px-2.5 py-1 rounded-full bg-stone-100 hover:bg-[#e7f3ee] hover:text-[#0f4c3a] text-[#13221d] font-medium cursor-pointer transition"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Search + Team + Toggles */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-1 border-t border-[#eef1ed]">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-[#54665f] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Gõ Mã số CD (03, 78, 212) hoặc họ tên..."
              className="w-full pl-10 pr-3 py-2 text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/20 focus:border-[#0f4c3a]"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={teamFilter}
              onChange={(e) => handleTeamChange(e.target.value)}
              className="w-full h-10 px-3 text-xs sm:text-sm rounded-xl border border-[#d6ddd5] bg-white"
            >
              <option value="all">Tất cả Tổ trong phạm vi</option>
              {squadTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyWithActivity}
                onChange={(e) => setOnlyWithActivity(e.target.checked)}
                className="rounded accent-[#0f4c3a] w-4 h-4"
              />
              <span>Chỉ CD có phát sinh</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-amber-900 font-medium">
              <input
                type="checkbox"
                checked={onlyAlerts}
                onChange={(e) => setOnlyAlerts(e.target.checked)}
                className="rounded accent-amber-600 w-4 h-4"
              />
              <span>Chỉ cảnh báo ({stats.totals.caddiesWithAlert})</span>
            </label>
          </div>
        </div>
      </div>

      {/* KPI SUMMARY CARDS */}
      <div className={cn("grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 transition", loading && "opacity-60")}>
        <div className="bg-white rounded-2xl border border-red-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Vi phạm / Phạt</p>
            <Gavel className="w-4 h-4 text-red-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-red-700 mt-1">
            {stats.totals.penaltyCount}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">lần</span>
          </p>
          <p className="text-xs font-mono font-semibold text-red-800/85 mt-1">
            Tổng: {formatPenaltyDays(stats.totals.totalPenaltyDays)} phạt
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Xin nghỉ</p>
            <CalendarOff className="w-4 h-4 text-amber-700" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-amber-800 mt-1">
            {stats.totals.leaveCount}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">lần</span>
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            Đánh dấu trực tiếp theo ngày
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-sky-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Xin đổi ca</p>
            <ArrowLeftRight className="w-4 h-4 text-sky-700" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-sky-800 mt-1">
            {stats.totals.shiftSwapCount}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">lần</span>
          </p>
          <p className="text-[11px] text-emerald-700 font-medium mt-1 flex items-center gap-1">
            <Handshake className="w-3 h-3 shrink-0" />
            Hỗ trợ đổi ca: {stats.totals.swapSupportCount} lượt
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#54665f]">Cảnh báo lưu ý</p>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono text-[#13221d] mt-1">
            {stats.totals.caddiesWithAlert}
            <span className="text-xs font-sans font-normal text-[#54665f] ml-1">
              / {stats.totals.caddiesInScope} CD
            </span>
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            {stats.totals.caddiesWithActivity} CD có phát sinh trong kỳ
          </p>
        </div>
      </div>

      {/* 4-TEAM BREAKDOWN + 6-MONTH TREND (Desktop side-by-side, Mobile stacked) */}
      <div className="grid lg:grid-cols-12 gap-4">
        {/* Team Summary */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#13221d]">
              Tổng hợp theo Tổ ({periodMode === "month" ? formatMonthLabelVi(selectedMonth) : `${formatDateVi(stats.fromDate)} – ${formatDateVi(stats.toDate)}`})
            </h2>
            {teamFilter !== "all" && (
              <button
                type="button"
                onClick={() => handleTeamChange("all")}
                className="text-xs font-semibold text-[#0f4c3a] hover:underline cursor-pointer"
              >
                Xem tất cả Tổ
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {stats.byTeam.map((t) => (
              <button
                key={t.teamId}
                type="button"
                onClick={() =>
                  handleTeamChange(teamFilter === t.teamId ? "all" : t.teamId)
                }
                className={cn(
                  "text-left p-3 rounded-xl border transition cursor-pointer",
                  teamFilter === t.teamId
                    ? "border-[#0f4c3a] bg-[#f3f9f6] ring-1 ring-[#0f4c3a]/20"
                    : "border-[#eef1ed] bg-[#fafbf9] hover:border-[#0f4c3a]/40"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#13221d]">{t.teamName}</span>
                  <span className="text-[10px] font-mono text-[#54665f]">
                    {t.caddieCount} CD
                  </span>
                </div>
                <div className="mt-2 space-y-1 text-[11px] font-mono">
                  <p className="text-red-700">
                    Phạt: <strong>{t.penaltyCount}</strong> ({t.totalPenaltyDays}ng)
                  </p>
                  <p className="text-amber-800">
                    Nghỉ: <strong>{t.leaveCount}</strong> · Đổi ca: <strong>{t.shiftSwapCount}</strong>
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 6-Month Trend */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#13221d]">
              Xu hướng 6 tháng gần nhất
            </h2>
            <div className="flex items-center gap-2 text-[10px] text-[#54665f]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-red-500" /> Phạt
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Nghỉ
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-500" /> Đổi ca
              </span>
            </div>
          </div>
          <div className="space-y-2">
            {stats.monthlyTrend.map((pt) => {
              const total = pt.penaltyCount + pt.leaveCount + pt.shiftSwapCount;
              return (
                <button
                  key={pt.month}
                  type="button"
                  onClick={() => handleMonthChange(pt.month)}
                  className={cn(
                    "w-full flex items-center gap-2.5 text-xs py-1 px-1.5 rounded-lg hover:bg-[#f3f9f6] cursor-pointer transition",
                    periodMode === "month" &&
                      selectedMonth === pt.month &&
                      "bg-[#f3f9f6] font-semibold"
                  )}
                >
                  <span className="w-16 text-left font-mono text-[11px] text-[#54665f] shrink-0">
                    {pt.label}
                  </span>
                  <div className="flex-1 h-3 rounded-full bg-stone-100 overflow-hidden flex">
                    {pt.penaltyCount > 0 && (
                      <div
                        style={{ width: `${(pt.penaltyCount / maxTrendValue) * 100}%` }}
                        className="bg-red-500 h-full"
                      />
                    )}
                    {pt.leaveCount > 0 && (
                      <div
                        style={{ width: `${(pt.leaveCount / maxTrendValue) * 100}%` }}
                        className="bg-amber-400 h-full"
                      />
                    )}
                    {pt.shiftSwapCount > 0 && (
                      <div
                        style={{ width: `${(pt.shiftSwapCount / maxTrendValue) * 100}%` }}
                        className="bg-sky-500 h-full"
                      />
                    )}
                  </div>
                  <span className="w-20 text-right font-mono text-[11px] text-[#13221d] shrink-0">
                    {total} ({pt.totalPenaltyDays}ng)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* MAIN TABS: Per-CD Summary | Penalties | Leave & Shift Swap (Secondary) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#e3e8e2] p-1 text-xs font-semibold shadow-2xs">
          <button
            type="button"
            onClick={() => setViewTab("summary")}
            className={cn(
              "px-3.5 py-2 rounded-lg cursor-pointer transition",
              viewTab === "summary"
                ? "bg-[#0f4c3a] text-white"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            Tổng hợp theo CD ({filteredSummary.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab("penalties")}
            className={cn(
              "px-3.5 py-2 rounded-lg cursor-pointer transition",
              viewTab === "penalties"
                ? "bg-red-700 text-white"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            Phạt / Vi phạm ({filteredPenalties.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab("attendance")}
            className={cn(
              "px-3.5 py-2 rounded-lg cursor-pointer transition",
              viewTab === "attendance"
                ? "bg-[#0f4c3a] text-white"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            Nghỉ &amp; Đổi ca · Phụ ({filteredAttendance.length})
          </button>
        </div>

        {viewTab === "summary" && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#54665f]">Sắp xếp:</span>
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
              className="px-2.5 py-1.5 rounded-xl border border-[#d6ddd5] bg-white font-medium"
            >
              <option value="cd">Mã số CD tăng dần</option>
              <option value="penaltyDays">Ngày bị phạt nhiều nhất</option>
              <option value="penaltyCount">Số lần phạt nhiều nhất</option>
              <option value="leaveCount">Xin nghỉ nhiều nhất</option>
              <option value="shiftSwapCount">Xin đổi ca nhiều nhất</option>
            </select>
          </div>
        )}

        {viewTab === "attendance" && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { id: "all", label: "Tất cả" },
              {
                id: "leave",
                label: `Xin nghỉ (${stats.attendanceMarks.filter((m) => m.markType === "leave").length})`,
              },
              {
                id: "shift_swap",
                label: `Đổi ca (${stats.attendanceMarks.filter((m) => m.markType === "shift_swap").length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() =>
                  setAttendanceSubFilter(f.id as "all" | "leave" | "shift_swap")
                }
                className={cn(
                  "px-3 py-1.5 rounded-full font-semibold cursor-pointer border transition",
                  attendanceSubFilter === f.id
                    ? "bg-[#0f4c3a] text-white border-[#0f4c3a]"
                    : "bg-white text-[#54665f] border-[#e3e8e2]"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: SUMMARY BY CD — MOBILE CARDS + DESKTOP TABLE */}
      {viewTab === "summary" && (
        <>
          {/* Mobile Card List (< md) */}
          <div className="md:hidden space-y-2.5">
            {filteredSummary.map((c) => (
              <div
                key={c.employeeId}
                className={cn(
                  "bg-white rounded-2xl border p-3.5 shadow-2xs space-y-2.5",
                  c.hasAlert ? "border-amber-300 bg-amber-50/25" : "border-[#e3e8e2]"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/admin/employees/${c.employeeId}`}
                    className="flex items-center gap-2.5 min-w-0"
                  >
                    <CdCodeBadge code={c.cdCode} size="md" />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#13221d] truncate">
                        {c.fullName}
                      </p>
                      <p className="text-[11px] text-[#54665f]">
                        {c.teamName || "—"}
                        {c.caddieGrade ? ` · Hạng ${c.caddieGrade}` : ""}
                      </p>
                    </div>
                  </Link>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => openQuickModal("leave", c.employeeId)}
                      className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-[#e7f3ee] text-[#0f4c3a] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Đánh dấu
                    </button>
                  )}
                </div>

                {c.hasAlert && (
                  <div className="flex flex-wrap gap-1">
                    {c.alerts.map((al) => (
                      <span
                        key={al}
                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {al}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-4 gap-1.5 text-center pt-1">
                  <div className="rounded-xl bg-red-50/70 px-1.5 py-2">
                    <p className="text-[10px] text-red-700">Lần phạt</p>
                    <p className="font-mono font-bold text-sm text-red-800">
                      {c.penaltyCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-red-50/70 px-1.5 py-2">
                    <p className="text-[10px] text-red-700">Ngày phạt</p>
                    <p className="font-mono font-bold text-sm text-red-800">
                      {c.totalPenaltyDays}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50/80 px-1.5 py-2">
                    <p className="text-[10px] text-amber-800">Xin nghỉ</p>
                    <p className="font-mono font-bold text-sm text-amber-900">
                      {c.leaveCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-sky-50/80 px-1.5 py-2">
                    <p className="text-[10px] text-sky-800">Đổi ca</p>
                    <p className="font-mono font-bold text-sm text-sky-900">
                      {c.shiftSwapCount}
                    </p>
                  </div>
                </div>

                {c.swapSupportCount > 0 && (
                  <p className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                    <Handshake className="w-3.5 h-3.5" />
                    Đã hỗ trợ đổi ca hộ đồng nghiệp: {c.swapSupportCount} lần
                  </p>
                )}
              </div>
            ))}
            {filteredSummary.length === 0 && (
              <div className="bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center text-sm text-[#54665f]">
                Không có CD nào khớp bộ lọc trong khoảng thời gian này.
              </div>
            )}
          </div>

          {/* Desktop Professional Table (md+) */}
          <div className="hidden md:block bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[#54665f] font-semibold">
                    <th className="px-4 py-3">Mã số CD &amp; Họ tên</th>
                    <th className="px-3 py-3">Tổ / Hạng</th>
                    <th className="px-3 py-3 text-right">Lần phạt</th>
                    <th className="px-3 py-3 text-right">Số ngày phạt</th>
                    <th className="px-3 py-3 text-right">Xin nghỉ</th>
                    <th className="px-3 py-3 text-right">Xin đổi ca</th>
                    <th className="px-3 py-3 text-right">Hỗ trợ đổi ca</th>
                    <th className="px-3 py-3">Cảnh báo lưu ý</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ed]">
                  {filteredSummary.map((c) => (
                    <tr
                      key={c.employeeId}
                      className={cn(
                        "hover:bg-[#f3f9f6]/50 transition",
                        c.hasAlert && "bg-amber-50/30"
                      )}
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/employees/${c.employeeId}`}
                          className="inline-flex items-center gap-2.5 group"
                        >
                          <CdCodeBadge code={c.cdCode} size="sm" />
                          <span className="font-semibold text-sm text-[#13221d] group-hover:text-[#0f4c3a] group-hover:underline">
                            {c.fullName}
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-[#54665f]">
                        <span className="font-semibold text-[#13221d]">
                          {c.teamName || "—"}
                        </span>
                        {c.caddieGrade && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#fbf4e4] text-[#a87e29] font-semibold text-[10px]">
                            Hạng {c.caddieGrade}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono">
                        <span
                          className={cn(
                            "font-bold",
                            c.penaltyCount > 0 ? "text-red-700" : "text-stone-400"
                          )}
                        >
                          {c.penaltyCount}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono">
                        <span
                          className={cn(
                            "font-bold",
                            c.totalPenaltyDays > 0 ? "text-red-700" : "text-stone-400"
                          )}
                        >
                          {c.totalPenaltyDays > 0
                            ? formatPenaltyDays(c.totalPenaltyDays)
                            : "0"}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono">
                        <span
                          className={cn(
                            "font-bold",
                            c.leaveCount > 0 ? "text-amber-800" : "text-stone-400"
                          )}
                        >
                          {c.leaveCount}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono">
                        <span
                          className={cn(
                            "font-bold",
                            c.shiftSwapCount > 0 ? "text-sky-800" : "text-stone-400"
                          )}
                        >
                          {c.shiftSwapCount}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono">
                        {c.swapSupportCount > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold">
                            +{c.swapSupportCount}
                          </span>
                        ) : (
                          <span className="text-stone-400">0</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {c.hasAlert ? (
                          <div className="flex flex-wrap gap-1">
                            {c.alerts.map((al) => (
                              <span
                                key={al}
                                className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"
                              >
                                <AlertTriangle className="w-3 h-3" />
                                {al}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-emerald-700">Bình thường</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openQuickModal("leave", c.employeeId)}
                              className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#e7f3ee] text-[#0f4c3a] hover:bg-[#d5ebe2] cursor-pointer"
                            >
                              + Đánh dấu
                            </button>
                          )}
                          <Link
                            href={`/admin/employees/${c.employeeId}`}
                            className="font-semibold text-[#0f4c3a] hover:underline"
                          >
                            Hồ sơ →
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredSummary.length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-10 text-center text-sm text-[#54665f]"
                      >
                        Không có CD nào khớp bộ lọc trong khoảng thời gian đã chọn.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: PENALTIES LOG (Separate from Leave/Shift-Swap) */}
      {viewTab === "penalties" && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm divide-y divide-[#eef1ed]">
          {filteredPenalties.map((p) => (
            <div
              key={p.id}
              className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-[#fafbf9]"
            >
              <div className="flex items-start gap-3 min-w-0">
                <CdCodeBadge code={p.employeeCdCode} size="md" />
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/employees/${p.employeeId}`}
                      className="font-bold text-sm text-[#13221d] hover:text-[#0f4c3a] hover:underline"
                    >
                      {p.employeeName}
                    </Link>
                    {p.penaltyMode === "custom" ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        PHẠT · XỬ LÝ KHÁC
                        {p.effectivePenaltyDays > 0
                          ? ` (+${formatPenaltyDays(p.effectivePenaltyDays)})`
                          : ""}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800">
                        PHẠT · {formatPenaltyDays(p.effectivePenaltyDays)}
                      </span>
                    )}
                    <span className="text-[11px] font-mono text-[#54665f] inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Ngày lỗi: {formatDateVi(p.incidentDate)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#13221d]">
                    {p.violationContent}
                  </p>
                  {p.customHandling && (
                    <p className="text-xs bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 text-amber-950">
                      <strong>Hình thức xử lý:</strong> {p.customHandling}
                    </p>
                  )}
                  {p.supplements.length > 0 && (
                    <div className="pl-3 border-l-2 border-[#0f4c3a]/40 space-y-1">
                      {p.supplements.map((s) => (
                        <p key={s.id} className="text-xs text-[#13221d]">
                          <strong className="text-[#0f4c3a]">
                            [Bổ sung{" "}
                            {s.supplementMode === "custom"
                              ? s.customHandling
                              : `+${formatPenaltyDays(s.additionalPenaltyDays)}`}
                            ]
                          </strong>{" "}
                          Lý do: {s.reason}{" "}
                          <span className="text-[11px] text-[#54665f]">
                            ({s.recordedByName})
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                  {p.notes && (
                    <p className="text-xs text-[#54665f]">Ghi chú: {p.notes}</p>
                  )}
                  <p className="text-[11px] text-[#54665f]">
                    {p.teamName || "—"} · Ghi nhận bởi <strong>{p.recordedByName}</strong>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-start shrink-0">
                {p.canSupplement && (
                  <button
                    type="button"
                    onClick={() => {
                      setSuppTarget(p);
                      setSuppMode("days");
                      setSuppDays("1");
                      setSuppCustom("");
                      setSuppReason("");
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f4c3a] hover:bg-[#f3f9f6] px-2.5 py-1.5 rounded-lg border border-[#0f4c3a]/30 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Bổ sung xử lý
                  </button>
                )}
                {p.canVoid && (
                  <button
                    type="button"
                    onClick={() =>
                      setVoidTarget({
                        kind: "penalty",
                        recordId: p.id,
                        label: `Phạt CD ${p.employeeCdCode ?? ""} (${formatPenaltyDays(p.effectivePenaltyDays)}) ngày ${formatDateVi(p.incidentDate)}`,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-200 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hủy nhầm
                  </button>
                )}
              </div>
            </div>
          ))}
          {filteredPenalties.length === 0 && (
            <div className="p-10 text-center text-sm text-[#54665f]">
              Không có phiếu phạt nào trong khoảng thời gian đã chọn.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LEAVE & SHIFT SWAP (Secondary criteria) */}
      {viewTab === "attendance" && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm divide-y divide-[#eef1ed]">
          {filteredAttendance.map((m) => (
            <div
              key={m.id}
              className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-[#fafbf9]"
            >
              <div className="flex items-start gap-3 min-w-0">
                <CdCodeBadge code={m.employeeCdCode} size="md" />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/employees/${m.employeeId}`}
                      className="font-bold text-sm text-[#13221d] hover:text-[#0f4c3a] hover:underline"
                    >
                      {m.employeeName}
                    </Link>
                    {m.markType === "leave" ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        XIN NGHỈ (Phụ)
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-900">
                        XIN ĐỔI CA (Phụ)
                      </span>
                    )}
                    <span className="text-[11px] font-mono text-[#54665f] inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {formatDateVi(m.markDate)}
                    </span>
                  </div>
                  {m.swapPartnerCdCode && (
                    <p className="text-xs text-emerald-800 font-medium flex items-center gap-1.5">
                      <Handshake className="w-3.5 h-3.5 shrink-0" />
                      Đổi ca cùng (Hỗ trợ đổi ca):{" "}
                      <CdCodeBadge code={m.swapPartnerCdCode} size="sm" variant="soft" />
                      <span>{m.swapPartnerName}</span>
                    </p>
                  )}
                  {m.note && (
                    <p className="text-xs sm:text-sm text-[#13221d]">{m.note}</p>
                  )}
                  <p className="text-[11px] text-[#54665f]">
                    {m.teamName || "—"} · Đánh dấu bởi <strong>{m.recordedByName}</strong>
                  </p>
                </div>
              </div>
              {m.canVoid && (
                <button
                  type="button"
                  onClick={() =>
                    setVoidTarget({
                      kind: "attendance",
                      recordId: m.id,
                      label: `${m.markType === "leave" ? "Xin nghỉ" : "Xin đổi ca"} CD ${m.employeeCdCode ?? ""} ngày ${formatDateVi(m.markDate)}`,
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-200 self-end sm:self-start cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hủy nhầm
                </button>
              )}
            </div>
          ))}
          {filteredAttendance.length === 0 && (
            <div className="p-10 text-center text-sm text-[#54665f]">
              Không có lượt xin nghỉ hoặc xin đổi ca nào trong khoảng thời gian đã chọn.
            </div>
          )}
        </div>
      )}

      {/* QUICK MARK MODAL (Mobile bottom sheet / Desktop modal) */}
      {quickOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#e3e8e2] max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#eef1ed]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#13221d]">
                  Đánh dấu Phạt · Xin nghỉ · Xin đổi ca
                </h2>
                <p className="text-[11px] text-[#54665f]">
                  Ghi nhận trực tiếp (không cần duyệt đơn) — Tự động cập nhật thống kê tháng
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickOpen(false)}
                className="w-9 h-9 rounded-xl bg-stone-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Type Selector */}
            <div className="grid grid-cols-3 gap-2 my-4">
              {[
                { id: "leave", label: "Xin nghỉ", icon: CalendarOff, activeCls: "bg-amber-600 text-white" },
                { id: "shift_swap", label: "Xin đổi ca", icon: ArrowLeftRight, activeCls: "bg-sky-700 text-white" },
                { id: "penalty", label: "Ghi Phạt", icon: Gavel, activeCls: "bg-red-700 text-white" },
              ].map((t) => {
                const Icon = t.icon;
                const active = quickType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setQuickType(t.id as QuickActionType)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-bold border transition cursor-pointer",
                      active
                        ? `${t.activeCls} border-transparent shadow-xs`
                        : "bg-white border-[#d6ddd5] text-[#54665f]"
                    )}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleQuickSubmit} className="space-y-4 text-xs sm:text-sm">
              {/* Step 1: Pick CD by Mã số CD */}
              <div>
                <label className="block text-xs font-bold text-[#13221d] mb-1.5">
                  1. Chọn CD theo Mã số CD (*)
                </label>
                {selectedEmp ? (
                  <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#f3f9f6] border border-[#0f4c3a]/30">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CdCodeBadge code={selectedEmp.cdCode} size="md" />
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#13221d] truncate">
                          {selectedEmp.fullName}
                        </p>
                        <p className="text-[11px] text-[#54665f]">
                          {selectedEmp.teamName || "—"} · Hạng {selectedEmp.caddieGrade || "—"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEmpId("");
                        setQuickCdSearch("");
                      }}
                      className="text-xs font-semibold text-[#0f4c3a] px-2.5 py-1 rounded-lg bg-white border border-[#d6ddd5] cursor-pointer shrink-0"
                    >
                      Đổi CD
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <input
                      type="text"
                      inputMode="search"
                      value={quickCdSearch}
                      onChange={(e) => setQuickCdSearch(e.target.value)}
                      placeholder="Nhập nhanh Mã số CD (VD: 03, 78, 212) hoặc tên..."
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
                      autoFocus
                    />
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-[#e3e8e2] divide-y divide-[#eef1ed]">
                      {quickCdMatches.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedEmpId(c.id);
                            setQuickCdSearch(c.cdCode || "");
                          }}
                          className="w-full text-left px-3 py-2.5 hover:bg-[#f3f9f6] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <CdCodeBadge code={c.cdCode} size="sm" />
                            <span className="font-semibold text-sm text-[#13221d] truncate">
                              {c.fullName}
                            </span>
                          </span>
                          <span className="text-[11px] text-[#54665f] shrink-0">
                            {c.teamName}
                          </span>
                        </button>
                      ))}
                      {quickCdMatches.length === 0 && (
                        <p className="p-3 text-xs text-center text-[#54665f]">
                          Không tìm thấy CD trong phạm vi quyền của bạn.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Date */}
              <div>
                <label className="block text-xs font-bold text-[#13221d] mb-1.5">
                  2. {quickType === "penalty" ? "Ngày mắc lỗi (*)" : "Ngày phát sinh (*)"}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    required
                    value={actionDate}
                    onChange={(e) => setActionDate(e.target.value)}
                    className="flex-1 px-3 py-2.5 text-base sm:text-sm rounded-xl border border-[#d6ddd5] font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setActionDate(getTodayIsoLocal())}
                    className="px-3 py-2.5 rounded-xl border border-[#d6ddd5] text-xs font-semibold hover:bg-stone-50 cursor-pointer shrink-0"
                  >
                    Hôm nay
                  </button>
                </div>
              </div>

              {/* Step 3A: Penalty specific fields */}
              {quickType === "penalty" && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[#13221d] mb-1.5">
                      3. Hình thức xử lý phạt (*)
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5 mb-2">
                      {["0", "0.5", "1", "2", "3", "5", "7"].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            setPenaltyMode("days");
                            setPenaltyDays(d);
                          }}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer transition",
                            penaltyMode === "days" && penaltyDays === d
                              ? "bg-red-700 text-white border-red-700"
                              : "bg-white border-[#d6ddd5] text-[#13221d]"
                          )}
                        >
                          {d === "0" ? "0 (Nhắc nhở)" : `${d} ngày`}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setPenaltyMode("custom");
                          setPenaltyDays("0");
                        }}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition",
                          penaltyMode === "custom"
                            ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                            : "bg-white border-[#d6ddd5] text-[#13221d]"
                        )}
                      >
                        Khác (nhập thủ công)
                      </button>
                    </div>
                    {penaltyMode === "days" ? (
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="365"
                        required
                        value={penaltyDays}
                        onChange={(e) => setPenaltyDays(e.target.value)}
                        className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5] font-mono"
                      />
                    ) : (
                      <input
                        required
                        value={customHandling}
                        onChange={(e) => setCustomHandling(e.target.value)}
                        placeholder="Nhập thủ công cách xử lý phạt (VD: Cắt lượt VIP, trực vệ sinh, kiểm điểm...)..."
                        className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#0f4c3a]/40"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#13221d] mb-1.5">
                      4. Nội dung lỗi (*)
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {COMMON_VIOLATION_SUGGESTIONS.slice(0, 5).map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setViolationContent(sug)}
                          className="text-[11px] px-2.5 py-1 rounded-full bg-stone-100 hover:bg-red-50 hover:text-red-800 text-[#13221d] text-left cursor-pointer"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                    <textarea
                      required
                      rows={3}
                      value={violationContent}
                      onChange={(e) => setViolationContent(e.target.value)}
                      placeholder="Ghi rõ nội dung lỗi vi phạm..."
                      className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5]"
                    />
                  </div>
                </>
              )}

              {/* Step 3B: Optional Swap Partner for shift_swap */}
              {quickType === "shift_swap" && (
                <div>
                  <label className="block text-xs font-bold text-[#13221d] mb-1">
                    3. CD đổi ca cùng (tùy chọn — tính là &ldquo;Hỗ trợ đổi ca&rdquo;)
                  </label>
                  <p className="text-[11px] text-[#54665f] mb-1.5">
                    Người nhận đổi hộ không bị tính vào lượt xin đổi ca mà được cộng vào mục Hỗ trợ đổi ca.
                  </p>
                  {selectedPartner ? (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <span className="flex items-center gap-2">
                        <CdCodeBadge code={selectedPartner.cdCode} size="sm" variant="soft" />
                        <span className="text-xs font-semibold text-emerald-950">
                          {selectedPartner.fullName}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPartnerEmpId("");
                          setPartnerSearch("");
                        }}
                        className="text-xs text-emerald-800 underline cursor-pointer"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={partnerSearch}
                        onChange={(e) => setPartnerSearch(e.target.value)}
                        placeholder="Nhập Mã số CD người đổi hộ (có thể bỏ trống)..."
                        className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5]"
                      />
                      {partnerMatches.length > 0 && (
                        <div className="max-h-32 overflow-y-auto rounded-xl border border-[#e3e8e2] divide-y divide-[#eef1ed]">
                          {partnerMatches.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setPartnerEmpId(p.id);
                                setPartnerSearch("");
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-[#f3f9f6] flex items-center justify-between text-xs cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <CdCodeBadge code={p.cdCode} size="sm" variant="soft" />
                                <span className="font-semibold">{p.fullName}</span>
                              </span>
                              <span className="text-[#54665f]">{p.teamName}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Optional Note */}
              <div>
                <label className="block text-xs font-bold text-[#13221d] mb-1">
                  Ghi chú thêm (tùy chọn)
                </label>
                <input
                  type="text"
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder={
                    quickType === "leave"
                      ? "VD: Nghỉ ốm, việc gia đình..."
                      : quickType === "shift_swap"
                        ? "VD: Đổi ca sáng sang chiều..."
                        : "VD: Đã nhắc nhở trực tiếp..."
                  }
                  className="w-full px-3 py-2.5 text-base sm:text-sm rounded-xl border border-[#d6ddd5]"
                />
              </div>

              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuickOpen(false)}
                  className="flex-1 py-3 rounded-xl border border-[#d6ddd5] font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedEmpId}
                  className={cn(
                    "flex-[2] py-3 rounded-xl text-white font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-50",
                    quickType === "penalty"
                      ? "bg-red-700 hover:bg-red-800"
                      : quickType === "shift_swap"
                        ? "bg-sky-700 hover:bg-sky-800"
                        : "bg-[#0f4c3a] hover:bg-[#145a44]"
                  )}
                >
                  {submitting
                    ? "Đang lưu..."
                    : quickType === "penalty"
                      ? "Lưu biên bản Phạt"
                      : quickType === "shift_swap"
                        ? "Xác nhận đánh dấu Đổi ca"
                        : "Xác nhận đánh dấu Xin nghỉ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUPPLEMENT PENALTY MODAL */}
      {suppTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmSupplement}
            className="bg-white max-w-md w-full rounded-2xl border border-[#e3e8e2] p-5 shadow-2xl space-y-4 text-xs"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Bổ sung xử lý phạt vào phiếu
            </h3>
            <p className="text-[#54665f] bg-[#f7f8f5] p-3 rounded-xl border border-[#e3e8e2]">
              CD <strong className="font-mono">{suppTarget.employeeCdCode}</strong> —{" "}
              <strong>{suppTarget.employeeName}</strong> ({formatDateVi(suppTarget.incidentDate)})
              <br />
              Lỗi gốc: {suppTarget.violationContent}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSuppMode("days")}
                className={cn(
                  "flex-1 py-2 rounded-xl border font-bold cursor-pointer",
                  suppMode === "days"
                    ? "bg-red-700 text-white border-red-700"
                    : "bg-white border-[#d6ddd5]"
                )}
              >
                Thêm ngày phạt
              </button>
              <button
                type="button"
                onClick={() => setSuppMode("custom")}
                className={cn(
                  "flex-1 py-2 rounded-xl border font-bold cursor-pointer",
                  suppMode === "custom"
                    ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                    : "bg-white border-[#d6ddd5]"
                )}
              >
                Khác (nhập thủ công)
              </button>
            </div>
            {suppMode === "days" ? (
              <div>
                <label className="block font-bold mb-1">Số ngày phạt bổ sung (*)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="365"
                  required
                  value={suppDays}
                  onChange={(e) => setSuppDays(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] font-mono text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block font-bold mb-1">
                  Hình thức xử lý bổ sung (*)
                </label>
                <input
                  required
                  value={suppCustom}
                  onChange={(e) => setSuppCustom(e.target.value)}
                  placeholder="Nhập thủ công hình thức xử lý bổ sung..."
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] text-sm"
                />
              </div>
            )}
            <div>
              <label className="block font-bold mb-1">
                Lý do bổ sung xử lý phạt (bắt buộc ≥ 10 ký tự)
              </label>
              <textarea
                required
                minLength={10}
                rows={2}
                value={suppReason}
                onChange={(e) => setSuppReason(e.target.value)}
                placeholder="Ghi rõ lý do bổ sung vào phiếu phạt..."
                className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuppTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting || suppReason.trim().length < 10}
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] font-bold cursor-pointer disabled:opacity-60"
              >
                {submitting ? "Đang lưu..." : "Lưu bổ sung"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SOFT VOID CONFIRM MODAL */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmVoid}
            className="bg-white max-w-md w-full rounded-2xl border border-[#e3e8e2] p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Hủy bản ghi nhập nhầm
            </h3>
            <p className="text-xs text-[#54665f]">
              Bản ghi: <strong className="text-[#13221d]">{voidTarget.label}</strong>
              <br />
              Hệ thống không xóa cứng mà đánh dấu hủy kèm lý do vào Audit Log.
            </p>
            <div>
              <label className="block text-xs font-bold mb-1">
                Lý do hủy (*)
              </label>
              <input
                required
                minLength={3}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="VD: Đánh dấu nhầm Mã số CD..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#d6ddd5]"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setVoidTarget(null);
                  setVoidReason("");
                }}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer disabled:opacity-60"
              >
                {submitting ? "Đang xử lý..." : "Xác nhận hủy"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
