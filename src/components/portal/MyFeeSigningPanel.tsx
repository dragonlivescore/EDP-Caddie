"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  CloudOff,
  Lock,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  WifiOff,
  X,
} from "lucide-react";
import {
  FEE_CATEGORY_META,
  FEE_HOLE_OPTIONS,
  SELF_SIGN_LOOKBACK_DAYS,
  formatFeeNumber,
  isBookingFeeCategory,
  isNightFeeCategory,
} from "@/lib/fees/period";
import {
  createClientRequestId,
  enqueueOfflineFeeItem,
  flushOfflineFeeQueue,
  readOfflineFeeQueue,
  type OfflineFeeItem,
} from "@/lib/offline/fee-queue";
import { formatDateTimeVi, formatDateVi } from "@/lib/utils";
import type {
  FeeCategory,
  FeeHoles,
  FeePeriodOverview,
} from "@/types/domain";

interface Props {
  initialOverview: FeePeriodOverview;
  employeeId: string;
  cdCode: string | null;
  fullName: string;
  canSignSelf: boolean;
  isSecretary: boolean;
  todayIso: string;
  minDateIso: string;
}

const CATEGORY_PILL_STYLE: Record<FeeCategory, string> = {
  daily: "bg-[#e7f5ee] text-[#08634e] border-[#bfe3d1]",
  booking: "bg-[#eef2ff] text-[#3730a3] border-[#c7d2fe]",
  night: "bg-[#fff4d6] text-[#92400e] border-[#fde68a]",
  booking_night: "bg-purple-50 text-purple-900 border-purple-200",
};

