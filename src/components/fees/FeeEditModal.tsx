"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Pencil,
  Save,
  X,
} from "lucide-react";
import {
  FEE_CATEGORY_META,
  FEE_HOLE_OPTIONS,
  SELF_SIGN_LOOKBACK_DAYS,
  SELF_VOID_WINDOW_MINUTES,
  addDaysIso,
  isBookingFeeCategory,
  isNightFeeCategory,
} from "@/lib/fees/period";
import { formatDateTimeVi, formatDateVi } from "@/lib/utils";
import type { FeeCategory, FeeEntryView, FeeHoles } from "@/types/domain";

export interface FeeEditModalProps {
  entry: FeeEntryView;
  todayIso: string;
  minDateIso: string;
  enforceSelfWindow: boolean;
  remainingMinutes?: number;
  showEmployeeHeader?: boolean;
  onClose: () => void;
  onSaved: (updated: FeeEntryView, warnings: string[]) => Promise<void> | void;
}

export function FeeEditModal({
  entry,
  todayIso,
  minDateIso,
  enforceSelfWindow,
  remainingMinutes = 0,
  showEmployeeHeader = false,
  onClose,
  onSaved,
}: FeeEditModalProps) {
  const [feeDate, setFeeDate] = useState<string>(entry.feeDate);
  const [holes, setHoles] = useState<FeeHoles>(entry.holes);
  const [isBookingChecked, setIsBookingChecked] = useState<boolean>(
    isBookingFeeCategory(entry.feeCategory)
  );
  const [isNightChecked, setIsNightChecked] = useState<boolean>(
    isNightFeeCategory(entry.feeCategory)
  );
  const [guestName, setGuestName] = useState<string>(entry.guestName ?? "");
  const [bdcLast4, setBdcLast4] = useState<string>(entry.bdcLast4 ?? "");
  const [cartNumber, setCartNumber] = useState<string>(entry.cartNumber ?? "");
  const [note, setNote] = useState<string>(entry.note ?? "");

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [remoteBdcDuplicateCount, setRemoteBdcDuplicateCount] =
    useState<number>(0);

  const submitLockRef = useRef(false);
  const yesterdayIso = useMemo(() => addDaysIso(todayIso, -1), [todayIso]);

  const feeCategory: FeeCategory =
    isBookingChecked && isNightChecked
      ? "booking_night"
      : isBookingChecked
        ? "booking"
        : isNightChecked
          ? "night"
          : "daily";

  const selectedOpt =
    FEE_HOLE_OPTIONS.find((o) => o.holes === holes) ?? FEE_HOLE_OPTIONS[1];

  const bdcTrimmed = bdcLast4.trim();

  // Kiểm tra trùng BDC trong cùng ngày feeDate (loại trừ chính lượt đang sửa)
  useEffect(() => {
    if (!bdcTrimmed || !/^\d{1,4}$/.test(bdcTrimmed) || !feeDate) {
      setRemoteBdcDuplicateCount(0);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          checkBdc: bdcTrimmed,
          feeDate,
          excludeEntryId: entry.id,
        });
        const res = await fetch(`/api/fees?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: { duplicateCount?: number };
        };
        if (!controller.signal.aborted) {
          setRemoteBdcDuplicateCount(json.data?.duplicateCount ?? 0);
        }
      } catch {
        // Non-blocking check
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [bdcTrimmed, feeDate, entry.id]);

  // Đóng bằng phím Escape
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/fees", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryId: entry.id,
          feeDate,
          feeCategory,
          holes,
          note: note.trim() || null,
          guestName: guestName.trim() || null,
          bdcLast4: bdcTrimmed || null,
          cartNumber: cartNumber.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: FeeEntryView;
        warnings?: string[];
        error?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || "Không thể cập nhật lượt ký fee.");
      }
      await onSaved(json.data, json.warnings ?? []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Không thể cập nhật lượt ký fee."
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#dce9e1] p-4 sm:p-5 space-y-4 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-[#08634e]">
            <Pencil className="w-5 h-5 shrink-0" />
            <div>
              <h3 className="text-base font-bold text-[#15342d]">
                Sửa lượt ký fee
              </h3>
              <p className="text-[11px] text-[#536d64]">
                {showEmployeeHeader && (
                  <>
                    <strong className="text-[#15342d]">
                      CD {entry.employeeCdCode ?? entry.employeeCode} ·{" "}
                      {entry.employeeName}
                    </strong>{" "}
                    ·{" "}
                  </>
                )}
                Ký lúc {formatDateTimeVi(entry.createdAt)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer disabled:opacity-50"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Countdown banner for self-edit 15-minute window */}
        {enforceSelfWindow && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {remainingMinutes > 0 ? (
                <>
                  Còn <strong>{remainingMinutes} phút</strong> để tự sửa hoặc
                  hủy lượt ký này (giới hạn {SELF_VOID_WINDOW_MINUTES} phút kể
                  từ lúc ký).
                </>
              ) : (
                <>
                  Thời hạn tự sửa ({SELF_VOID_WINDOW_MINUTES} phút) có thể đã
                  hết. Nếu không lưu được, vui lòng báo Tổ trưởng hoặc CD
                  Master.
                </>
              )}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* 1. Ngày phục vụ */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label
              htmlFor="edit-fee-date"
              className="text-xs font-semibold text-[#15342d]"
            >
              Ngày phục vụ
              {enforceSelfWindow
                ? ` (trong ${SELF_SIGN_LOOKBACK_DAYS} ngày gần nhất)`
                : ""}
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFeeDate(todayIso)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                  feeDate === todayIso
                    ? "bg-[#08634e] text-white border-[#08634e]"
                    : "bg-white text-[#15342d] border-[#cfe5d8] hover:bg-[#f0f7f2]"
                }`}
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setFeeDate(yesterdayIso)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                  feeDate === yesterdayIso
                    ? "bg-[#08634e] text-white border-[#08634e]"
                    : "bg-white text-[#15342d] border-[#cfe5d8] hover:bg-[#f0f7f2]"
                }`}
              >
                Hôm qua
              </button>
            </div>
          </div>
          <input
            id="edit-fee-date"
            type="date"
            value={feeDate}
            min={enforceSelfWindow ? minDateIso : undefined}
            max={enforceSelfWindow ? todayIso : undefined}
            onChange={(e) => setFeeDate(e.target.value)}
            required
            className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
          />
          {feeDate !== todayIso && (
            <p className="text-[11px] text-sky-800 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              Đang chọn <strong>Fee ngày {formatDateVi(feeDate)}</strong> (khác
              hôm nay {formatDateVi(todayIso)}).
            </p>
          )}
        </div>

        {/* 2. Hệ số / Số hố */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-[#15342d]">
            Hệ số / Số hố ({selectedOpt.label} = {selectedOpt.shortFee} fee)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {FEE_HOLE_OPTIONS.map((opt) => {
              const active = holes === opt.holes;
              return (
                <button
                  key={opt.holes}
                  type="button"
                  onClick={() => setHoles(opt.holes)}
                  className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between transition cursor-pointer ${
                    active
                      ? "bg-[#08634e] text-white border-[#08634e] shadow-xs"
                      : "bg-white text-[#15342d] border-[#cfe5d8] hover:bg-[#f0f7f2]"
                  }`}
                >
                  <span className="text-xs font-bold">{opt.label}</span>
                  <span
                    className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded-md ${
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
        </div>

        {/* 3. Đánh dấu Booking & Đèn đêm */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-[#15342d]">
            Phân loại thêm (Booking / Đèn đêm)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              role="checkbox"
              aria-checked={isBookingChecked}
              onClick={() => setIsBookingChecked((prev) => !prev)}
              className={`min-h-[52px] px-3 py-2 rounded-xl border-2 text-left transition flex items-center gap-2.5 cursor-pointer ${
                isBookingChecked
                  ? "bg-[#eef2ff] text-[#1e1b4b] border-indigo-600 ring-2 ring-indigo-500/20"
                  : "bg-white text-[#15342d] border-[#cfe5d8] hover:border-indigo-400"
              }`}
            >
              <span
                className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                  isBookingChecked
                    ? "bg-indigo-600 border-indigo-600 text-white"
                    : "bg-white border-indigo-300 text-transparent"
                }`}
                aria-hidden="true"
              >
                <Check className="w-4 h-4 stroke-[3]" />
              </span>
              <div>
                <p className="text-xs font-extrabold leading-tight">
                  Fee Booking
                </p>
                <p className="text-[10px] text-[#536d64] mt-0.5">
                  {isBookingChecked ? "Đang đánh dấu Booking" : "Bấm để đánh dấu"}
                </p>
              </div>
            </button>

            <button
              type="button"
              role="checkbox"
              aria-checked={isNightChecked}
              onClick={() => setIsNightChecked((prev) => !prev)}
              className={`min-h-[52px] px-3 py-2 rounded-xl border-2 text-left transition flex items-center gap-2.5 cursor-pointer ${
                isNightChecked
                  ? "bg-[#fff8e6] text-[#78350f] border-amber-500 ring-2 ring-amber-500/25"
                  : "bg-white text-[#15342d] border-[#cfe5d8] hover:border-amber-400"
              }`}
            >
              <span
                className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                  isNightChecked
                    ? "bg-amber-600 border-amber-600 text-white"
                    : "bg-white border-amber-400 text-transparent"
                }`}
                aria-hidden="true"
              >
                <Check className="w-4 h-4 stroke-[3]" />
              </span>
              <div>
                <p className="text-xs font-extrabold leading-tight">
                  Fee Đèn đêm
                </p>
                <p className="text-[10px] text-[#536d64] mt-0.5">
                  {isNightChecked ? "Đang đánh dấu Đèn đêm" : "Bấm để đánh dấu"}
                </p>
              </div>
            </button>
          </div>
          <p className="text-[11px] text-[#536d64]">
            Loại áp dụng:{" "}
            <strong className="text-[#15342d]">
              {FEE_CATEGORY_META[feeCategory].label}
            </strong>
          </p>
        </div>

        {/* 4. Tên khách / 4 số cuối BDC / Số xe */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <label
              htmlFor="edit-fee-guest-name"
              className="block text-xs font-semibold text-[#15342d]"
            >
              Tên khách
            </label>
            <input
              id="edit-fee-guest-name"
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              maxLength={120}
              placeholder="VD: Anh Minh..."
              className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="edit-fee-bdc"
              className="block text-xs font-semibold text-[#15342d]"
            >
              4 số cuối BDC
            </label>
            <input
              id="edit-fee-bdc"
              type="text"
              inputMode="numeric"
              value={bdcLast4}
              onChange={(e) =>
                setBdcLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
              }
              maxLength={4}
              placeholder="VD: 1234"
              className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="edit-fee-cart"
              className="block text-xs font-semibold text-[#15342d]"
            >
              Số xe
            </label>
            <input
              id="edit-fee-cart"
              type="text"
              value={cartNumber}
              onChange={(e) => setCartNumber(e.target.value)}
              maxLength={32}
              placeholder="VD: 12, B05..."
              className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
            />
          </div>
        </div>

        {remoteBdcDuplicateCount > 0 && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <span>
              <strong>Cảnh báo trùng số BDC:</strong> Số BDC{" "}
              <strong className="font-mono">{bdcTrimmed}</strong> đã xuất hiện ở{" "}
              {remoteBdcDuplicateCount} lượt khác trong{" "}
              <strong>Fee ngày {formatDateVi(feeDate)}</strong>.
            </span>
          </div>
        )}

        {/* 5. Ghi chú */}
        <div className="space-y-1">
          <label
            htmlFor="edit-fee-note"
            className="block text-xs font-semibold text-[#15342d]"
          >
            Ghi chú (tùy chọn)
          </label>
          <input
            id="edit-fee-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="VD: Ca sáng, sân A-B..."
            className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
          />
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] rounded-xl border border-[#dce9e1] text-sm font-semibold text-[#536d64] hover:bg-[#f8fbf9] cursor-pointer disabled:opacity-50"
          >
            Quay lại
          </button>
          <button
            type="submit"
            disabled={submitting || !feeDate}
            className="min-h-[44px] rounded-xl bg-[#08634e] text-white text-sm font-bold hover:bg-[#0f4c3a] disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {submitting ? "Đang lưu..." : "Lưu thay đổi"}
          </button>
        </div>
      </form>
    </div>
  );
}
