"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import { cn } from "@/lib/utils";
import type {
  AssessmentAssignmentListItem,
  AssessmentCycleView,
} from "@/types/domain";
import type { MonthlyBatchEvaluationItem } from "@/lib/assessments/interface";

interface PreviewRow {
  rowNumber: number;
  cdCode: string | null;
  employeeCode: string;
  employeeName: string;
  teamName: string | null;
  contractLabel: string;
  status: "valid" | "skipped_empty" | "error";
  errors: string[];
  scores: {
    M1: number | null;
    M2: number | null;
    M3: number | null;
    M4: number | null;
    M5: number | null;
  };
  bonusAwarded: boolean;
  bonusNote: string | null;
  generalComment: string | null;
  previewScore: number | null;
}

interface PreviewData {
  totalDataRows: number;
  validCount: number;
  skippedEmptyCount: number;
  errorCount: number;
  rows: PreviewRow[];
  validItems: MonthlyBatchEvaluationItem[];
}

export function MonthlyExcelImportModal({
  open,
  cycle,
  teamFilter,
  onClose,
  onImported,
}: {
  open: boolean;
  cycle: AssessmentCycleView;
  teamFilter: string;
  onClose: () => void;
  onImported: (
    updatedAssignments: AssessmentAssignmentListItem[],
    savedCount: number,
    submitted: boolean
  ) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>("");
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [rowFilter, setRowFilter] = useState<"all" | "error" | "valid">("all");
  const [submitOnImport, setSubmitOnImport] = useState<boolean>(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const templateHref = `/api/assessments/cycles/${cycle.id}/monthly-excel${
    teamFilter && teamFilter !== "all"
      ? `?teamId=${encodeURIComponent(teamFilter)}`
      : ""
  }`;

  async function handleFileSelected(file: File | null) {
    if (!file) return;
    setSelectedFileName(file.name);
    setErrorMsg(null);
    setPreview(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", "preview");

      const res = await fetch(
        `/api/assessments/cycles/${cycle.id}/monthly-excel`,
        {
          method: "POST",
          body: fd,
        }
      );
      const json = (await res.json()) as {
        data?: { preview: PreviewData };
        error?: string;
      };
      if (!res.ok || !json.data?.preview) {
        setErrorMsg(json.error || "Không thể đọc file Excel. Vui lòng kiểm tra lại định dạng.");
        return;
      }
      setPreview(json.data.preview);
      setRowFilter(json.data.preview.errorCount > 0 ? "error" : "all");
    } catch {
      setErrorMsg("Lỗi kết nối khi kiểm tra file Excel.");
    } finally {
      setBusy(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleConfirmImport() {
    if (!preview || preview.errorCount > 0 || preview.validItems.length === 0) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      // Gọi thẳng PUT /monthly-batch với danh sách đã kiểm duyệt để tối ưu tốc độ & subrequests
      const res = await fetch(
        `/api/assessments/cycles/${cycle.id}/monthly-batch`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            submit: submitOnImport,
            items: preview.validItems,
          }),
        }
      );
      const json = (await res.json()) as {
        data?: {
          savedCount: number;
          assignments: AssessmentAssignmentListItem[];
        };
        error?: string;
      };
      if (!res.ok || !json.data) {
        setErrorMsg(json.error || "Không thể nhập dữ liệu đánh giá lên hệ thống.");
        return;
      }
      onImported(json.data.assignments, json.data.savedCount, submitOnImport);
      setPreview(null);
      setSelectedFileName("");
      onClose();
    } catch {
      setErrorMsg("Lỗi kết nối khi lưu điểm từ Excel.");
    } finally {
      setBusy(false);
    }
  }

  const displayedRows = (preview?.rows ?? []).filter((r) => {
    if (rowFilter === "error") return r.status === "error";
    if (rowFilter === "valid") return r.status === "valid";
    return true;
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        className="bg-white rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#e3e8e2] bg-[#f7f8f5] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[#13221d] truncate">
                Nhập Excel Đánh giá Hàng loạt — {cycle.name}
              </h3>
              <p className="text-[11px] text-[#54665f]">
                Tải file mẫu điền sẵn danh sách CD, nhập điểm 6 nhóm trên Excel rồi tải lên hệ thống.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-stone-200/70 text-[#54665f] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Step 1: Download Template & Upload File */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#cde3d8] bg-[#f3f9f6] p-4 space-y-2.5">
              <p className="text-xs font-bold text-[#0f4c3a]">
                Bước 1. Tải file Excel mẫu (đã điền sẵn danh sách CD)
              </p>
              <p className="text-[11px] text-[#54665f] leading-relaxed">
                File bao gồm Số CD, Tổ, Hình thức (Full-time / Part-time), tóm tắt Phạt/Nghỉ/Đổi ca/Đổi CD, 6 nhóm đánh giá, cột Ghi chú và công thức tự tính điểm. Nếu đã có điểm mặc định tháng trước, file sẽ điền sẵn để anh/chị chỉ cần sửa người thay đổi.
              </p>
              <a
                href={templateHref}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#0f4c3a] text-[#0f4c3a] text-xs font-bold hover:bg-[#e6f3ec] transition"
              >
                <Download className="w-4 h-4" />
                Tải file Excel mẫu (.xlsx)
              </a>
            </div>

            <div className="rounded-2xl border border-dashed border-[#0f4c3a]/40 bg-[#fafbf9] p-4 space-y-2.5 flex flex-col justify-between">
              <div>
                <p className="text-xs font-bold text-[#13221d]">
                  Bước 2. Chọn file Excel đã chấm để kiểm tra &amp; tải lên
                </p>
                <p className="text-[11px] text-[#54665f] mt-1">
                  Hệ thống tự động kiểm tra mã CD, thang điểm 1–5, lý do khen thưởng (bắt buộc khi chọn Có) và quyền tổ chính trước khi lưu.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  disabled={busy}
                  onChange={(e) =>
                    void handleFileSelected(e.target.files?.[0] ?? null)
                  }
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  {selectedFileName ? "Chọn file Excel khác" : "Chọn file Excel (.xlsx)"}
                </button>
                {selectedFileName && (
                  <span className="text-[11px] font-mono text-[#54665f] truncate max-w-[210px]">
                    {selectedFileName}
                  </span>
                )}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Step 2: Validation Preview */}
          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-3">
                  <p className="text-[11px] text-[#54665f]">Tổng dòng dữ liệu</p>
                  <p className="text-lg font-bold font-mono text-[#13221d]">
                    {preview.totalDataRows}
                  </p>
                </div>
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                  <p className="text-[11px] text-emerald-900">Hợp lệ sẵn sàng nhập</p>
                  <p className="text-lg font-bold font-mono text-emerald-900">
                    {preview.validCount}
                  </p>
                </div>
                <div className="rounded-xl bg-stone-50 border border-stone-200 p-3">
                  <p className="text-[11px] text-stone-700">Bỏ trống (Bỏ qua)</p>
                  <p className="text-lg font-bold font-mono text-stone-700">
                    {preview.skippedEmptyCount}
                  </p>
                </div>
                <div
                  className={cn(
                    "rounded-xl border p-3",
                    preview.errorCount > 0
                      ? "bg-red-50 border-red-200"
                      : "bg-[#f7f8f5] border-[#e3e8e2]"
                  )}
                >
                  <p
                    className={cn(
                      "text-[11px]",
                      preview.errorCount > 0 ? "text-red-900 font-bold" : "text-[#54665f]"
                    )}
                  >
                    Dòng lỗi cần sửa
                  </p>
                  <p
                    className={cn(
                      "text-lg font-bold font-mono",
                      preview.errorCount > 0 ? "text-red-800" : "text-[#13221d]"
                    )}
                  >
                    {preview.errorCount}
                  </p>
                </div>
              </div>

              {preview.errorCount > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    Có <strong>{preview.errorCount}</strong> dòng bị lỗi dữ liệu. Vui lòng sửa các dòng báo đỏ trong file Excel rồi tải lại để nhập an toàn toàn bộ danh sách.
                  </span>
                </div>
              )}

              {/* Preview Filter Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-[#d6ddd5] bg-[#f7f8f5] p-1 text-xs">
                  {(
                    [
                      ["all", `Tất cả (${preview.totalDataRows})`],
                      ["valid", `Hợp lệ (${preview.validCount})`],
                      ["error", `Lỗi (${preview.errorCount})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRowFilter(key)}
                      className={cn(
                        "px-3 py-1 rounded-lg font-bold transition cursor-pointer",
                        rowFilter === key
                          ? "bg-[#0f4c3a] text-[#f6e2b3]"
                          : "text-[#54665f] hover:text-[#13221d]"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Preview Table */}
              <div className="rounded-xl border border-[#e3e8e2] overflow-hidden">
                <div className="overflow-x-auto max-h-[340px]">
                  <table className="w-full text-left border-collapse min-w-[820px] text-xs">
                    <thead className="sticky top-0 z-10 bg-[#f7f8f5] border-b border-[#e3e8e2] text-[10px] font-bold uppercase text-[#54665f]">
                      <tr>
                        <th className="py-2.5 px-2.5">Dòng</th>
                        <th className="py-2.5 px-2.5">Caddie / Tổ</th>
                        <th className="py-2.5 px-2">FT/PT</th>
                        <th className="py-2.5 px-2 text-center">M1..M5</th>
                        <th className="py-2.5 px-2 text-center">Khen thưởng</th>
                        <th className="py-2.5 px-2 text-center">Điểm dự kiến</th>
                        <th className="py-2.5 px-3">Kết quả kiểm tra</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef1ed]">
                      {displayedRows.slice(0, 250).map((row) => (
                        <tr
                          key={`${row.rowNumber}-${row.employeeCode}`}
                          className={cn(
                            row.status === "error"
                              ? "bg-red-50/60"
                              : row.status === "skipped_empty"
                                ? "bg-stone-50/70 text-[#54665f]"
                                : "bg-white"
                          )}
                        >
                          <td className="py-2 px-2.5 font-mono text-[#54665f]">
                            #{row.rowNumber}
                          </td>
                          <td className="py-2 px-2.5">
                            <div className="flex items-center gap-2">
                              <CdCodeBadge
                                code={row.cdCode}
                                fallbackLabel={row.employeeCode || "?"}
                                size="sm"
                              />
                              <div>
                                <p className="font-bold text-[#13221d]">
                                  {row.employeeName || "—"}
                                </p>
                                <p className="text-[10px] text-[#54665f]">
                                  {row.teamName || "—"}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-[11px]">
                            {row.contractLabel}
                          </td>
                          <td className="py-2 px-2 text-center font-mono">
                            {row.status === "skipped_empty"
                              ? "—"
                              : `${row.scores.M1 ?? "-"} / ${row.scores.M2 ?? "-"} / ${row.scores.M3 ?? "-"} / ${row.scores.M4 ?? "-"} / ${row.scores.M5 ?? "-"}`}
                          </td>
                          <td className="py-2 px-2 text-center">
                            {row.bonusAwarded ? (
                              <span
                                title={row.bonusNote ?? undefined}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]"
                              >
                                <Award className="w-3 h-3" /> +5%
                              </span>
                            ) : (
                              <span className="text-[#54665f]">Không</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-center">
                            {row.previewScore !== null ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="font-mono font-bold text-[#0f4c3a]">
                                  {row.previewScore.toFixed(2)}
                                </span>
                                <StarRatingBadge
                                  score={row.previewScore}
                                  size="xs"
                                  showNumeric={false}
                                />
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {row.status === "valid" && (
                              <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold text-[11px]">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Hợp lệ
                                {row.generalComment && (
                                  <span className="text-[#54665f] font-normal">
                                    · {row.generalComment.slice(0, 40)}
                                  </span>
                                )}
                              </span>
                            )}
                            {row.status === "skipped_empty" && (
                              <span className="text-[11px] italic text-stone-500">
                                Chưa nhập điểm (bỏ qua)
                              </span>
                            )}
                            {row.status === "error" && (
                              <div className="text-[11px] text-red-800 space-y-0.5">
                                {row.errors.map((err, i) => (
                                  <p key={i}>• {err}</p>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#e3e8e2] bg-[#f7f8f5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#13221d] cursor-pointer">
            <input
              type="checkbox"
              checked={submitOnImport}
              onChange={(e) => setSubmitOnImport(e.target.checked)}
              className="rounded border-[#d6ddd5] text-[#0f4c3a] focus:ring-[#0f4c3a]"
            />
            Nộp điểm chính thức luôn sau khi nhập (bỏ chọn nếu chỉ muốn lưu nháp)
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={
                busy ||
                !preview ||
                preview.errorCount > 0 ||
                preview.validCount === 0
              }
              onClick={() => void handleConfirmImport()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-45"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {preview && preview.validCount > 0
                ? `Nhập ${preview.validCount} phiếu vào hệ thống`
                : "Nhập lên hệ thống"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
