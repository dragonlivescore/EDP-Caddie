"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  ShieldAlert,
  UserCog,
  UserPlus,
  X,
} from "lucide-react";
import { ALL_ROLE_CODES, ROLE_META } from "@/lib/rbac/permissions";
import type { CredentialHandoverRow } from "@/lib/data/account-admin-service";
import type { RoleCode, Team, UserAccount } from "@/types/domain";

export type SafeUserAccount = Omit<UserAccount, "passwordPlainDemo">;

export interface UnlinkedEmployeeOption {
  id: string;
  employeeCode: string;
  cdCode: string | null;
  fullName: string;
  teamId: string | null;
}

function ModalShell({
  title,
  subtitle,
  icon,
  maxWidthClass = "max-w-lg",
  disableBackdropClose = false,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  maxWidthClass?: string;
  disableBackdropClose?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (disableBackdropClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, disableBackdropClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={disableBackdropClose ? undefined : onClose}
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} max-h-[90dvh] overflow-y-auto bg-white rounded-2xl border border-[#e3e8e2] shadow-2xl`}
      >
        <div className="sticky top-0 z-10 px-5 py-3.5 border-b border-[#eef1ed] bg-[#f7f8f5] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center shrink-0">
              {icon}
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#13221d] truncate">{title}</h2>
              {subtitle && (
                <p className="text-[11px] text-[#54665f] truncate">{subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="w-8 h-8 rounded-lg hover:bg-[#e3e8e2] flex items-center justify-center text-[#54665f] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
      setTimeout(() => setStatus("idle"), 1500);
    } catch {
      setStatus("error");
      setTimeout(() => setStatus("idle"), 2500);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer shrink-0 ${
        status === "error"
          ? "border-red-300 bg-red-50 text-red-700"
          : "border-[#d6ddd5] bg-white hover:bg-[#f3f9f6] text-[#13221d]"
      }`}
    >
      {status === "copied" ? (
        <>
          <Check className="w-3 h-3 text-emerald-700" />
          Đã copy
        </>
      ) : status === "error" ? (
        <>
          <ShieldAlert className="w-3 h-3" />
          Lỗi copy
        </>
      ) : (
        <>
          <Copy className="w-3 h-3" />
          {label}
        </>
      )}
    </button>
  );
}

export function CredentialsHandoverModal({
  title = "Bàn giao mật khẩu tạm (chỉ hiển thị 1 lần)",
  rows,
  onClose,
}: {
  title?: string;
  rows: CredentialHandoverRow[];
  onClose: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  async function handleDownloadExcel() {
    setDownloading(true);
    setDownloadErr(null);
    try {
      const { buildCredentialsHandoverWorkbook } = await import(
        "@/lib/excel/credentials-handover-excel"
      );
      const bytes = await buildCredentialsHandoverWorkbook(rows);
      const blob = new Blob([new Uint8Array(bytes)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `BanGiao_MatKhauTam_${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadErr("Không thể tạo file Excel bàn giao. Vui lòng copy trực tiếp từng dòng.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <ModalShell
      title={title}
      subtitle={`${rows.length} tài khoản vừa được cấp mật khẩu tạm thời`}
      icon={<KeyRound className="w-4 h-4" />}
      maxWidthClass="max-w-3xl"
      disableBackdropClose
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        {downloadErr && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800">
            {downloadErr}
          </div>
        )}
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            <strong>Quan trọng:</strong> Vì lý do bảo mật, sau khi đóng hộp thoại này hệ thống{" "}
            <strong>không lưu và không thể xem lại</strong> các mật khẩu tạm bên dưới. Vui lòng copy hoặc tải file Excel bàn giao ngay.
          </span>
        </div>

        <div className="overflow-x-auto border border-[#e3e8e2] rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[#54665f]">
              <tr>
                <th className="px-3 py-2.5">Nhân sự</th>
                <th className="px-3 py-2.5">Email đăng nhập</th>
                <th className="px-3 py-2.5">Mật khẩu tạm</th>
                <th className="px-3 py-2.5 text-right">Sao chép</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {rows.map((r) => (
                <tr key={r.userId}>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-[#13221d]">{r.fullName}</p>
                    <p className="text-[10px] text-[#54665f] font-mono">
                      {r.cdCode ? `CD ${r.cdCode}` : r.employeeCode || "—"}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px]">{r.email}</td>
                  <td className="px-3 py-2.5">
                    <code className="px-2 py-1 rounded bg-[#eef4f1] text-[#092c22] font-bold tracking-wide select-all">
                      {r.temporaryPassword}
                    </code>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <CopyButton text={r.temporaryPassword} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadExcel()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0f4c3a]/30 bg-[#f3f9f6] text-[#0f4c3a] font-semibold hover:bg-[#e5f2ec] cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? "Đang tạo file..." : "Tải file Excel bàn giao (.xlsx)"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer"
          >
            Tôi đã lưu, đóng lại
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export function CreateAccountModal({
  teams,
  unlinkedEmployees,
  isSystemAdmin,
  onClose,
  onCreated,
}: {
  teams: Team[];
  unlinkedEmployees: UnlinkedEmployeeOption[];
  isSystemAdmin: boolean;
  onClose: () => void;
  onCreated: (cred: CredentialHandoverRow) => void;
}) {
  const squadTeams = teams.filter((t) => t.teamType === "caddie_squad");
  const [selectedEmpId, setSelectedEmpId] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [roles, setRoles] = useState<RoleCode[]>(["caddy_employee"]);
  const [scopedTeamIds, setScopedTeamIds] = useState<string[]>([]);
  const [passwordMode, setPasswordMode] = useState<"random" | "manual">("random");
  const [manualPassword, setManualPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleSelectEmployee(empId: string) {
    setSelectedEmpId(empId);
    const emp = unlinkedEmployees.find((e) => e.id === empId);
    if (!emp) return;
    setFullName(emp.fullName);
    const cleanCd = emp.cdCode
      ? emp.cdCode.toLowerCase().replace(/[^a-z0-9]/g, "")
      : "";
    const cleanCode = emp.employeeCode.toLowerCase().replace(/[^a-z0-9]/g, "");
    setEmail(`${cleanCd ? `caddie${cleanCd}` : `nv.${cleanCode}`}@edpcaddie.vn`);
  }

  function toggleRole(rc: RoleCode) {
    setRoles((prev) => {
      if (prev.includes(rc)) {
        return prev.length === 1 ? prev : prev.filter((r) => r !== rc);
      }
      return [...prev, rc];
    });
  }

  function toggleTeam(teamId: string) {
    setScopedTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          fullName,
          roles,
          scopedTeamIds: roles.includes("caddy_supervisor") ? scopedTeamIds : [],
          employeeId: selectedEmpId || null,
          passwordMode,
          ...(passwordMode === "manual" ? { manualPassword } : {}),
          mustChangePassword,
          reason: reason.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        data?: {
          user: SafeUserAccount;
          temporaryPassword: string;
          cdCode: string | null;
          employeeCode: string | null;
        };
      };
      if (!res.ok || !json.data) {
        setError(json.error || "Không thể tạo tài khoản.");
        return;
      }
      onCreated({
        userId: json.data.user.id,
        email: json.data.user.email,
        fullName: json.data.user.fullName,
        cdCode: json.data.cdCode,
        employeeCode: json.data.employeeCode,
        temporaryPassword: json.data.temporaryPassword,
        mustChangePassword,
      });
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title="Tạo tài khoản mới"
      subtitle="Cấp tài khoản đăng nhập và mật khẩu khởi tạo 1 lần"
      icon={<UserPlus className="w-4 h-4" />}
      maxWidthClass="max-w-xl"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block font-semibold text-[#13221d] mb-1">
            Liên kết hồ sơ nhân sự chưa có tài khoản (tùy chọn)
          </label>
          <select
            value={selectedEmpId}
            onChange={(e) => handleSelectEmployee(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
          >
            <option value="">— Không liên kết nhân sự —</option>
            {unlinkedEmployees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.cdCode ? `[CD ${emp.cdCode}] ` : `[${emp.employeeCode}] `}
                {emp.fullName}
              </option>
            ))}
          </select>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-[#13221d] mb-1">
              Email đăng nhập (*)
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="caddie12@edpcaddie.vn"
              className="w-full px-3 py-2 text-base sm:text-xs rounded-xl border border-[#d6ddd5] focus:outline-none focus:border-[#0f4c3a]"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#13221d] mb-1">
              Họ và tên (*)
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn A"
              className="w-full px-3 py-2 text-base sm:text-xs rounded-xl border border-[#d6ddd5] focus:outline-none focus:border-[#0f4c3a]"
            />
          </div>
        </div>

        <div>
          <p className="font-semibold text-[#13221d] mb-1.5">Vai trò (*)</p>
          <div className="grid sm:grid-cols-2 gap-2">
            {ALL_ROLE_CODES.map((rc) => {
              const disabled = rc === "system_admin" && !isSystemAdmin;
              const checked = roles.includes(rc);
              return (
                <label
                  key={rc}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border ${
                    disabled
                      ? "bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed"
                      : checked
                        ? "bg-[#f3f9f6] border-[#0f4c3a] cursor-pointer"
                        : "bg-white border-[#e3e8e2] cursor-pointer"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggleRole(rc)}
                    className="accent-[#0f4c3a]"
                  />
                  <span className="font-medium">{ROLE_META[rc].shortLabel}</span>
                  {disabled && (
                    <span className="ml-auto text-[9px] uppercase">Chỉ Admin</span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        {roles.includes("caddy_supervisor") && (
          <div>
            <p className="font-semibold text-[#13221d] mb-1.5">Tổ phụ trách</p>
            <div className="flex flex-wrap gap-2">
              {squadTeams.map((t) => (
                <label
                  key={t.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={scopedTeamIds.includes(t.id)}
                    onChange={() => toggleTeam(t.id)}
                    className="accent-[#0f4c3a]"
                  />
                  <span>
                    {t.name} ({t.code})
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="p-3 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] space-y-2.5">
          <p className="font-semibold text-[#13221d]">Mật khẩu khởi tạo</p>
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                checked={passwordMode === "random"}
                onChange={() => setPasswordMode("random")}
                className="accent-[#0f4c3a]"
              />
              <span>Tự sinh ngẫu nhiên mạnh (khuyến nghị)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                checked={passwordMode === "manual"}
                onChange={() => setPasswordMode("manual")}
                className="accent-[#0f4c3a]"
              />
              <span>Tự nhập thủ công</span>
            </label>
          </div>
          {passwordMode === "manual" && (
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                required
                value={manualPassword}
                onChange={(e) => setManualPassword(e.target.value)}
                placeholder="Tối thiểu 8 ký tự, gồm hoa, thường và số"
                className="w-full px-3 py-2 pr-9 text-base sm:text-xs rounded-lg border border-[#d6ddd5] bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#54665f] cursor-pointer"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          )}
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={mustChangePassword}
              onChange={(e) => setMustChangePassword(e.target.checked)}
              className="accent-[#0f4c3a]"
            />
            <span>Bắt buộc người dùng đổi mật khẩu ở lần đăng nhập đầu tiên</span>
          </label>
        </div>

        <div>
          <label className="block font-semibold text-[#13221d] mb-1">
            Ghi chú tạo tài khoản (Audit Log)
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="VD: Cấp tài khoản cho CD mới nhận việc tháng 12"
            className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#d6ddd5] bg-white font-semibold text-[#54665f] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {submitting ? "Đang tạo..." : "Tạo tài khoản"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ResetPasswordModal({
  user,
  onClose,
  onResetDone,
}: {
  user: SafeUserAccount;
  onClose: () => void;
  onResetDone: (cred: CredentialHandoverRow) => void;
}) {
  const [passwordMode, setPasswordMode] = useState<"random" | "manual">("random");
  const [newPassword, setNewPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passwordMode,
          ...(passwordMode === "manual" ? { newPassword } : {}),
          mustChangePassword,
          reason,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        data?: CredentialHandoverRow;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "Không thể reset mật khẩu.");
        return;
      }
      onResetDone(json.data);
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title="Reset mật khẩu tài khoản"
      subtitle={`${user.fullName} · ${user.email}`}
      icon={<KeyRound className="w-4 h-4" />}
      maxWidthClass="max-w-md"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-slate-600" />
          <span>
            Hệ thống <strong>không thể xem lại mật khẩu cũ</strong> của người dùng. Thao tác này sẽ ghi đè bằng mật khẩu tạm mới và ghi nhận Audit Log.
          </span>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              checked={passwordMode === "random"}
              onChange={() => setPasswordMode("random")}
              className="accent-[#0f4c3a]"
            />
            <span className="font-medium">Tự sinh mật khẩu tạm ngẫu nhiên (khuyến nghị)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              checked={passwordMode === "manual"}
              onChange={() => setPasswordMode("manual")}
              className="accent-[#0f4c3a]"
            />
            <span className="font-medium">Nhập mật khẩu tạm thủ công</span>
          </label>
        </div>

        {passwordMode === "manual" && (
          <div className="relative">
            <input
              type={showPw ? "text" : "password"}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Tối thiểu 8 ký tự, gồm hoa, thường và số"
              className="w-full px-3 py-2 pr-9 text-base sm:text-xs rounded-xl border border-[#d6ddd5]"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#54665f] cursor-pointer"
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        )}

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={mustChangePassword}
            onChange={(e) => setMustChangePassword(e.target.checked)}
            className="accent-[#0f4c3a]"
          />
          <span>Bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp</span>
        </label>

        <div>
          <label className="block font-semibold text-[#13221d] mb-1">
            Lý do reset mật khẩu (*)
          </label>
          <input
            type="text"
            required
            minLength={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="VD: CD quên mật khẩu, yêu cầu trực tiếp tại văn phòng"
            className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#d6ddd5] bg-white font-semibold text-[#54665f] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting || reason.trim().length < 3}
            className="px-4 py-2 rounded-xl bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer disabled:opacity-50"
          >
            {submitting ? "Đang reset..." : "Xác nhận Reset MK"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function EditAccountProfileModal({
  user,
  unlinkedEmployees,
  currentEmployeeLabel,
  onClose,
  onSaved,
}: {
  user: SafeUserAccount;
  unlinkedEmployees: UnlinkedEmployeeOption[];
  currentEmployeeLabel: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [employeeId, setEmployeeId] = useState<string>(user.employeeId || "");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          fullName,
          employeeId: employeeId || null,
          reason: reason.trim() || "Cập nhật thông tin tài khoản tại /admin/users",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Không thể cập nhật.");
        return;
      }
      onSaved();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title="Sửa thông tin tài khoản"
      subtitle={user.email}
      icon={<UserCog className="w-4 h-4" />}
      maxWidthClass="max-w-md"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block font-semibold text-[#13221d] mb-1">
            Họ tên hiển thị (*)
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3 py-2 text-base sm:text-xs rounded-xl border border-[#d6ddd5]"
          />
        </div>

        <div>
          <label className="block font-semibold text-[#13221d] mb-1">
            Liên kết hồ sơ nhân sự
          </label>
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
          >
            <option value="">— Không liên kết —</option>
            {user.employeeId && (
              <option value={user.employeeId}>
                {currentEmployeeLabel || user.employeeId} (hiện tại)
              </option>
            )}
            {unlinkedEmployees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.cdCode ? `[CD ${emp.cdCode}] ` : `[${emp.employeeCode}] `}
                {emp.fullName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-[#13221d] mb-1">
            Lý do cập nhật (Audit Log)
          </label>
          <input
            type="text"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="VD: Chuẩn hóa họ tên / gắn lại hồ sơ CD"
            className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#d6ddd5] bg-white font-semibold text-[#54665f] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
          >
            {submitting ? "Đang lưu..." : "Lưu thay đổi"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function BulkActionModal({
  action,
  userIds,
  onClose,
  onCompleted,
}: {
  action: "lock" | "unlock" | "reset_password";
  userIds: string[];
  onClose: () => void;
  onCompleted: (result: {
    succeeded: string[];
    skipped: Array<{ userId: string; reason: string }>;
    failed: Array<{ userId: string; error: string }>;
    credentials?: CredentialHandoverRow[];
  }) => void;
}) {
  const [reason, setReason] = useState("");
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label =
    action === "lock"
      ? "Khóa hàng loạt"
      : action === "unlock"
        ? "Mở khóa hàng loạt"
        : "Reset mật khẩu hàng loạt";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/users/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          userIds,
          reason,
          ...(action === "reset_password" ? { mustChangePassword } : {}),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        data?: {
          succeeded: string[];
          skipped: Array<{ userId: string; reason: string }>;
          failed: Array<{ userId: string; error: string }>;
          credentials?: CredentialHandoverRow[];
        };
      };
      if (!res.ok || !json.data) {
        setError(json.error || "Thao tác hàng loạt thất bại.");
        return;
      }
      onCompleted(json.data);
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={label}
      subtitle={`Áp dụng cho ${userIds.length} tài khoản đã chọn`}
      icon={<ShieldAlert className="w-4 h-4" />}
      maxWidthClass="max-w-md"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800">
            {error}
          </div>
        )}
        <p className="text-[#54665f]">
          Hệ thống tự động bỏ qua tài khoản của chính bạn (khi khóa hoặc reset), các tài khoản{" "}
          <strong>System Admin</strong> nếu bạn không có quyền, và tài khoản System Admin cuối cùng.
        </p>

        {action === "reset_password" && (
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={mustChangePassword}
              onChange={(e) => setMustChangePassword(e.target.checked)}
              className="accent-[#0f4c3a]"
            />
            <span>Bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp</span>
          </label>
        )}

        <div>
          <label className="block font-semibold text-[#13221d] mb-1">
            Lý do thao tác (*)
          </label>
          <input
            type="text"
            required
            minLength={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="VD: Cấp lại mật khẩu đầu quý / khóa nhóm nghỉ việc"
            className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
          />
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#d6ddd5] bg-white font-semibold text-[#54665f] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting || reason.trim().length < 3}
            className={`px-4 py-2 rounded-xl text-white font-semibold cursor-pointer disabled:opacity-50 ${
              action === "lock"
                ? "bg-red-600 hover:bg-red-700"
                : action === "reset_password"
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-[#0f4c3a] hover:bg-[#145a44]"
            }`}
          >
            {submitting ? "Đang xử lý..." : `Xác nhận ${label}`}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
