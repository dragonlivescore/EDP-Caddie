"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import type {
  ExcelImportPreview,
  HireDateSyncPreview,
} from "@/lib/excel/employees-excel";

type ImportMode = "insert_only" | "upsert" | "hire_date_sync";

export function ExcelImportClient() {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<ImportMode>("insert_only");
  const [preview, setPreview] = useState<ExcelImportPreview | null>(null);
  const [hirePreview, setHirePreview] = useState<HireDateSyncPreview | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<{
    mode: ImportMode;
    inserted?: number;
    updated: number;
    unchanged?: number;
    notFound?: number;
  } | null>(null);

  async function runImport(action: "preview" | "commit") {
    if (!file) {
      setError("Vui lòng chọn file Excel (.xlsx hoặc .csv) trước.");
      return;
    }
    setError(null);
    setCommitResult(null);
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("action", action);
      fd.append("mode", mode);

      const res = await fetch("/api/employees/excel/import", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        error?: string;
        mode?: ImportMode;
        data?: ExcelImportPreview | HireDateSyncPreview;
        preview?: ExcelImportPreview | HireDateSyncPreview;
        summary?: {
          inserted?: number;
          updated: number;
          unchanged?: number;
          notFound?: number;
        };
      };

      if (!res.ok) {
        if (json.data) {
          if (mode === "hire_date_sync") {
            setHirePreview(json.data as HireDateSyncPreview);
          } else {
            setPreview(json.data as ExcelImportPreview);
          }
        }
        setError(json.error || "Xử lý file thất bại.");
        return;
      }

      if (mode === "hire_date_sync") {
        if (action === "preview" && json.data) {
          setHirePreview(json.data as HireDateSyncPreview);
        } else if (action === "commit" && json.summary) {
          setCommitResult({ mode, ...json.summary });
          if (json.preview) setHirePreview(json.preview as HireDateSyncPreview);
        }
      } else {
        if (action === "preview" && json.data) {
          setPreview(json.data as ExcelImportPreview);
        } else if (action === "commit" && json.summary) {
          setCommitResult({ mode, ...json.summary });
          if (json.preview) setPreview(json.preview as ExcelImportPreview);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  function changeMode(next: ImportMode) {
    setMode(next);
    setPreview(null);
    setHirePreview(null);
    setCommitResult(null);
    setError(null);
  }

  const canCommit =
    mode === "hire_date_sync"
      ? Boolean(hirePreview && hirePreview.updateCount > 0)
      : Boolean(preview && preview.errorCount === 0);

  return (
    <div className="space-y-5">
      {/* Step 1: Download Template & Upload */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#eef1ed]">
          <div>
            <h2 className="text-base font-bold text-[#13221d]">
              Bước 1: Tải file Excel mẫu hoặc chuẩn bị file HR có cột Ngày vào làm
            </h2>
            <p className="text-xs text-[#54665f] mt-0.5">
              Hỗ trợ Import toàn bộ danh sách CD hoặc chỉ quét &amp; khớp cột <strong>Ngày vào làm</strong> theo MSNV / Số CD / Họ và tên.
            </p>
          </div>
          <a
            href="/api/employees/excel/template"
            download
            className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] border border-[#0f4c3a]/25 hover:bg-[#e7f3ee] self-start sm:self-center"
          >
            <Download className="w-4 h-4" />
            Tải file Excel mẫu (.xlsx)
          </a>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#13221d] mb-2">
              Bước 2: Chọn file danh sách (.xlsx / .csv)
            </label>
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#cdd6cc] hover:border-[#0f4c3a] rounded-2xl p-6 cursor-pointer bg-[#f7f8f5]/70 transition text-center">
              <FileSpreadsheet className="w-8 h-8 text-[#0f4c3a] mb-2" />
              <span className="text-sm font-semibold text-[#13221d]">
                {file ? file.name : "Bấm chọn file .xlsx hoặc .csv"}
              </span>
              <span className="text-xs text-[#54665f] mt-0.5">
                {mode === "hire_date_sync"
                  ? "Tự động tìm dòng tiêu đề và cột 'Ngày vào làm' (hỗ trợ DD/MM/YYYY, YYYY-MM-DD, ngày Excel)"
                  : "Tự chuẩn hóa Mã số CD (3 → 03, 78 → 78, 212 → 212) và kiểm tra trùng mã đang hoạt động"}
              </span>
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] || null;
                  setFile(chosen);
                  setPreview(null);
                  setHirePreview(null);
                  setCommitResult(null);
                  setError(null);
                }}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={mode === "insert_only"}
                  onChange={() => changeMode("insert_only")}
                  className="accent-[#0f4c3a]"
                />
                <span>Chỉ thêm mới (bỏ qua mã đã tồn tại)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={mode === "upsert"}
                  onChange={() => changeMode("upsert")}
                  className="accent-[#0f4c3a]"
                />
                <span>Thêm mới &amp; Cập nhật theo Mã số CD</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#0f4c3a]">
                <input
                  type="radio"
                  name="importMode"
                  checked={mode === "hire_date_sync"}
                  onChange={() => changeMode("hire_date_sync")}
                  className="accent-[#0f4c3a]"
                />
                <span>Chỉ quét &amp; cập nhật Ngày vào làm</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!file || loading}
                onClick={() => void runImport("preview")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl border border-[#0f4c3a] text-[#0f4c3a] hover:bg-[#f3f9f6] cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {loading ? "Đang kiểm tra..." : "Kiểm tra & Xem trước"}
              </button>

              {canCommit && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void runImport("commit")}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl bg-[#0f4c3a] text-white hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {mode === "hire_date_sync"
                    ? `Cập nhật Ngày vào làm (${hirePreview?.updateCount ?? 0})`
                    : "Xác nhận Import dữ liệu"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {commitResult && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {commitResult.mode === "hire_date_sync" ? (
              <span>
                Đồng bộ Ngày vào làm thành công! Đã cập nhật{" "}
                <strong>{commitResult.updated}</strong> nhân sự (giữ nguyên{" "}
                <strong>{commitResult.unchanged ?? 0}</strong>, bỏ qua không khớp{" "}
                <strong>{commitResult.notFound ?? 0}</strong>, đã ghi Audit Log).
              </span>
            ) : (
              <span>
                Import thành công! Đã thêm mới{" "}
                <strong>{commitResult.inserted ?? 0}</strong> hồ sơ và cập nhật{" "}
                <strong>{commitResult.updated}</strong> hồ sơ (đã ghi Audit Log).
              </span>
            )}
          </div>
          <Link
            href="/admin/employees"
            className="font-semibold text-[#0f4c3a] underline"
          >
            Xem danh bạ CD →
          </Link>
        </div>
      )}

      {/* Hire Date Sync Preview Table */}
      {mode === "hire_date_sync" && hirePreview && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#eef1ed] flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#13221d]">
              Kết quả quét Ngày vào làm ({hirePreview.totalRows} dòng
              {hirePreview.sheetName
                ? ` · Sheet "${hirePreview.sheetName}", dòng tiêu đề #${hirePreview.headerRowNumber}`
                : ""}
              )
            </h3>
            <div className="flex flex-wrap gap-2 text-xs font-mono">
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                Sẽ cập nhật: {hirePreview.updateCount}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-50 text-slate-700 border border-slate-200">
                Không đổi: {hirePreview.unchangedCount}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                Không khớp: {hirePreview.notFoundCount}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-800 border border-red-200">
                Lỗi: {hirePreview.errorCount}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#f7f8f5] border-b border-[#e3e8e2] sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Dòng</th>
                  <th className="px-4 py-2.5">Số CD</th>
                  <th className="px-4 py-2.5">Nhân sự khớp</th>
                  <th className="px-4 py-2.5">Ngày cũ → Ngày mới</th>
                  <th className="px-4 py-2.5">Trạng thái</th>
                  <th className="px-4 py-2.5">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {hirePreview.rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td className="px-4 py-2.5 font-mono">#{r.rowNumber}</td>
                    <td className="px-4 py-2.5">
                      <CdCodeBadge
                        code={r.matchedCdCode || r.cdInput || null}
                        fallbackLabel="—"
                        size="sm"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-[#13221d]">
                        {r.matchedFullName || r.fullNameInput || "—"}
                      </p>
                      <p className="font-mono text-[11px] text-[#54665f]">
                        {r.matchedEmployeeCode || r.msnvInput || "—"}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {r.currentHireDate || "—"} →{" "}
                      <strong className="text-[#0f4c3a]">
                        {r.hireDateParsed || r.hireDateRaw || "—"}
                      </strong>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.status === "valid_update" && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                          Sẽ cập nhật
                        </span>
                      )}
                      {r.status === "unchanged" && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-50 text-slate-700 border border-slate-200 font-semibold">
                          Không đổi
                        </span>
                      )}
                      {r.status === "not_found" && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                          Không khớp
                        </span>
                      )}
                      {r.status === "error" && (
                        <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-800 border border-red-200 font-semibold">
                          Lỗi
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#54665f]">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Standard Preview Table */}
      {mode !== "hire_date_sync" && preview && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#eef1ed] flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#13221d]">
              Kết quả kiểm tra từng dòng ({preview.totalRows} dòng)
            </h3>
            <div className="flex flex-wrap gap-2 text-xs font-mono">
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                Thêm mới: {preview.validInsertCount}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                Trùng mã (Cập nhật): {preview.validUpdateCount}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-800 border border-red-200">
                Lỗi: {preview.errorCount}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#f7f8f5] border-b border-[#e3e8e2] sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Dòng</th>
                  <th className="px-4 py-2.5">Mã số CD</th>
                  <th className="px-4 py-2.5">Họ và tên</th>
                  <th className="px-4 py-2.5">Mã NV</th>
                  <th className="px-4 py-2.5">Trạng thái</th>
                  <th className="px-4 py-2.5">Chi tiết kiểm tra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {preview.rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td className="px-4 py-2.5 font-mono">#{r.rowNumber}</td>
                    <td className="px-4 py-2.5">
                      <CdCodeBadge
                        code={r.cdCode}
                        fallbackLabel="—"
                        size="sm"
                      />
                    </td>
                    <td className="px-4 py-2.5 font-semibold">{r.fullName}</td>
                    <td className="px-4 py-2.5 font-mono text-[#54665f]">
                      {r.employeeCode}
                    </td>
                    <td className="px-4 py-2.5">
                      {r.status === "valid_insert" && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                          Hợp lệ · Thêm mới
                        </span>
                      )}
                      {r.status === "valid_update" && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 font-semibold">
                          Trùng mã · Cập nhật
                        </span>
                      )}
                      {r.status === "error" && (
                        <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-800 border border-red-200 font-semibold">
                          Lỗi dữ liệu
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#54665f]">
                      {r.errors.length > 0 ? (
                        <ul className="text-red-700 space-y-0.5">
                          {r.errors.map((er, idx) => (
                            <li key={idx}>• {er}</li>
                          ))}
                        </ul>
                      ) : (
                        "Đạt chuẩn"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