export function MyFeeSigningPanel({
  initialOverview,
  employeeId,
  cdCode,
  fullName,
  canSignSelf,
  isSecretary,
  todayIso,
  minDateIso,
}: Props) {
  const [overview, setOverview] = useState<FeePeriodOverview>(initialOverview);
  const [isBookingChecked, setIsBookingChecked] = useState<boolean>(false);
  const [isNightChecked, setIsNightChecked] = useState<boolean>(false);
  const category: FeeCategory =
    isBookingChecked && isNightChecked
      ? "booking_night"
      : isBookingChecked
        ? "booking"
        : isNightChecked
          ? "night"
          : "daily";
  const [feeDate, setFeeDate] = useState<string>(todayIso);
  const [holes, setHoles] = useState<FeeHoles>(18);
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [offlineQueue, setOfflineQueue] = useState<OfflineFeeItem[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const isLocked = overview.periodRecord.status === "locked";
  const mySummary = overview.byCaddie[0] ?? null;
  const activeEntries = overview.entries.filter((e) => !e.isVoided);

  const refreshOverview = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/fees?periodCode=${encodeURIComponent(overview.periodCode)}&employeeId=${encodeURIComponent(employeeId)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json.data) {
        setOverview(json.data as FeePeriodOverview);
      }
    } catch {
      // ignore
    }
  }, [employeeId, overview.periodCode]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await flushOfflineFeeQueue();
      setOfflineQueue(readOfflineFeeQueue());
      if (res.synced > 0) {
        setFeedback({
          type: "success",
          text: `Đã đồng bộ thành công ${res.synced} lượt ký fee ngoại tuyến.`,
        });
        await refreshOverview();
      }
    } finally {
      setSyncing(false);
    }
  }, [refreshOverview]);

  useEffect(() => {
    setOfflineQueue(readOfflineFeeQueue());
    if (typeof window !== "undefined") {
      setIsOnline(window.navigator.onLine);
      const onOnline = () => {
        setIsOnline(true);
        void handleSync();
      };
      const onOffline = () => setIsOnline(false);
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);
      return () => {
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOffline);
      };
    }
    return undefined;
  }, [handleSync]);

  const selectedOpt =
    FEE_HOLE_OPTIONS.find((o) => o.holes === holes) ?? FEE_HOLE_OPTIONS[1];

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const clientRequestId = createClientRequestId();
    const payload = {
      employeeId,
      cdCode: cdCode ?? undefined,
      feeDate,
      feeCategory: category,
      holes,
      note: note.trim() || null,
      clientRequestId,
    };

    const label = `CD ${cdCode ?? ""} · ${fullName}`;

    if (typeof window !== "undefined" && !window.navigator.onLine) {
      const next = enqueueOfflineFeeItem({
        clientRequestId,
        employeeLabel: label,
        createdAt: new Date().toISOString(),
        payload,
      });
      setOfflineQueue(next);
      setNote("");
      setFeedback({
        type: "info",
        text: `Đang ngoại tuyến: đã lưu tạm lượt ký ${selectedOpt.label} (${selectedOpt.shortFee} fee). Tự động gửi khi có mạng.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/fees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Không thể ghi nhận ký fee");
      }
      setNote("");
      const signedDesc =
        category === "daily"
          ? "FEE HÀNG NGÀY"
          : `FEE HÀNG NGÀY + ${FEE_CATEGORY_META[category].label}`;
      setFeedback({
        type: "success",
        text: `Đã ký ${signedDesc} · ${selectedOpt.label} (${selectedOpt.shortFee} fee) ngày ${formatDateVi(feeDate)}.`,
      });
      await refreshOverview();
    } catch (err) {
      if (err instanceof TypeError) {
        const next = enqueueOfflineFeeItem({
          clientRequestId,
          employeeLabel: label,
          createdAt: new Date().toISOString(),
          payload,
        });
        setOfflineQueue(next);
        setFeedback({
          type: "info",
          text: "Mất kết nối mạng: đã lưu tạm lượt ký fee vào máy.",
        });
      } else {
        setFeedback({
          type: "error",
          text: err instanceof Error ? err.message : "Không thể ghi nhận ký fee",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (isSecretary && !canSignSelf) {
    return (
      <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f0f7f2] text-[#08634e] flex items-center justify-center shrink-0">
            <ReceiptText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#15342d]">
              Bảng tổng hợp Ký fee ({overview.periodLabel})
            </h2>
            <p className="text-xs text-[#536d64] mt-0.5">
              Vai trò <strong>Thư ký Bộ phận</strong> chỉ xem tổng hợp &amp; xuất file Excel 3 bảng toàn bộ phận, không thực hiện tự ký fee.
            </p>
          </div>
        </div>
        <Link
          href="/admin/fees"
          className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#08634e] text-white text-xs font-bold hover:bg-[#0f4c3a] shrink-0"
        >
          Mở bảng Ký fee →
        </Link>
      </section>
    );
  }

  return (
    <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-[#e5f4df] text-[#08634e] flex items-center justify-center shrink-0">
            <ReceiptText className="w-4.5 h-4.5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#15342d]">
              Ký fee cá nhân · {overview.periodLabel}
            </h2>
            <p className="text-xs font-mono text-[#536d64]">
              Chu kỳ {overview.rangeLabel}
            </p>
          </div>
        </div>
        <span
          className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
            isLocked
              ? "bg-rose-100 text-rose-800"
              : "bg-[#e3f5ea] text-[#08634e]"
          }`}
        >
          {isLocked ? "Kỳ đã khóa chốt" : "Kỳ đang mở"}
        </span>
      </div>

      {/* Offline Banner */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <span className="inline-flex items-center gap-1.5">
            {!isOnline ? (
              <WifiOff className="w-4 h-4" />
            ) : (
              <CloudOff className="w-4 h-4" />
            )}
            {!isOnline
              ? "Đang ngoại tuyến — lượt ký sẽ lưu tạm và tự đồng bộ."
              : `Có ${offlineQueue.length} lượt ký đang chờ đồng bộ.`}
          </span>
          {isOnline && offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-700 text-white font-semibold"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
              Đồng bộ
            </button>
          )}
        </div>
      )}

      {/* 3 Personal Summary Cards */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-[#fef9c3] border border-amber-300/70 p-3">
          <p className="text-[11px] text-[#854d0e] font-bold">
            Hàng ngày (Tổng)
          </p>
          <p className="text-lg font-bold font-mono text-[#854d0e] mt-0.5">
            {formatFeeNumber(mySummary?.dailyTotal ?? 0)}{" "}
            <span className="text-[11px] font-normal">
              ({mySummary?.totalHoles ?? 0} hố)
            </span>
          </p>
        </div>
        <div className="rounded-xl bg-[#f4f6ff] border border-indigo-100 p-3">
          <p className="text-[11px] text-indigo-800 font-semibold">Booking</p>
          <p className="text-lg font-bold font-mono text-indigo-800 mt-0.5">
            {formatFeeNumber(mySummary?.bookingTotal ?? 0)}
          </p>
        </div>
        <div className="rounded-xl bg-[#fffaf0] border border-amber-200/80 p-3">
          <p className="text-[11px] text-amber-800 font-semibold">Đèn đêm</p>
          <p className="text-lg font-bold font-mono text-amber-800 mt-0.5">
            {formatFeeNumber(mySummary?.nightTotal ?? 0)}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : feedback.type === "info"
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Self-Signing Form */}
      {canSignSelf && !isLocked ? (
        <form
          onSubmit={handleSign}
          className="rounded-2xl border border-[#dce9e1] bg-[#f8fbf9] p-3.5 sm:p-4 space-y-3.5"
        >
          {/* Mặc định tính vào Fee hàng ngày + 2 dấu tích lớn Booking & Đèn đêm */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-[#15342d]">
                Mặc định tính vào{" "}
                <span className="text-[#08634e] font-bold">Fee hàng ngày</span>.
                Đánh dấu nếu là lượt đặc biệt:
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={isBookingChecked}
                onClick={() => setIsBookingChecked((prev) => !prev)}
                className={`min-h-[60px] px-3.5 py-2.5 rounded-xl border-2 text-left transition flex items-center gap-3 cursor-pointer ${
                  isBookingChecked
                    ? "bg-[#eef2ff] text-[#1e1b4b] border-indigo-600 ring-2 ring-indigo-500/20 shadow-2xs"
                    : "bg-white text-[#15342d] border-[#cfe5d8] hover:border-indigo-400"
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                    isBookingChecked
                      ? "bg-indigo-600 border-indigo-600 text-white"
                      : "bg-white border-indigo-300 text-transparent"
                  }`}
                  aria-hidden="true"
                >
                  <Check className="w-4.5 h-4.5 stroke-[3]" />
                </span>
                <div>
                  <p className="text-sm font-extrabold leading-tight">
                    Fee Booking
                  </p>
                  <p className="text-[11px] text-[#536d64] mt-0.5">
                    {isBookingChecked
                      ? "Đang tích chọn · Đưa vào bảng Booking"
                      : "Tích chọn nếu là lượt Booking"}
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="checkbox"
                aria-checked={isNightChecked}
                onClick={() => setIsNightChecked((prev) => !prev)}
                className={`min-h-[60px] px-3.5 py-2.5 rounded-xl border-2 text-left transition flex items-center gap-3 cursor-pointer ${
                  isNightChecked
                    ? "bg-[#fff8e6] text-[#78350f] border-amber-500 ring-2 ring-amber-500/25 shadow-2xs"
                    : "bg-white text-[#15342d] border-[#cfe5d8] hover:border-amber-400"
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                    isNightChecked
                      ? "bg-amber-600 border-amber-600 text-white"
                      : "bg-white border-amber-400 text-transparent"
                  }`}
                  aria-hidden="true"
                >
                  <Check className="w-4.5 h-4.5 stroke-[3]" />
                </span>
                <div>
                  <p className="text-sm font-extrabold leading-tight">
                    Fee Đèn đêm
                  </p>
                  <p className="text-[11px] text-[#536d64] mt-0.5">
                    {isNightChecked
                      ? "Đang tích chọn · Đưa vào bảng Đèn đêm"
                      : "Tích chọn nếu là lượt Đèn đêm"}
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#15342d]">
                Ngày phục vụ (trong {SELF_SIGN_LOOKBACK_DAYS} ngày gần nhất)
              </label>
              <input
                type="date"
                value={feeDate}
                min={minDateIso}
                max={todayIso}
                onChange={(e) => setFeeDate(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-white text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#15342d]">
                Ghi chú (tùy chọn)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="VD: Ca sáng, sân A-B..."
                className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-white text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>
          </div>

          {/* 8 Large Hole Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {FEE_HOLE_OPTIONS.map((opt) => {
              const active = holes === opt.holes;
              return (
                <button
                  key={opt.holes}
                  type="button"
                  onClick={() => setHoles(opt.holes)}
                  className={`min-h-[50px] px-3 py-2 rounded-xl border flex items-center justify-between transition ${
                    active
                      ? "bg-[#08634e] text-white border-[#08634e] shadow-xs"
                      : "bg-white text-[#15342d] border-[#cfe5d8] hover:bg-[#f0f7f2]"
                  }`}
                >
                  <span className="text-sm font-bold">{opt.label}</span>
                  <span
                    className={`text-xs font-mono font-bold px-2 py-0.5 rounded-lg ${
                      active
                        ? "bg-white/20 text-[#f6e2b3]"
                        : "bg-[#f0f7f2] text-[#08634e]"
                    }`}
                  >
                    {opt.shortFee}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 rounded-xl bg-[#08634e] text-white text-sm font-bold hover:bg-[#0f4c3a] disabled:opacity-60 inline-flex items-center justify-center gap-2 shadow-xs transition"
          >
            <CheckCircle2 className="w-4.5 h-4.5" />
            {submitting
              ? "Đang lưu lượt ký..."
              : category === "daily"
                ? `Xác nhận ký Hàng ngày · ${selectedOpt.label} (${selectedOpt.shortFee} fee)`
                : `Xác nhận ký Hàng ngày + ${FEE_CATEGORY_META[category].shortLabel} · ${selectedOpt.label} (${selectedOpt.shortFee} fee)`}
          </button>

          <p className="text-[11px] text-[#536d64] flex items-start gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
            <span>
              Sau khi xác nhận, lượt ký được lưu cố định (không tự sửa/hủy). Nếu ký nhầm, vui lòng báo Tổ trưởng hoặc CD Master để hủy và ký lại.
            </span>
          </p>
        </form>
      ) : isLocked ? (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          Kỳ fee {overview.periodLabel} đã được khóa chốt, không thể ký bổ sung.
        </div>
      ) : null}

      {/* Recent signed entries in current period (Read-only for caddie) */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-[#15342d]">
          Lịch sử đã ký trong kỳ ({activeEntries.length} lượt hợp lệ)
        </p>
        {activeEntries.length === 0 ? (
          <p className="text-xs text-[#536d64] py-4 text-center rounded-xl bg-[#f8fbf9] border border-[#e8f0eb]">
            Chưa có lượt ký fee nào trong kỳ {overview.periodLabel}.
          </p>
        ) : (
          <div className="divide-y divide-[#e8f0eb] rounded-xl border border-[#e8f0eb] overflow-hidden">
            {activeEntries.slice(0, 12).map((entry) => (
              <div
                key={entry.id}
                className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-bold text-[#15342d]">
                      {formatDateVi(entry.feeDate)}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CATEGORY_PILL_STYLE.daily}`}
                    >
                      Hàng ngày
                    </span>
                    {isBookingFeeCategory(entry.feeCategory) && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CATEGORY_PILL_STYLE.booking}`}
                      >
                        + Booking
                      </span>
                    )}
                    {isNightFeeCategory(entry.feeCategory) && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CATEGORY_PILL_STYLE.night}`}
                      >
                        + Đèn đêm
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#536d64] truncate">
                    Ký lúc {formatDateTimeVi(entry.createdAt)}
                    {entry.note ? ` · ${entry.note}` : ""}
                  </p>
                </div>
                <span className="font-mono font-bold text-xs px-2.5 py-1 rounded-lg bg-[#fef9c3] text-[#854d0e] shrink-0">
                  {entry.holes} hố ({formatFeeNumber(entry.feeValue)})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
