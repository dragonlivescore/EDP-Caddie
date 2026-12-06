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
  ShieldAlert,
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
} from "@/lib/utils";
import type { OpsStatisticsResult } from "@/types/domain";

function shiftMonth(monthKey: string, delta: number): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  const y = m ? Number(m[1]) : new Date().getFullYear();
  const mo = m ? Number(m[2]) : new Date().getMonth() + 1;
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Bảng thống kê & lịch sử Phạt – Xin nghỉ – Xin đổi ca cho 1 CD cụ thể.
 * Dùng chung ở cả `/admin/employees/[id]` (có nút ghi nhận nhanh nếu có quyền)
 * và `/my-profile` (chế độ chỉ đọc cho chính CD).
 */
export function EmployeeOpsPanel({
  employeeId,
  cdCode,
  initialStats,
  initialMonth,
  canRecord,
}: {
  employeeId: string;
  cdCode: string | null;
  initialStats: OpsStatisticsResult;
  initialMonth: string;
  canRecord: boolean;
}) {
  const [stats, setStats] = useState<OpsStatisticsResult>(initialStats);
  const [mode, setMode] = useState<"month" | "custom">("month");
  const [month, setMonth] = useState(initialMonth);
  const [fromDate, setFromDate] = useState(initialStats.fromDate);
  const [toDate, setToDate] = useState(initialStats.toDate);
  const [loading, setLoading] = useState(false);

  // Inline quick-add form for managers
  const [quickForm, setQuickForm] = useState<"none" | "leave" | "shift_swap" | "penalty">("none");
  const [dateVal, setDateVal] = useState(getTodayIsoLocal());
  const [violation, setViolation] = useState("");
  const [days, setDays] = useState("1");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const summary = stats.byCaddie[0] ?? {
    penaltyCount: 0,
    totalPenaltyDays: 0,
    leaveCount: 0,
    shiftSwapCount: 0,
    swapSupportCount: 0,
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
        const json = (await res.json()) as { data?: OpsStatisticsResult };
        if (res.ok && json.data) {
          setStats(json.data);
          setFromDate(json.data.fromDate);
          setToDate(json.data.toDate);
        }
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
    setSaving(true);
    setMsg(null);
    try {
      const endpoint =
        quickForm === "penalty" ? "/api/ops/penalties" : "/api/ops/attendance";
      const payload =
        quickForm === "penalty"
          ? {
              employeeId,
              incidentDate: dateVal,
              violationContent: violation,
              penaltyDays: Number(days),
              notes: note || null,
            }
          : {
              employeeId,
              markType: quickForm,
              markDate: dateVal,
              note: note || null,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Lưu thất bại" });
        return;
      }
      setMsg({
        type: "ok",
        text:
          quickForm === "penalty"
            ? `Đã ghi nhận phạt (${days} ngày) cho CD ${cdCode ?? ""}.`
            : `Đã đánh dấu ${quickForm === "leave" ? "Xin nghỉ" : "Xin đổi ca"} ngày ${formatDateVi(dateVal)}.`,
      });
      setQuickForm("none");
      setViolation("");
      setNote("");
      void loadRange({ m: mode, mk: month, f: fromDate, t: toDate });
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
                  setQuickForm("penalty");
                  setDateVal(getTodayIsoLocal());
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-50 text-red-800 border border-red-200 hover:bg-red-100 cursor-pointer"
              >
                <Gavel className="w-3.5 h-3.5" />+ Ghi Phạt
              </button>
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
                    ? "Đánh dấu Xin nghỉ (không cần duyệt)"
                    : "Đánh dấu Xin đổi ca (không cần duyệt)"}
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
                <div>
                  <label className="block font-semibold mb-1">
                    Số ngày bị phạt
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="365"
                    required
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white font-mono"
                  />
                </div>
              )}
            </div>

            {quickForm === "penalty" && (
              <div>
                <label className="block font-semibold mb-1">Nội dung lỗi (*)</label>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {COMMON_VIOLATION_SUGGESTIONS.slice(0, 3).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setViolation(s)}
                      className="px-2 py-0.5 rounded-full bg-white border border-[#d6ddd5] text-[10px] hover:border-red-300 cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <input
                  required
                  value={violation}
                  onChange={(e) => setViolation(e.target.value)}
                  placeholder="Nhập nội dung lỗi vi phạm..."
                  className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white"
                />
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

        {/* KPI Cards for this CD */}
        <div className={cn("grid grid-cols-2 sm:grid-cols-5 gap-2.5", loading && "opacity-60")}>
          <div className="rounded-xl bg-red-50/70 border border-red-100 p-3">
            <p className="text-[11px] text-red-700">Lần phạt</p>
            <p className="text-xl font-bold font-mono text-red-800 mt-0.5">
              {summary.penaltyCount}
            </p>
          </div>
          <div className="rounded-xl bg-red-50/70 border border-red-100 p-3">
            <p className="text-[11px] text-red-700">Ngày bị phạt</p>
            <p className="text-xl font-bold font-mono text-red-800 mt-0.5">
              {summary.totalPenaltyDays}
            </p>
          </div>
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
          <div className="col-span-2 sm:col-span-1 rounded-xl bg-emerald-50/80 border border-emerald-100 p-3">
            <p className="text-[11px] text-emerald-800">Hỗ trợ đổi ca</p>
            <p className="text-xl font-bold font-mono text-emerald-900 mt-0.5">
              +{summary.swapSupportCount}
            </p>
          </div>
        </div>

        {summary.hasAlert && (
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
      <div className="grid md:grid-cols-2 gap-4">
        {/* Penalties */}
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-2xs space-y-3">
          <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
            <Gavel className="w-4 h-4 text-red-700" />
            Chi tiết Phạt ({stats.penalties.length})
          </h3>
          <div className="divide-y divide-[#eef1ed] text-xs">
            {stats.penalties.map((p) => (
              <div key={p.id} className="py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[#54665f] inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {formatDateVi(p.incidentDate)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-mono font-bold text-[11px]">
                    {formatPenaltyDays(p.penaltyDays)}
                  </span>
                </div>
                <p className="font-medium text-[#13221d]">{p.violationContent}</p>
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

        {/* Leave & Shift Swap */}
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-2xs space-y-3">
          <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
            <ArrowLeftRight className="w-4 h-4 text-[#0f4c3a]" />
            Xin nghỉ &amp; Xin đổi ca ({stats.attendanceMarks.length})
          </h3>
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
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 font-bold text-[10px]">
                        XIN ĐỔI CA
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
                Chưa có lượt xin nghỉ hoặc xin đổi ca nào trong kỳ này.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
