"use client";

import { useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import type { FeeExcelOverviewInput } from "@/lib/excel/fees-excel-builder";

interface FeeExportJsonResponse {
  data?: {
    fileName: string;
    overview: FeeExcelOverviewInput;
  };
  error?: string;
}

interface Props {
  periodCode: string;
  teamId?: string;
  label?: string;
  className?: string;
  onStatusChange?: (status: {
    type: "success" | "error" | "info";
    text: string;
  }) => void;
}

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function FeeExcelExportButton({
  periodCode,
  teamId,
  label = "Xuất Excel 3 bảng",
  className,
  onStatusChange,
}: Props) {
  const [exporting, setExporting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const exportingRef = useRef(false);

  const handleExport = async () => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    setInlineError(null);

    try {
      const params = new URLSearchParams();
      params.set("periodCode", periodCode);
      if (teamId) params.set("teamId", teamId);
      params.set("format", "json");

      const res = await fetch(`/api/fees/export?${params.toString()}`, {
        cache: "no-store",
      });

      const contentType = res.headers.get("content-type") ?? "";
      let json: FeeExportJsonResponse | null = null;
      if (contentType.includes("application/json")) {
        try {
          json = (await res.json()) as FeeExportJsonResponse;
        } catch {
          json = null;
        }
      }

      if (!res.ok || !json?.data?.overview) {
        throw new Error(
          json?.error ||
            `Không thể tải dữ liệu xuất Excel (HTTP ${res.status}). Vui lòng thử lại.`
        );
      }

      const { fileName, overview } = json.data;
      const { buildFeePeriodWorkbookBytes } = await import(
        "@/lib/excel/fees-excel-builder"
      );
      const bytes = await buildFeePeriodWorkbookBytes(overview);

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

      // Delay revoke so iOS Safari finishes initiating download before URL is released
      window.setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 10_000);

      onStatusChange?.({
        type: "success",
        text: `Đã tạo và tải file ${fileName} (${overview.byCaddie.length} nhân sự). Nếu mở trong Zalo không tự tải, hãy mở bằng Safari hoặc Chrome.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Không thể xuất file Excel. Vui lòng thử lại.";
      setInlineError(msg);
      onStatusChange?.({
        type: "error",
        text: msg,
      });
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-stretch sm:items-start gap-1 min-w-0">
      <button
        type="button"
        onClick={handleExport}
        disabled={exporting}
        className={
          className ??
          "inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#08634e] text-white text-xs sm:text-sm font-bold hover:bg-[#0f4c3a] disabled:opacity-60 transition shadow-2xs cursor-pointer"
        }
      >
        {exporting ? (
          <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span className="truncate">
          {exporting ? "Đang tạo Excel..." : label}
        </span>
      </button>
      {!onStatusChange && inlineError && (
        <span
          role="alert"
          className="text-[11px] text-rose-700 font-medium max-w-[240px] leading-snug"
        >
          {inlineError}
        </span>
      )}
    </div>
  );
}
