"use client";

import {
  ArrowLeftRight,
  CalendarOff,
  Gavel,
  Repeat2,
  ShieldAlert,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { PENALTY_STATUS_OPTIONS } from "@/lib/ops/penalty-status";
import { COMMON_VIOLATION_SUGGESTIONS } from "@/lib/ops/violation-presets";
import { cn, formatDateVi, getTodayIsoLocal } from "@/lib/utils";
import type {
  EmployeeViewModel,
  PenaltyMode,
  PenaltyRecordView,
  PenaltyStatus,
} from "@/types/domain";
import type { CaddieChangeCase, QuickActionType, VoidTargetState } from "./types";

export function OpsModals({
  quickOpen,
  onCloseQuick,
  quickType,
  setQuickType,
  caddieChangeCase,
  setCaddieChangeCase,
  quickCdSearch,
  setQuickCdSearch,
  selectedEmpId,
  setSelectedEmpId,
  selectedEmp,
  quickCdMatches,
  actionDate,
  setActionDate,
  violationContent,
  setViolationContent,
  penaltyMode,
  setPenaltyMode,
  penaltyDays,
  setPenaltyDays,
  customHandling,
  setCustomHandling,
  violationStatus,
  setViolationStatus,
  actionNote,
  setActionNote,
  partnerSearch,
  setPartnerSearch,
  setPartnerEmpId,
  selectedPartner,
  partnerMatches,
  submitting,
  quickError,
  onSubmitQuick,
  suppTarget,
  onCloseSupp,
  suppMode,
  setSuppMode,
  suppDays,
  setSuppDays,
  suppCustom,
  setSuppCustom,
  suppReason,
  setSuppReason,
  suppError,
  onSubmitSupp,
  voidTarget,
  onCloseVoid,
  voidReason,
  setVoidReason,
  voidError,
  onSubmitVoid,
}: {
  quickOpen: boolean;
  onCloseQuick: () => void;
  quickType: QuickActionType;
  setQuickType: (t: QuickActionType) => void;
  caddieChangeCase: CaddieChangeCase;
  setCaddieChangeCase: (c: CaddieChangeCase) => void;
  quickCdSearch: string;
  setQuickCdSearch: (v: string) => void;
  selectedEmpId: string;
  setSelectedEmpId: (v: string) => void;
  selectedEmp: EmployeeViewModel | null;
  quickCdMatches: EmployeeViewModel[];
  actionDate: string;
  setActionDate: (v: string) => void;
  violationContent: string;
  setViolationContent: (v: string) => void;
  penaltyMode: PenaltyMode;
  setPenaltyMode: (m: PenaltyMode) => void;
  penaltyDays: string;
  setPenaltyDays: (v: string) => void;
  customHandling: string;
  setCustomHandling: (v: string) => void;
  violationStatus: PenaltyStatus;
  setViolationStatus: (s: PenaltyStatus) => void;
  actionNote: string;
  setActionNote: (v: string) => void;
  partnerSearch: string;
  setPartnerSearch: (v: string) => void;
  setPartnerEmpId: (v: string) => void;
  selectedPartner: EmployeeViewModel | null;
  partnerMatches: EmployeeViewModel[];
  submitting: boolean;
  quickError: string | null;
  onSubmitQuick: (e: React.FormEvent) => void;
  suppTarget: PenaltyRecordView | null;
  onCloseSupp: () => void;
  suppMode: PenaltyMode;
  setSuppMode: (m: PenaltyMode) => void;
  suppDays: string;
  setSuppDays: (v: string) => void;
  suppCustom: string;
  setSuppCustom: (v: string) => void;
  suppReason: string;
  setSuppReason: (v: string) => void;
  suppError: string | null;
  onSubmitSupp: (e: React.FormEvent) => void;
  voidTarget: VoidTargetState | null;
  onCloseVoid: () => void;
  voidReason: string;
  setVoidReason: (v: string) => void;
  voidError: string | null;
  onSubmitVoid: (e: React.FormEvent) => void;
}) {
  return (
    <>
      {/* QUICK MARK MODAL (Mobile bottom sheet / Desktop modal) */}
      {quickOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#e3e8e2] max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#eef1ed]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#13221d]">
                  Đánh dấu Phạt · Xin nghỉ · Đổi ca · Đổi CD
                </h2>
                <p className="text-[11px] text-[#54665f]">
                  Ghi nhận trực tiếp (không cần duyệt đơn) — Tự động cập nhật thống kê tháng
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseQuick}
                className="w-9 h-9 rounded-xl bg-stone-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Type Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-4">
              {[
                {
                  id: "leave",
                  label: "Xin nghỉ",
                  icon: CalendarOff,
                  activeCls: "bg-amber-600 text-white",
                },
                {
                  id: "shift_swap",
                  label: "Xin đổi ca",
                  icon: ArrowLeftRight,
                  activeCls: "bg-sky-700 text-white",
                },
                {
                  id: "caddie_change",
                  label: "Đổi CD (khách)",
                  icon: Repeat2,
                  activeCls: "bg-violet-700 text-white",
                },
                {
                  id: "penalty",
                  label: "Ghi Phạt",
                  icon: Gavel,
                  activeCls: "bg-red-700 text-white",
                },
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

            <form
              onSubmit={onSubmitQuick}
              className="space-y-4 text-xs sm:text-sm"
            >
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
                          {selectedEmp.teamName || "—"} · Hạng{" "}
                          {selectedEmp.caddieGrade || "—"}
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
                  2.{" "}
                  {quickType === "penalty"
                    ? "Ngày mắc lỗi (*)"
                    : "Ngày phát sinh (*)"}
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
                        inputMode="decimal"
                        step="0.1"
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
                        minLength={3}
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
                      {COMMON_VIOLATION_SUGGESTIONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setViolationContent(preset)}
                          className={cn(
                            "px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer text-left",
                            violationContent === preset
                              ? "bg-red-700 text-white border-red-700"
                              : "bg-[#fafbf9] border-[#d6ddd5] text-[#31443d] hover:bg-red-50 hover:border-red-200"
                          )}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <textarea
                      required
                      minLength={3}
                      rows={3}
                      value={violationContent}
                      onChange={(e) => setViolationContent(e.target.value)}
                      placeholder="Ghi rõ nội dung lỗi vi phạm (tối thiểu 3 ký tự)..."
                      className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#13221d] mb-1.5">
                      5. Trạng thái lỗi vi phạm (*)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {PENALTY_STATUS_OPTIONS.map((opt) => {
                        const active = violationStatus === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setViolationStatus(opt.value)}
                            className={cn(
                              "px-3 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer text-center",
                              active
                                ? `${opt.activeButtonClass} shadow-xs`
                                : "bg-white border-[#d6ddd5] text-[#13221d] hover:bg-stone-50"
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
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
                        <CdCodeBadge
                          code={selectedPartner.cdCode}
                          size="sm"
                          variant="soft"
                        />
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
                                <CdCodeBadge
                                  code={p.cdCode}
                                  size="sm"
                                  variant="soft"
                                />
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

              {/* Step 3C: Caddie Change Case checkboxes (when serving guest) */}
              {quickType === "caddie_change" && (
                <div>
                  <label className="block text-xs font-bold text-[#13221d] mb-1.5">
                    3. Trường hợp đổi Caddie khi đi phục vụ khách (*)
                  </label>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <label
                      className={cn(
                        "flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition select-none",
                        caddieChangeCase === "caddie_change_guest"
                          ? "bg-rose-50 border-rose-400 text-rose-950 ring-1 ring-rose-300"
                          : "bg-white border-[#d6ddd5] text-[#13221d] hover:bg-stone-50"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={caddieChangeCase === "caddie_change_guest"}
                        onChange={() => setCaddieChangeCase("caddie_change_guest")}
                        className="mt-0.5 w-4 h-4 rounded accent-rose-700 shrink-0"
                      />
                      <div>
                        <p className="text-xs font-bold">Bị khách đổi</p>
                        <p className="text-[11px] opacity-80">
                          Khách yêu cầu đổi caddie trong lúc phục vụ
                        </p>
                      </div>
                    </label>

                    <label
                      className={cn(
                        "flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition select-none",
                        caddieChangeCase === "caddie_change_self"
                          ? "bg-violet-50 border-violet-400 text-violet-950 ring-1 ring-violet-300"
                          : "bg-white border-[#d6ddd5] text-[#13221d] hover:bg-stone-50"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={caddieChangeCase === "caddie_change_self"}
                        onChange={() => setCaddieChangeCase("caddie_change_self")}
                        className="mt-0.5 w-4 h-4 rounded accent-violet-700 shrink-0"
                      />
                      <div>
                        <p className="text-xs font-bold">Xin đổi</p>
                        <p className="text-[11px] opacity-80">
                          Caddie chủ động xin đổi khi đang phục vụ khách
                        </p>
                      </div>
                    </label>
                  </div>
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
                        : quickType === "caddie_change"
                          ? "VD: Hố số 7 khách yêu cầu đổi / CD bị mệt xin đổi..."
                          : "VD: Đã nhắc nhở trực tiếp..."
                  }
                  className="w-full px-3 py-2.5 text-base sm:text-sm rounded-xl border border-[#d6ddd5]"
                />
              </div>

              {quickError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="font-medium">{quickError}</span>
                </div>
              )}

              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCloseQuick}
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
                        : quickType === "caddie_change"
                          ? "bg-violet-700 hover:bg-violet-800"
                          : "bg-[#0f4c3a] hover:bg-[#145a44]"
                  )}
                >
                  {submitting
                    ? "Đang lưu..."
                    : quickType === "penalty"
                      ? "Lưu biên bản Phạt"
                      : quickType === "shift_swap"
                        ? "Xác nhận đánh dấu Đổi ca"
                        : quickType === "caddie_change"
                          ? caddieChangeCase === "caddie_change_guest"
                            ? "Lưu: Bị khách đổi CD"
                            : "Lưu: Xin đổi CD"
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
            onSubmit={onSubmitSupp}
            className="bg-white max-w-md w-full rounded-2xl border border-[#e3e8e2] p-5 shadow-2xl space-y-4 text-xs"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Bổ sung xử lý phạt vào phiếu
            </h3>
            <p className="text-[#54665f] bg-[#f7f8f5] p-3 rounded-xl border border-[#e3e8e2]">
              CD <strong className="font-mono">{suppTarget.employeeCdCode}</strong> —{" "}
              <strong>{suppTarget.employeeName}</strong> (
              {formatDateVi(suppTarget.incidentDate)})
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
                <label className="block font-bold mb-1">
                  Số ngày phạt bổ sung (*)
                </label>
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
            {suppError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-medium">{suppError}</span>
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCloseSupp}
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
            onSubmit={onSubmitVoid}
            className="bg-white max-w-md w-full rounded-2xl border border-[#e3e8e2] p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Hủy bản ghi nhập nhầm
            </h3>
            <p className="text-xs text-[#54665f]">
              Bản ghi:{" "}
              <strong className="text-[#13221d]">{voidTarget.label}</strong>
              <br />
              Hệ thống không xóa cứng mà đánh dấu hủy kèm lý do vào Nhật ký hệ thống.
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
            {voidError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-medium">{voidError}</span>
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCloseVoid}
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
    </>
  );
}
