"use client";

import { useCallback, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Gavel,
  Handshake,
  Plus,
  Repeat2,
  ShieldAlert,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  PENALTY_STATUS_META,
  PENALTY_STATUS_OPTIONS,
  normalizePenaltyStatus,
} from "@/lib/ops/penalty-status";
import {
  cn,
  formatDateVi,
  formatMonthLabelVi,
  formatPenaltyDays,
  getCurrentMonthKey,
  getMonthDateRange,
  getTodayIsoLocal,
} from "@/lib/utils";
import type {
  OpsStatisticsResult,
  PenaltyMode,
  PenaltyRecordView,
  PenaltyStatus,
} from "@/types/domain";

function stepPenaltyDays(
  current: string,
  delta: number,
  min: number,
  max: number
): string {
  const parsed = Number(current.replace(",", "."));
  const base = Number.isFinite(parsed) ? parsed : min;
  const next = Math.min(max, Math.max(min, Math.round((base + delta) * 10) / 10));
  return String(next);
}

function hasPositiveDays(value: string): boolean {
  const n = Number(value.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0;
}

function shiftMonth(monthKey: string, delta: number): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  const y = m ? Number(m[1]) : new Date().getFullYear();
  const mo = m ? Number(m[2]) : new Date().getMonth() + 1;
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Bảng thống kê & lịch sử tách riêng cho 1 CD cụ thể:
 * - section="penalties": Chỉ quản lý & thống kê Phạt / Vi phạm (có nút Khác & Bổ sung xử lý)
 * - section="attendance": Chỉ quản lý & thống kê Xin nghỉ & Đổi ca (tiêu chí phụ khi đánh giá)
 * - section="all": Hiển thị cả 2 (mặc định nếu không truyền)
 */
export function EmployeeOpsPanel({
  employeeId,
  cdCode,
  initialStats,
  initialMonth,
  canRecord,
  section = "all",
}: {
  employeeId: string;
  cdCode: string | null;
  initialStats: OpsStatisticsResult;
  initialMonth: string;
  canRecord: boolean;
  section?: "penalties" | "attendance" | "all";
}) {
  const [stats, setStats] = useState<OpsStatisticsResult>(initialStats);
  const [mode, setMode] = useState<"month" | "custom">("month");
  const [month, setMonth] = useState(initialMonth);
  const [fromDate, setFromDate] = useState(initialStats.fromDate);
  const [toDate, setToDate] = useState(initialStats.toDate);
  const [loading, setLoading] = useState(false);

  // Inline quick-add form
  const [quickForm, setQuickForm] = useState<
    "none" | "leave" | "shift_swap" | "caddie_change" | "penalty"
  >("none");
  const [caddieChangeCase, setCaddieChangeCase] = useState<
    "caddie_change_guest" | "caddie_change_self"
  >("caddie_change_guest");
  const [dateVal, setDateVal] = useState(getTodayIsoLocal());
  const [violation, setViolation] = useState("");
  const [penaltyMode, setPenaltyMode] = useState<PenaltyMode>("days");
  const [days, setDays] = useState("1");
  const [customHandling, setCustomHandling] = useState("");
  const [violationStatus, setViolationStatus] = useState<PenaltyStatus>("pending");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [updatingStatusIds, setUpdatingStatusIds] = useState<
    Record<string, boolean>
  >({});
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Supplement modal on existing penalty
  const [suppTarget, setSuppTarget] = useState<PenaltyRecordView | null>(null);
  const [suppMode, setSuppMode] = useState<PenaltyMode>("days");
  const [suppDays, setSuppDays] = useState("1");
  const [suppCustom, setSuppCustom] = useState("");
  const [suppReason, setSuppReason] = useState("");

  const showPenalties = section === "all" || section === "penalties";
  const showAttendance = section === "all" || section === "attendance";

  const summary = stats.byCaddie[0] ?? {
    penaltyCount: 0,
    totalPenaltyDays: 0,
    leaveCount: 0,
    shiftSwapCount: 0,
    swapSupportCount: 0,
    guestRequestedChangeCount: 0,
    selfRequestedChangeCount: 0,
    caddieChangeCount: 0,
    alerts: [],
    hasAlert: false,
  };

  const loadRange = useCallback(
    async (opts: { m: "month" | "custom"; mk: string; f: string; t: string }) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ employeeId });
        if (opts.m === "month") qs.set("month", opts.mk);
        else {
          qs.set("fromDate", opts.f);
          qs.set("toDate", opts.t);
        }
        const res = await fetch(`/api/ops/stats?${qs.toString()}`);
        const text = await res.text();
        let json: { data?: OpsStatisticsResult } | null = null;
        try {
          json = text ? (JSON.parse(text) as { data?: OpsStatisticsResult }) : null;
        } catch {
          json = null;
        }
        if (res.ok && json?.data) {
          setStats(json.data);
          setFromDate(json.data.fromDate);
          setToDate(json.data.toDate);
        }
      } catch {
        // Keep current stats on transient network failure
      } finally {
        setLoading(false);
      }
    },
    [employeeId]
  );

  function selectMonth(nextMonth: string) {
    setMode("month");
    setMonth(nextMonth);
    const r = getMonthDateRange(nextMonth);
    setFromDate(r.fromDate);
    setToDate(r.toDate);
    void loadRange({ m: "month", mk: nextMonth, f: r.fromDate, t: r.toDate });
  }

  async function submitQuick(e: React.FormEvent) {
    e.preventDefault();
    if (quickForm === "none") return;
    setMsg(null);

    const trimmedViolation = violation.trim();
    const trimmedCustom = customHandling.trim();
    const normalizedDays = days.trim().replace(",", ".");
    const rawDays = normalizedDays === "" ? NaN : Number(normalizedDays);
    const effectivePenaltyMode: PenaltyMode =
      penaltyMode === "custom" &&
      trimmedCustom === "" &&
      Number.isFinite(rawDays) &&
      rawDays > 0
        ? "days"
        : penaltyMode;
    const parsedDays = effectivePenaltyMode === "custom" ? 0 : rawDays;

    if (quickForm === "penalty") {
      if (trimmedViolation.length < 3) {
        setMsg({
          type: "err",
          text: "Vui lòng nhập nội dung lỗi vi phạm (tối thiểu 3 ký tự).",
        });
        return;
      }
      if (effectivePenaltyMode === "custom" && trimmedCustom.length < 3) {
        setMsg({
          type: "err",
          text: "Vui lòng nhập hình thức xử lý phạt thủ công (tối thiểu 3 ký tự).",
        });
        return;
      }
      if (
        (effectivePenaltyMode === "days" && normalizedDays === "") ||
        !Number.isFinite(parsedDays) ||
        parsedDays < 0 ||
        parsedDays > 365
      ) {
        setMsg({
          type: "err",
          text: "Số ngày bị phạt không hợp lệ (từ 0 đến 365 ngày).",
        });
        return;
      }
    }

    setSaving(true);
    try {
      const endpoint =
        quickForm === "penalty" ? "/api/ops/penalties" : "/api/ops/attendance";
      const payload =
        quickForm === "penalty"
          ? {
              employeeId,
              incidentDate: dateVal,
              violationContent: trimmedViolation,
              penaltyMode: effectivePenaltyMode,
              penaltyDays: parsedDays,
              customHandling:
                effectivePenaltyMode === "custom" ? trimmedCustom : null,
              violationStatus,
              notes: note.trim() || null,
            }
          : {
              employeeId,
              markType:
                quickForm === "caddie_change" ? caddieChangeCase : quickForm,
              markDate: dateVal,
              note: note.trim() || null,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const text = await res.text();
      let json: { error?: string } | null = null;
      try {
        json = text ? (JSON.parse(text) as { error?: string }) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        setMsg({
          type: "err",
          text: json?.error || `Lưu thất bại (mã lỗi ${res.status})`,
        });
        return;
      }
      setMsg({
        type: "ok",
        text:
          quickForm === "penalty"
            ? effectivePenaltyMode === "custom"
              ? `Đã ghi nhận phạt (${trimmedCustom}) cho CD ${cdCode ?? ""}.`
              : `Đã ghi nhận phạt (${parsedDays} ngày) cho CD ${cdCode ?? ""}.`
            : quickForm === "caddie_change"
              ? `Đã ghi nhận ${caddieChangeCase === "caddie_change_guest" ? "Bị khách đổi CD" : "Xin đổi CD"} ngày ${formatDateVi(dateVal)}.`
              : `Đã đánh dấu ${quickForm === "leave" ? "Xin nghỉ" : "Xin đổi ca"} ngày ${formatDateVi(dateVal)}.`,
      });
      setQuickForm("none");
      setViolation("");
      setCustomHandling("");
      setViolationStatus("pending");
      setNote("");
      void loadRange({ m: mode, mk: month, f: fromDate, t: toDate });
    } catch {
      setMsg({ type: "err", text: "Không thể kết nối máy chủ để lưu ghi nhận." });
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateStatus(penaltyId: string, nextStatus: PenaltyStatus) {
    if (updatingStatusIds[penaltyId]) return;
    setMsg(null);
    setUpdatingStatusIds((prev) => ({ ...prev, [penaltyId]: true }));
    try {
      const res = await fetch(`/api/ops/penalties/${penaltyId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ violationStatus: nextStatus }),
      });
      const text = await res.text();
      let json: { data?: PenaltyRecordView; error?: string } | null = null;
      try {
        json = text
          ? (JSON.parse(text) as { data?: PenaltyRecordView; error?: string })
          : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        setMsg({
          type: "err",
          text:
            json?.error ||
            `Không thể cập nhật trạng thái lỗi vi phạm (mã lỗi ${res.status}).`,
        });
        return;
      }
      if (json?.data) {
        const updated = json.data;
        setStats((prev) => ({
          ...prev,
          penalties: prev.penalties.map((item) =>
            item.id === penaltyId ? updated : item
          ),
        }));
      }
      setMsg({
        type: "ok",
        text: `Đã chuyển trạng thái lỗi vi phạm sang "${PENALTY_STATUS_META[nextStatus].label}".`,
      });
      void loadRange({ m: mode, mk: month, f: fromDate, t: toDate });
    } catch {
      setMsg({ type: "err", text: "Không thể kết nối máy chủ." });
    } finally {
      setUpdatingStatusIds((prev) => {
        const next = { ...prev };
        delete next[penaltyId];
        return next;
      });
    }
  }

  async function submitSupplement(e: React.FormEvent) {
    e.preventDefault();
    if (!suppTarget) return;
    const trimmedSuppCustom = suppCustom.trim();
    const normalizedSuppDays = suppDays.trim().replace(",", ".");
    const rawSuppDays =
      normalizedSuppDays === "" ? NaN : Number(normalizedSuppDays);
    const effectiveSuppMode: PenaltyMode =
      suppMode === "custom" &&
      trimmedSuppCustom === "" &&
      Number.isFinite(rawSuppDays) &&
      rawSuppDays > 0
        ? "days"
        : suppMode;
    const parsedSuppDays = effectiveSuppMode === "custom" ? 0 : rawSuppDays;
    if (effectiveSuppMode === "custom" && trimmedSuppCustom.length < 3) {
      setMsg({
        type: "err",
        text: "Vui lòng nhập hình thức xử lý bổ sung (tối thiểu 3 ký tự).",
      });
      return;
    }
    if (
      effectiveSuppMode === "days" &&
      (normalizedSuppDays === "" ||
        !Number.isFinite(parsedSuppDays) ||
        parsedSuppDays < 0.5 ||
        parsedSuppDays > 365)
    ) {
      setMsg({
        type: "err",
        text: "Số ngày phạt bổ sung không hợp lệ (từ 0.5 đến 365 ngày).",
      });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/penalties/${suppTarget.id}/supplement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplementMode: effectiveSuppMode,
          additionalPenaltyDays: parsedSuppDays,
          customHandling:
            effectiveSuppMode === "custom" ? trimmedSuppCustom : null,
          reason: suppReason.trim(),
        }),
      });
      const text = await res.text();
      let json: { error?: string } | null = null;
      try {
        json = text ? (JSON.parse(text) as { error?: string }) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        setMsg({
          type: "err",
          text:
            json?.error ||
            `Không thể bổ sung xử lý phạt (mã lỗi ${res.status})`,
        });
        return;
      }
      setSuppTarget(null);
      setSuppCustom("");
      setSuppReason("");
      setMsg({
        type: "ok",
        text: "Đã bổ sung xử lý phạt vào phiếu và lưu nhật ký Audit Log.",
      });
      void loadRange({ m: mode, mk: month, f: fromDate, t: toDate });
    } catch {
      setMsg({ type: "err", text: "Không thể kết nối máy chủ." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {msg && (
        <div
          className={cn(
            "p-3 rounded-xl text-xs border flex items-center gap-2",
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          )}
        >
          {msg.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Time Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-[#f3f5f2] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => selectMonth(month)}
                className={cn(
                  "px-2.5 py-1 rounded-lg cursor-pointer",
                  mode === "month" ? "bg-[#0f4c3a] text-white" : "text-[#54665f]"
                )}
              >
                Theo tháng
              </button>
              <button
                type="button"
                onClick={() => setMode("custom")}
                className={cn(
                  "px-2.5 py-1 rounded-lg cursor-pointer",
                  mode === "custom" ? "bg-[#0f4c3a] text-white" : "text-[#54665f]"
                )}
              >
                Tùy chọn ngày
              </button>
            </div>

            {mode === "month" ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => selectMonth(shiftMonth(month, -1))}
                  className="w-8 h-8 rounded-lg border border-[#d6ddd5] flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => {
                    if (e.target.value) selectMonth(e.target.value);
                  }}
                  className="h-8 px-2.5 rounded-lg border border-[#d6ddd5] text-xs font-semibold"
                />
                <button
                  type="button"
                  onClick={() => selectMonth(shiftMonth(month, 1))}
                  className="w-8 h-8 rounded-lg border border-[#d6ddd5] flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-8 px-2 rounded-lg border border-[#d6ddd5] font-mono"
                />
                <span>→</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-8 px-2 rounded-lg border border-[#d6ddd5] font-mono"
                />
                <button
                  type="button"
                  onClick={() =>
                    void loadRange({ m: "custom", mk: month, f: fromDate, t: toDate })
                  }
                  className="h-8 px-3 rounded-lg bg-[#0f4c3a] text-white font-semibold cursor-pointer"
                >
                  Lọc
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const y = new Date().getFullYear();
                setMode("custom");
                setFromDate(`${y}-01-01`);
                setToDate(`${y}-12-31`);
                void loadRange({
                  m: "custom",
                  mk: getCurrentMonthKey(),
                  f: `${y}-01-01`,
                  t: `${y}-12-31`,
                });
              }}
              className="text-[11px] px-2.5 py-1 rounded-full bg-stone-100 hover:bg-[#e7f3ee] font-medium cursor-pointer"
            >
              Cả năm nay
            </button>
          </div>

          {canRecord && (
            <div className="flex flex-wrap items-center gap-1.5">
              {showAttendance && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickForm("leave");
                      setDateVal(getTodayIsoLocal());
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                  >
                    <CalendarOff className="w-3.5 h-3.5" />+ Xin nghỉ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickForm("shift_swap");
                      setDateVal(getTodayIsoLocal());
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-50 text-sky-900 border border-sky-200 hover:bg-sky-100 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />+ Đổi ca
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickForm("caddie_change");
                      setCaddieChangeCase("caddie_change_guest");
                      setDateVal(getTodayIsoLocal());
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-violet-50 text-violet-900 border border-violet-200 hover:bg-violet-100 cursor-pointer"
                  >
                    <Repeat2 className="w-3.5 h-3.5" />+ Đổi CD (khách)
                  </button>
                </>
              )}
              {showPenalties && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickForm("penalty");
                    setPenaltyMode("days");
                    setDays("1");
                    setViolationStatus("pending");
                    setDateVal(getTodayIsoLocal());
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-50 text-red-800 border border-red-200 hover:bg-red-100 cursor-pointer"
                >
                  <Gavel className="w-3.5 h-3.5" />+ Ghi Phạt
                </button>
              )}
            </div>
          )}
        </div>

        {/* Inline quick form */}
        {canRecord && quickForm !== "none" && (
          <form
            onSubmit={submitQuick}
            className="p-3.5 rounded-xl bg-[#f7f8f5] border border-[#d6ddd5] space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <p className="font-bold text-[#13221d]">
                {quickForm === "penalty"
                  ? "Ghi nhận Phạt mới"
                  : quickForm === "leave"
                    ? "Đánh dấu Xin nghỉ (Tiêu chí phụ)"
                    : quickForm === "caddie_change"
                      ? "Đánh dấu Đổi CD khi phục vụ khách"
                      : "Đánh dấu Xin đổi ca (Tiêu chí phụ)"}
              </p>
              <button
                type="button"
                onClick={() => setQuickForm("none")}
                className="text-[#54665f] underline cursor-pointer"
              >
                Đóng
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold mb-1">
                  {quickForm === "penalty" ? "Ngày mắc lỗi" : "Ngày phát sinh"}
                </label>
                <input
                  type="date"
                  required
                  value={dateVal}
                  onChange={(e) => setDateVal(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white font-mono"
                />
              </div>

              {quickForm === "penalty" && (
                <div className="sm:col-span-2 space-y-2">
                  <label className="block font-semibold">Hình thức xử lý phạt</label>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <div
                      className={cn(
                        "rounded-lg border p-2.5 space-y-2 transition",
                        penaltyMode === "days"
                          ? "border-red-300 bg-red-50/40"
                          : "border-[#d6ddd5] bg-white"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          aria-pressed={penaltyMode === "days"}
                          onClick={() => setPenaltyMode("days")}
                          className="font-bold text-[#13221d] cursor-pointer"
                        >
                          Phạt theo số ngày
                        </button>
                        {penaltyMode === "days" && (
                          <span className="text-[10px] font-semibold text-red-700">
                            Đang chọn
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {["0", "0.5", "1", "2", "3", "5"].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              setPenaltyMode("days");
                              setDays(d);
                            }}
                            className={cn(
                              "px-2.5 py-1 rounded-lg border font-mono font-bold cursor-pointer",
                              penaltyMode === "days" && days === d
                                ? "bg-red-700 text-white border-red-700"
                                : "bg-white border-[#d6ddd5]"
                            )}
                          >
                            {d === "0" ? "Nhắc (0ng)" : `${d} ng`}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-stretch rounded-lg border border-[#d6ddd5] bg-white overflow-hidden">
                        <button
                          type="button"
                          aria-label="Giảm số ngày phạt"
                          onClick={() => {
                            setPenaltyMode("days");
                            setDays(stepPenaltyDays(days, -0.5, 0, 365));
                          }}
                          className="w-11 min-h-[42px] shrink-0 flex items-center justify-center border-r border-[#d6ddd5] bg-[#f7f8f5] hover:bg-stone-100 text-base font-bold text-[#13221d] cursor-pointer select-none"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min={penaltyMode === "days" ? 0 : undefined}
                          max={penaltyMode === "days" ? 365 : undefined}
                          required={penaltyMode === "days"}
                          value={days}
                          onFocus={() => setPenaltyMode("days")}
                          onChange={(e) => {
                            setPenaltyMode("days");
                            setDays(e.target.value);
                          }}
                          className="flex-1 min-w-0 px-2.5 py-2 text-center text-base sm:text-sm bg-white font-mono font-bold focus:outline-none"
                        />
                        <span className="px-2 flex items-center text-[11px] font-semibold text-[#54665f] border-l border-[#e3e8e2] bg-[#fafbf9] shrink-0">
                          ngày
                        </span>
                        <button
                          type="button"
                          aria-label="Tăng số ngày phạt"
                          onClick={() => {
                            setPenaltyMode("days");
                            setDays(stepPenaltyDays(days, 0.5, 0, 365));
                          }}
                          className="w-11 min-h-[42px] shrink-0 flex items-center justify-center border-l border-[#d6ddd5] bg-[#f7f8f5] hover:bg-stone-100 text-base font-bold text-[#13221d] cursor-pointer select-none"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div
                      className={cn(
                        "rounded-lg border p-2.5 space-y-2 transition flex flex-col justify-between",
                        penaltyMode === "custom"
                          ? "border-[#0f4c3a] bg-[#0f4c3a]/5"
                          : "border-[#d6ddd5] bg-white"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          aria-pressed={penaltyMode === "custom"}
                          onClick={() => setPenaltyMode("custom")}
                          className="font-bold text-[#13221d] cursor-pointer"
                        >
                          Khác (nhập thủ công)
                        </button>
                        {penaltyMode === "custom" && (
                          <span className="text-[10px] font-semibold text-[#0f4c3a]">
                            Đang chọn
                          </span>
                        )}
                      </div>
                      <input
                        required={
                          penaltyMode === "custom" && !hasPositiveDays(days)
                        }
                        minLength={
                          penaltyMode === "custom" &&
                          (!hasPositiveDays(days) ||
                            customHandling.trim().length > 0)
                            ? 3
                            : undefined
                        }
                        value={customHandling}
                        onChange={(e) => {
                          const next = e.target.value;
                          setCustomHandling(next);
                          if (next.trim().length > 0) {
                            setPenaltyMode("custom");
                          } else if (hasPositiveDays(days)) {
                            setPenaltyMode("days");
                          }
                        }}
                        placeholder="Nhập thủ công cách xử lý phạt (VD: Cắt lượt VIP 1 tuần)..."
                        className="w-full px-3 py-2 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {quickForm === "penalty" && (
              <>
                <div>
                  <label className="block font-semibold mb-1">Nội dung lỗi (*)</label>
                  <input
                    required
                    minLength={3}
                    value={violation}
                    onChange={(e) => setViolation(e.target.value)}
                    placeholder="Nhập nội dung lỗi vi phạm (tối thiểu 3 ký tự)..."
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Trạng thái lỗi vi phạm (*)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PENALTY_STATUS_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setViolationStatus(opt.value)}
                        className={cn(
                          "px-2.5 py-2 rounded-lg border font-bold cursor-pointer transition",
                          violationStatus === opt.value
                            ? opt.activeButtonClass
                            : "bg-white border-[#d6ddd5] text-[#13221d]"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {quickForm === "caddie_change" && (
              <div>
                <label className="block font-semibold mb-1">
                  Trường hợp đổi CD khi phục vụ khách (*)
                </label>
                <div className="grid sm:grid-cols-2 gap-2">
                  <label
                    className={cn(
                      "flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer select-none",
                      caddieChangeCase === "caddie_change_guest"
                        ? "bg-rose-50 border-rose-400 text-rose-950 font-bold"
                        : "bg-white border-[#d6ddd5] text-[#13221d]"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={caddieChangeCase === "caddie_change_guest"}
                      onChange={() => setCaddieChangeCase("caddie_change_guest")}
                      className="w-4 h-4 rounded accent-rose-700"
                    />
                    <span>Bị khách đổi</span>
                  </label>
                  <label
                    className={cn(
                      "flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer select-none",
                      caddieChangeCase === "caddie_change_self"
                        ? "bg-violet-50 border-violet-400 text-violet-950 font-bold"
                        : "bg-white border-[#d6ddd5] text-[#13221d]"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={caddieChangeCase === "caddie_change_self"}
                      onChange={() => setCaddieChangeCase("caddie_change_self")}
                      className="w-4 h-4 rounded accent-violet-700"
                    />
                    <span>Xin đổi</span>
                  </label>
                </div>
              </div>
            )}

            <div>
              <label className="block font-semibold mb-1">Ghi chú (tùy chọn)</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú ngắn..."
                className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-white font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? "Đang lưu..." : "Lưu ghi nhận"}
              </button>
            </div>
          </form>
        )}

        {/* KPI Cards filtered by section */}
        <div
          className={cn(
            "grid gap-2.5",
            section === "penalties"
              ? "grid-cols-2"
              : section === "attendance"
                ? "grid-cols-2 sm:grid-cols-5"
                : "grid-cols-2 sm:grid-cols-4 lg:grid-cols-7",
            loading && "opacity-60"
          )}
        >
          {showPenalties && (
            <>
              <div className="rounded-xl bg-red-50/70 border border-red-100 p-3">
                <p className="text-[11px] text-red-700">Lần phạt</p>
                <p className="text-xl font-bold font-mono text-red-800 mt-0.5">
                  {summary.penaltyCount}
                </p>
              </div>
              <div className="rounded-xl bg-red-50/70 border border-red-100 p-3">
                <p className="text-[11px] text-red-700">Tổng ngày phạt</p>
                <p className="text-xl font-bold font-mono text-red-800 mt-0.5">
                  {summary.totalPenaltyDays}
                </p>
              </div>
            </>
          )}
          {showAttendance && (
            <>
              <div className="rounded-xl bg-amber-50/80 border border-amber-100 p-3">
                <p className="text-[11px] text-amber-800">Xin nghỉ</p>
                <p className="text-xl font-bold font-mono text-amber-900 mt-0.5">
                  {summary.leaveCount}
                </p>
              </div>
              <div className="rounded-xl bg-sky-50/80 border border-sky-100 p-3">
                <p className="text-[11px] text-sky-800">Xin đổi ca</p>
                <p className="text-xl font-bold font-mono text-sky-900 mt-0.5">
                  {summary.shiftSwapCount}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50/80 border border-emerald-100 p-3">
                <p className="text-[11px] text-emerald-800">Hỗ trợ đổi ca</p>
                <p className="text-xl font-bold font-mono text-emerald-900 mt-0.5">
                  +{summary.swapSupportCount}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50/80 border border-rose-100 p-3">
                <p className="text-[11px] text-rose-800">Bị khách đổi</p>
                <p className="text-xl font-bold font-mono text-rose-900 mt-0.5">
                  {summary.guestRequestedChangeCount}
                </p>
              </div>
              <div className="rounded-xl bg-violet-50/80 border border-violet-100 p-3">
                <p className="text-[11px] text-violet-800">Xin đổi CD</p>
                <p className="text-xl font-bold font-mono text-violet-900 mt-0.5">
                  {summary.selfRequestedChangeCount}
                </p>
              </div>
            </>
          )}
        </div>

        {showPenalties && summary.hasAlert && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="font-semibold">Lưu ý trong kỳ:</span>
            {summary.alerts.map((al) => (
              <span
                key={al}
                className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[11px] font-bold"
              >
                {al}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Detailed Records */}
      <div className={cn("grid gap-4", section === "all" ? "md:grid-cols-2" : "grid-cols-1")}>
        {showPenalties && (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
              <Gavel className="w-4 h-4 text-red-700" />
              Chi tiết Phạt / Vi phạm ({stats.penalties.length})
            </h3>
            <div className="divide-y divide-[#eef1ed] text-xs">
              {stats.penalties.map((p) => (
                <div key={p.id} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[#54665f] inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {formatDateVi(p.incidentDate)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.penaltyMode === "custom" ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[11px]">
                          Xử lý khác
                          {p.effectivePenaltyDays > 0
                            ? ` (+${formatPenaltyDays(p.effectivePenaltyDays)})`
                            : ""}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-mono font-bold text-[11px]">
                          {formatPenaltyDays(p.effectivePenaltyDays)}
                        </span>
                      )}
                      {(() => {
                        const statusKey = normalizePenaltyStatus(p.violationStatus);
                        const statusMeta = PENALTY_STATUS_META[statusKey];
                        return canRecord && p.canSupplement ? (
                          <select
                            aria-label="Trạng thái lỗi vi phạm"
                            disabled={Boolean(updatingStatusIds[p.id])}
                            value={statusKey}
                            onChange={(e) =>
                              void handleUpdateStatus(
                                p.id,
                                e.target.value as PenaltyStatus
                              )
                            }
                            className="px-2 py-0.5 rounded-lg border border-[#d6ddd5] bg-white text-[11px] font-semibold text-[#13221d] cursor-pointer disabled:opacity-50"
                          >
                            {PENALTY_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-full border font-bold text-[11px] ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        );
                      })()}
                      {canRecord && p.canSupplement && (
                        <button
                          type="button"
                          onClick={() => {
                            setSuppTarget(p);
                            setSuppMode("days");
                            setSuppDays("1");
                            setSuppCustom("");
                            setSuppReason("");
                          }}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg border border-[#0f4c3a]/40 text-[#0f4c3a] font-semibold hover:bg-[#f3f9f6] cursor-pointer text-[11px]"
                        >
                          <Plus className="w-3 h-3" /> Bổ sung xử lý
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="font-medium text-[#13221d]">{p.violationContent}</p>
                  {p.customHandling && (
                    <p className="text-[11px] bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1 text-amber-950">
                      <strong>Hình thức xử lý:</strong> {p.customHandling}
                    </p>
                  )}
                  {p.supplements.length > 0 && (
                    <div className="pl-2.5 border-l-2 border-[#0f4c3a]/40 space-y-1">
                      {p.supplements.map((s) => (
                        <p key={s.id} className="text-[11px] text-[#13221d]">
                          <strong className="text-[#0f4c3a]">
                            [Bổ sung{" "}
                            {s.supplementMode === "custom"
                              ? s.customHandling
                              : `+${formatPenaltyDays(s.additionalPenaltyDays)}`}
                            ]
                          </strong>{" "}
                          Lý do: {s.reason}{" "}
                          <span className="text-[#54665f]">
                            ({s.recordedByName})
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-[#54665f]">
                    Ghi bởi {p.recordedByName}
                  </p>
                </div>
              ))}
              {stats.penalties.length === 0 && (
                <p className="py-6 text-center text-[#54665f]">
                  Không có lượt phạt nào trong{" "}
                  {mode === "month"
                    ? formatMonthLabelVi(month)
                    : `${formatDateVi(stats.fromDate)} – ${formatDateVi(stats.toDate)}`}
                  .
                </p>
              )}
            </div>
          </div>
        )}

        {showAttendance && (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-2xs space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                <ArrowLeftRight className="w-4 h-4 text-[#0f4c3a]" />
                Xin nghỉ · Đổi ca · Đổi CD phục vụ ({stats.attendanceMarks.length})
              </h3>
              <p className="text-[11px] text-[#54665f] mt-0.5">
                Tiêu chí phụ tham khảo khi đánh giá định kỳ.
              </p>
            </div>
            <div className="divide-y divide-[#eef1ed] text-xs">
              {stats.attendanceMarks.map((m) => {
                const isHelper = m.swapPartnerEmployeeId === employeeId;
                return (
                  <div key={m.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[#54665f] inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {formatDateVi(m.markDate)}
                      </span>
                      {isHelper ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          <Handshake className="w-3 h-3" />
                          HỖ TRỢ ĐỔI CA
                        </span>
                      ) : m.markType === "leave" ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                          XIN NGHỈ
                        </span>
                      ) : m.markType === "shift_swap" ? (
                        <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 font-bold text-[10px]">
                          XIN ĐỔI CA
                        </span>
                      ) : m.markType === "caddie_change_guest" ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 font-bold text-[10px]">
                          BỊ KHÁCH ĐỔI CD
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-900 font-bold text-[10px]">
                          XIN ĐỔI CD
                        </span>
                      )}
                    </div>
                    {isHelper ? (
                      <p className="text-emerald-800 font-medium flex items-center gap-1.5">
                        <span>Nhận đổi ca giúp</span>
                        <CdCodeBadge code={m.employeeCdCode} size="sm" variant="soft" />
                        <span>{m.employeeName}</span>
                      </p>
                    ) : (
                      m.swapPartnerCdCode && (
                        <p className="text-[#54665f] flex items-center gap-1.5">
                          <span>Đổi cùng:</span>
                          <CdCodeBadge code={m.swapPartnerCdCode} size="sm" variant="soft" />
                          <span>{m.swapPartnerName}</span>
                        </p>
                      )
                    )}
                    {m.note && <p className="text-[#13221d]">{m.note}</p>}
                    <p className="text-[11px] text-[#54665f]">
                      Đánh dấu bởi {m.recordedByName}
                    </p>
                  </div>
                );
              })}
              {stats.attendanceMarks.length === 0 && (
                <p className="py-6 text-center text-[#54665f]">
                  Chưa có lượt xin nghỉ, đổi ca hoặc đổi CD nào trong kỳ này.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Supplement Penalty Modal */}
      {suppTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={submitSupplement}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs"
          >
            <h3 className="text-sm font-bold text-[#13221d]">
              Bổ sung xử lý phạt vào phiếu ngày {formatDateVi(suppTarget.incidentDate)}
            </h3>
            <p className="text-[#54665f] bg-[#f7f8f5] p-2.5 rounded-xl border border-[#e3e8e2]">
              Lỗi gốc: <strong>{suppTarget.violationContent}</strong>
            </p>
            <div className="space-y-2.5">
              <div
                className={cn(
                  "rounded-xl border p-3 space-y-1.5 transition",
                  suppMode === "days"
                    ? "border-red-300 bg-red-50/40"
                    : "border-[#d6ddd5] bg-[#fafbf9]"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-pressed={suppMode === "days"}
                    onClick={() => setSuppMode("days")}
                    className="font-bold text-[#13221d] cursor-pointer"
                  >
                    Số ngày phạt bổ sung
                  </button>
                  {suppMode === "days" && (
                    <span className="text-[11px] font-semibold text-red-700">
                      Đang chọn
                    </span>
                  )}
                </div>
                <div className="flex items-stretch rounded-xl border border-[#d6ddd5] bg-white overflow-hidden">
                  <button
                    type="button"
                    aria-label="Giảm số ngày phạt bổ sung"
                    onClick={() => {
                      setSuppMode("days");
                      setSuppDays(stepPenaltyDays(suppDays, -0.5, 0.5, 365));
                    }}
                    className="w-11 min-h-[42px] shrink-0 flex items-center justify-center border-r border-[#d6ddd5] bg-[#f7f8f5] hover:bg-stone-100 text-base font-bold text-[#13221d] cursor-pointer select-none"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min={suppMode === "days" ? 0.5 : undefined}
                    max={suppMode === "days" ? 365 : undefined}
                    required={suppMode === "days"}
                    value={suppDays}
                    onFocus={() => setSuppMode("days")}
                    onChange={(e) => {
                      setSuppMode("days");
                      setSuppDays(e.target.value);
                    }}
                    className="flex-1 min-w-0 px-3 py-2 text-center font-mono text-base sm:text-sm font-bold focus:outline-none"
                  />
                  <span className="px-2.5 flex items-center text-xs font-semibold text-[#54665f] border-l border-[#e3e8e2] bg-[#fafbf9] shrink-0">
                    ngày
                  </span>
                  <button
                    type="button"
                    aria-label="Tăng số ngày phạt bổ sung"
                    onClick={() => {
                      setSuppMode("days");
                      setSuppDays(stepPenaltyDays(suppDays, 0.5, 0.5, 365));
                    }}
                    className="w-11 min-h-[42px] shrink-0 flex items-center justify-center border-l border-[#d6ddd5] bg-[#f7f8f5] hover:bg-stone-100 text-base font-bold text-[#13221d] cursor-pointer select-none"
                  >
                    +
                  </button>
                </div>
              </div>

              <div
                className={cn(
                  "rounded-xl border p-3 space-y-1.5 transition",
                  suppMode === "custom"
                    ? "border-[#0f4c3a] bg-[#0f4c3a]/5"
                    : "border-[#d6ddd5] bg-[#fafbf9]"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-pressed={suppMode === "custom"}
                    onClick={() => setSuppMode("custom")}
                    className="font-bold text-[#13221d] cursor-pointer"
                  >
                    Khác (nhập thủ công)
                  </button>
                  {suppMode === "custom" && (
                    <span className="text-[11px] font-semibold text-[#0f4c3a]">
                      Đang chọn
                    </span>
                  )}
                </div>
                <input
                  required={suppMode === "custom" && !hasPositiveDays(suppDays)}
                  minLength={
                    suppMode === "custom" &&
                    (!hasPositiveDays(suppDays) || suppCustom.trim().length > 0)
                      ? 3
                      : undefined
                  }
                  value={suppCustom}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSuppCustom(next);
                    if (next.trim().length > 0) {
                      setSuppMode("custom");
                    } else if (hasPositiveDays(suppDays)) {
                      setSuppMode("days");
                    }
                  }}
                  placeholder="VD: Trực vệ sinh khu vực bag drop 3 ngày..."
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-base sm:text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Lý do bổ sung xử lý phạt (bắt buộc ≥ 10 ký tự)
              </label>
              <textarea
                required
                minLength={10}
                rows={2}
                value={suppReason}
                onChange={(e) => setSuppReason(e.target.value)}
                placeholder="Nêu rõ lý do bổ sung vào phiếu phạt..."
                className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuppTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving || suppReason.trim().length < 10}
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] font-bold cursor-pointer disabled:opacity-50"
              >
                Lưu bổ sung
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
