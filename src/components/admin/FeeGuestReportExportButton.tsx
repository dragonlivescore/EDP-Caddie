"use client";

import { useMemo, useRef, useState } from "react";
import { Calendar, Download, FileSpreadsheet, Loader2, X } from "lucide-react";
import type { FeeGuestReportData } from "@/lib/fees/interface";
import { addDaysIso } from "@/lib/fees/period";
import { formatDateVi } from "@/lib/utils";

interface GuestReportJsonResponse {
  data?: {
    fileName: string;
    report: FeeGuestReportData;
  };
  error?: string;
}

interface Props {
  todayIso: string;
  periodStartDate: string;
  periodEndDate: string;
  periodLabel: string;
  teamId?: string;
  onStatusChange?: (status: {
    type: "success" | "error" | "info";
    text: string;
  }) => void;
}

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function FeeGuestReportExportButton({
  todayIso,
  periodStartDate,
  periodEndDate,
  periodLabel,
  teamId,
  onStatusChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [exporting, setExporting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const exportingRef = useRef(false);

  const yesterdayIso = useMemo(() => addDaysIso(todayIso, -1), [todayIso]);
  const last3StartIso = useMemo(() => addDaysIso(todayIso, -2), [todayIso]);
  const last7StartIso = useMemo(() => addDaysIso(todayIso, -6), [todayIso]);

  const quickPresets = useMemo(
    () => [
      { id: "today", label: "Hôm nay", start: todayIso, end: todayIso },
      {
        id: "yesterday",
        label: "Hôm qua",
        start: yesterdayIso,
        end: yesterdayIso,
      },
      { id: "last3", label: "3 ngày gần nhất", start: last3StartIso, end: todayIso },
      { id: "last7", label: "7 ngày gần nhất", start: last7StartIso, end: todayIso },
      {
        id: "period",
        label: `Cả kỳ ${periodLabel}`,
        start: periodStartDate,
        end: periodEndDate,
      },
    ],
    [
      last3StartIso,
      last7StartIso,
      periodEndDate,
      periodLabel,
      periodStartDate,
      todayIso,
      yesterdayIso,
    ]
  );

  const isSingleDay = startDate === endDate;

  const handleOpen = () => {
    setErrorText(null);
    setOpen(true);
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (exportingRef.current) return;
    if (!startDate || !endDate) {
      setErrorText("Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.");
      return;
    }
    if (startDate > endDate) {
      setErrorText("Ngày bắt đầu không được lớn hơn ngày kết thúc.");
      return;
    }

    exportingRef.current = true;
    setExporting(true);
    setErrorText(null);

    try {
      const params = new URLSearchParams();
      params.set("startDate", startDate);
      params.set("endDate", endDate);
      if (teamId) params.set("teamId", teamId);
      params.set("format", "json");

      const res = await fetch(
        `/api/fees/export-guest-report?${params.toString()}`,
        { cache: "no-store" }
      );

      const contentType = res.headers.get("content-type") ?? "";
      let json: GuestReportJsonResponse | null = null;
      if (contentType.includes("application/json")) {
        try {
          json = (await res.json()) as GuestReportJsonResponse;
        } catch {
          json = null;
        }
      }

      if (!res.ok || !json?.data?.report) {
        throw new Error(
          json?.error ||
            `Không thể tải dữ liệu Báo cáo khách hàng (HTTP ${res.status}).`
        );
      }

      const { fileName, report } = json.data;
      const { buildFeeGuestReportWorkbookBytes } = await import(
        "@/lib/excel/fee-guest-report-builder"
      );
      const bytes = await buildFeeGuestReportWorkbookBytes(report);

      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: XLSX_MIME });
      const blobUrl = URL.createObjectURL(blob);

      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = fileName;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 10_000);

      setOpen(false);
      onStatusChange?.({
        type: "success",
        text: `Đã tải file ${fileName} (${report.entries.length} lượt ký).`,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Không thể xuất file Báo cáo khách hàng.";
      setErrorText(msg);
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white text-[#08634e] border border-[#08634e]/35 text-xs sm:text-sm font-bold hover:bg-[#edf8f2] transition shadow-2xs cursor-pointer"
      >
        <FileSpreadsheet className="w-4 h-4 shrink-0" />
        <span>Báo cáo khách hàng</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleExport}
            className="bg-white rounded-2xl border border-[#dce9e1] max-w-lg w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-[#15342d]">
                <FileSpreadsheet className="w-5 h-5 shrink-0 text-[#08634e]" />
                <div>
                  <h3 className="text-base font-bold leading-tight">
                    Xuất Báo cáo khách hàng hàng ngày
                  </h3>
                  <p className="text-[11px] text-[#536d64] mt-0.5">
                    Mẫu chuẩn gồm: Họ tên, Số CD, Tên khách, Số ID (BDC), Số xe, Số hố, Phân loại &amp; Ký tên.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Nút tích nhanh thời gian theo ngày */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[#15342d] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#08634e]" />
                Chọn nhanh theo ngày
              </span>
              <div className="flex flex-wrap gap-1.5">
                {quickPresets.map((preset) => {
                  const active =
                    startDate === preset.start && endDate === preset.end;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setStartDate(preset.start);
                        setEndDate(preset.end);
                        setErrorText(null);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                        active
                          ? "bg-[#08634e] text-white border-[#08634e] shadow-2xs"
                          : "bg-[#f8fbf9] text-[#15342d] border-[#cfe5d8] hover:border-[#08634e]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tùy chọn khoảng thời gian */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="guest-report-start"
                  className="block text-xs font-semibold text-[#15342d]"
                >
                  Từ ngày
                </label>
                <input
                  id="guest-report-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setStartDate(nextStart);
                    if (endDate && nextStart > endDate) {
                      setEndDate(nextStart);
                    }
                    setErrorText(null);
                  }}
                  required
                  className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="guest-report-end"
                  className="block text-xs font-semibold text-[#15342d]"
                >
                  Đến ngày
                </label>
                <input
                  id="guest-report-end"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setErrorText(null);
                  }}
                  required
                  className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f4f8f5] border border-[#dce9e1] text-xs text-[#31594c]">
              {isSingleDay ? (
                <span>
                  Chế độ <strong>1 ngày ({formatDateVi(startDate)})</strong>:
                  xuất đủ danh sách CD theo tổ (tô vàng Tổ trưởng) giống mẫu
                  Báo cáo khách hàng hàng ngày.
                </span>
              ) : (
                <span>
                  Chế độ{" "}
                  <strong>
                    khoảng ngày ({formatDateVi(startDate)} →{" "}
                    {formatDateVi(endDate)})
                  </strong>
                  : tự thêm cột <strong>NGÀY</strong> và liệt kê các lượt đã ký
                  kèm bộ lọc Excel.
                </span>
              )}
            </div>

            {errorText && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium"
              >
                {errorText}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={exporting}
                className="px-4 py-2 rounded-xl border border-[#dce9e1] text-xs font-semibold text-[#536d64] hover:bg-[#f8fbf9] cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={exporting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#08634e] text-white text-xs font-bold hover:bg-[#0f4c3a] disabled:opacity-60 cursor-pointer"
              >
                {exporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {exporting ? "Đang tạo Excel..." : "Tải file Excel"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
