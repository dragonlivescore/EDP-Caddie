"use client";

import { useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  Upload,
} from "lucide-react";
import type { CredentialHandoverRow } from "@/lib/data/account-admin-service";
import type { UsersExcelImportPreview } from "@/lib/excel/users-excel";

export function UsersImportExportTab({
  currentFilterQuery,
  filteredCount,
  totalCount,
  onCredentialsCreated,
  onImported,
}: {
  currentFilterQuery: string;
  filteredCount: number;
  totalCount: number;
  onCredentialsCreated: (rows: CredentialHandoverRow[]) => void;
  onImported: (message: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"insert_only" | "upsert">("insert_only");
  const [passwordMode, setPasswordMode] = useState<"random" | "default">("random");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [preview, setPreview] = useState<UsersExcelImportPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summaryMsg, setSummaryMsg] = useState<string | null>(null);

  async function runPreview() {
    if (!file) return;
    setBusy("preview");
    setError(null);
    setSummaryMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("action", "preview");
      fd.append("mode", mode);
      const res = await fetch("/api/admin/users/import", { method: "POST", body: fd });
      const json = (await res.json()) as {
        error?: string;
        data?: UsersExcelImportPreview;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "Không thể đọc file Excel.");
        setPreview(null);
        return;
      }
      setPreview(json.data);
    } catch {
      setError("Lỗi kết nối khi kiểm tra file Excel.");
    } finally {
      setBusy(null);
    }
  }

  async function runCommit() {
    if (!file || !preview || preview.errorCount > 0) return;
    setBusy("commit");
    setError(null);
    setSummaryMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("action", "commit");
      fd.append("mode", mode);
      fd.append("passwordMode", passwordMode);
      if (passwordMode === "default") {
        fd.append("defaultPassword", defaultPassword);
      }
      fd.append("mustChangePassword", mustChangePassword ? "true" : "false");

      const res = await fetch("/api/admin/users/import", { method: "POST", body: fd });
      const json = (await res.json()) as {
        error?: string;
        summary?: {
          inserted: number;
          updated: number;
          skipped: number;
          failed: number;
          failures: Array<{ rowNumber: number; email: string; error: string }>;
        };
        credentials?: CredentialHandoverRow[];
      };
      if (!res.ok || !json.summary) {
        setError(json.error || "Nhập danh sách tài khoản thất bại.");
        return;
      }

      const msg = `Hoàn tất nhập Excel: thêm mới ${json.summary.inserted}, cập nhật ${json.summary.updated}, bỏ qua ${json.summary.skipped}, lỗi ${json.summary.failed}.`;
      setSummaryMsg(msg);
      onImported(msg);
      setPreview(null);
      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      if (json.credentials && json.credentials.length > 0) {
        onCredentialsCreated(json.credentials);
      }
    } catch {
      setError("Lỗi kết nối khi xác nhận nhập dữ liệu.");
    } finally {
      setBusy(null);
    }
  }

  const exportFilteredUrl = currentFilterQuery
    ? `/api/admin/users/export?${currentFilterQuery}`
    : "/api/admin/users/export";

  return (
    <div className="space-y-5 text-xs">
      {/* Export Card */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#0f4c3a]" />
              Xuất dữ liệu tài khoản từ DB (.xlsx)
            </h2>
            <p className="text-[#54665f] mt-1">
              File xuất bao gồm Email, Họ tên, MSNV, Số CD, Vai trò, Tổ phụ trách, Trạng thái, lần đăng nhập gần nhất.{" "}
              <strong>Tuyệt đối không bao gồm mật khẩu.</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/admin/users/export"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44]"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất toàn bộ ({totalCount})
            </a>
            {filteredCount < totalCount && (
              <a
                href={exportFilteredUrl}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0f4c3a]/30 bg-[#f3f9f6] text-[#0f4c3a] font-semibold hover:bg-[#e5f2ec]"
              >
                <Download className="w-3.5 h-3.5" />
                Xuất theo bộ lọc ({filteredCount})
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Import Card */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#0f4c3a]" />
              Nhập dữ liệu tài khoản vào DB (.xlsx)
            </h2>
            <p className="text-[#54665f] mt-1">
              Quy trình 2 bước: Kiểm tra (Preview) → Xác nhận nhập. Chế độ Upsert không bao giờ ghi đè mật khẩu của tài khoản đang hoạt động.
            </p>
          </div>
          <a
            href="/api/admin/users/template"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white hover:bg-[#f7f8f5] font-semibold text-[#13221d]"
          >
            <Download className="w-3.5 h-3.5 text-[#0f4c3a]" />
            Tải file mẫu Excel (.xlsx)
          </a>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {summaryMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{summaryMsg}</span>
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-4 p-4 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2]">
          <div className="space-y-3">
            <div>
              <label className="block font-semibold text-[#13221d] mb-1">
                Chọn file Excel (.xlsx, tối đa 5MB)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setPreview(null);
                  setError(null);
                }}
                className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0f4c3a] file:text-white file:font-semibold file:cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[#13221d]">Chế độ nhập</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={mode === "insert_only"}
                  onChange={() => setMode("insert_only")}
                  className="accent-[#0f4c3a]"
                />
                <span>Chỉ tạo mới (bỏ qua email đã tồn tại)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={mode === "upsert"}
                  onChange={() => setMode("upsert")}
                  className="accent-[#0f4c3a]"
                />
                <span>Tạo mới &amp; Cập nhật (không đổi mật khẩu TK cũ)</span>
              </label>
            </div>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <p className="font-semibold text-[#13221d]">
                Mật khẩu cho tài khoản tạo mới (nếu cột mật khẩu trống)
              </p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={passwordMode === "random"}
                  onChange={() => setPasswordMode("random")}
                  className="accent-[#0f4c3a]"
                />
                <span>Tự sinh ngẫu nhiên riêng từng người (khuyến nghị)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={passwordMode === "default"}
                  onChange={() => setPasswordMode("default")}
                  className="accent-[#0f4c3a]"
                />
                <span>Dùng mật khẩu khởi tạo chung</span>
              </label>
              {passwordMode === "default" && (
                <input
                  type="password"
                  value={defaultPassword}
                  onChange={(e) => setDefaultPassword(e.target.value)}
                  placeholder="Tối thiểu 8 ký tự, gồm hoa, thường và số"
                  className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white"
                />
              )}
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mustChangePassword}
                onChange={(e) => setMustChangePassword(e.target.checked)}
                className="accent-[#0f4c3a]"
              />
              <span>Bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!file || busy !== null}
            onClick={() => void runPreview()}
            className="px-4 py-2 rounded-xl border border-[#0f4c3a] text-[#0f4c3a] font-semibold hover:bg-[#f3f9f6] cursor-pointer disabled:opacity-50"
          >
            {busy === "preview" ? "Đang kiểm tra..." : "Bước 1: Kiểm tra dữ liệu"}
          </button>
          {preview && preview.errorCount === 0 && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runCommit()}
              className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
            >
              {busy === "commit" ? "Đang nhập vào DB..." : "Bước 2: Xác nhận nhập"}
            </button>
          )}
        </div>

        {preview && (
          <div className="space-y-3 pt-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2]">
                <p className="text-[#54665f]">Tổng dòng</p>
                <p className="text-lg font-bold text-[#13221d]">{preview.totalRows}</p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-emerald-800">Tạo mới</p>
                <p className="text-lg font-bold text-emerald-900">
                  {preview.validInsertCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                <p className="text-sky-800">
                  {mode === "upsert" ? "Cập nhật" : "Bỏ qua (đã có)"}
                </p>
                <p className="text-lg font-bold text-sky-900">
                  {preview.validUpdateCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                <p className="text-red-700">Dòng lỗi</p>
                <p className="text-lg font-bold text-red-900">{preview.errorCount}</p>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#e3e8e2] rounded-xl max-h-96">
              <table className="w-full text-left">
                <thead className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[#54665f] sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Dòng</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Họ tên</th>
                    <th className="px-3 py-2">Vai trò / Tổ</th>
                    <th className="px-3 py-2">Phân loại / Lỗi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ed]">
                  {preview.rows.map((r) => (
                    <tr
                      key={`${r.rowNumber}-${r.email}`}
                      className={r.status === "error" ? "bg-red-50/50" : ""}
                    >
                      <td className="px-3 py-2 font-mono">{r.rowNumber}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">{r.email}</td>
                      <td className="px-3 py-2">{r.fullName}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        {r.roles.join(", ")}
                        {r.teamCodes.length > 0 ? ` (${r.teamCodes.join(",")})` : ""}
                      </td>
                      <td className="px-3 py-2">
                        {r.status === "error" ? (
                          <span className="text-red-700 font-medium">
                            {r.errors.join(" ")}
                          </span>
                        ) : r.status === "valid_insert" ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-semibold">
                            Tạo mới{r.hasCustomPassword ? " (MK riêng)" : ""}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 font-semibold">
                            {mode === "upsert" ? "Cập nhật" : "Bỏ qua"}
                          </span>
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
    </div>
  );
}
