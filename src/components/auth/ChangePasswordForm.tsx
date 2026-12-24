"use client";

import { useState } from "react";
import { Check, CheckCircle2, Eye, EyeOff, KeyRound, ShieldAlert } from "lucide-react";

interface ChangePasswordFormProps {
  forced?: boolean;
  onSuccess?: (redirectTo: string) => void;
  onCancel?: () => void;
}

export function ChangePasswordForm({
  forced = false,
  onSuccess,
  onCancel,
}: ChangePasswordFormProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const checks = [
    {
      label: "Ít nhất 8 ký tự (không dấu cách đầu/cuối)",
      ok:
        newPassword.length >= 8 &&
        newPassword.length <= 128 &&
        newPassword === newPassword.trim() &&
        !/[\u0000-\u001F\u007F]/.test(newPassword),
    },
    { label: "Có ít nhất 1 chữ in HOA (VD: A, B, D)", ok: /[A-Z]/.test(newPassword) },
    { label: "Có ít nhất 1 chữ thường (VD: a, b, d)", ok: /[a-z]/.test(newPassword) },
    { label: "Có ít nhất 1 chữ số (0–9)", ok: /[0-9]/.test(newPassword) },
    {
      label: "Khác mật khẩu cũ & nhập lại khớp nhau",
      ok:
        Boolean(newPassword) &&
        newPassword !== currentPassword &&
        Boolean(confirmPassword) &&
        newPassword === confirmPassword,
    },
  ];

  const allChecksPass = checks.every((c) => c.ok);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!allChecksPass) {
      setError("Vui lòng đáp ứng đầy đủ các tiêu chí mật khẩu bên dưới.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        redirectTo?: string;
      };
      if (!res.ok) {
        setError(json.error || "Không thể đổi mật khẩu.");
        return;
      }
      setSuccessMsg("Đổi mật khẩu thành công.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (onSuccess) {
        onSuccess(json.redirectTo || "/my-profile");
      }
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {forced && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            Tài khoản của bạn đang sử dụng mật khẩu khởi tạo hoặc vừa được đặt lại. Vui lòng đổi sang mật khẩu cá nhân trước khi tiếp tục sử dụng hệ thống.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-[#13221d] mb-1.5">
          Mật khẩu hiện tại
        </label>
        <div className="relative">
          <input
            type={showCurrent ? "text" : "password"}
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Nhập mật khẩu đang dùng"
            className="w-full px-3.5 py-2.5 pr-10 text-base sm:text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
          />
          <button
            type="button"
            onClick={() => setShowCurrent((v) => !v)}
            aria-label={showCurrent ? "Ẩn mật khẩu hiện tại" : "Hiện mật khẩu hiện tại"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#54665f] hover:text-[#13221d] cursor-pointer"
          >
            {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-[#13221d] mb-1">
          Mật khẩu mới
        </label>
        <p className="text-[11px] text-[#4b5d56] bg-[#f3f9f6] border border-[#d6e8df] rounded-lg px-2.5 py-1.5 mb-2">
          Gợi ý dễ nhớ: Tên viết hoa chữ đầu + năm sinh hoặc số CD. Ví dụ:{" "}
          <strong className="font-mono text-[#0f4c3a]">Dragon01</strong> hoặc{" "}
          <strong className="font-mono text-[#0f4c3a]">Lan1998</strong>.
        </p>
        <div className="relative">
          <input
            type={showNew ? "text" : "password"}
            required
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Tối thiểu 8 ký tự, gồm hoa, thường và số"
            className="w-full px-3.5 py-2.5 pr-10 text-base sm:text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
          />
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            aria-label={showNew ? "Ẩn mật khẩu mới" : "Hiện mật khẩu mới"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#54665f] hover:text-[#13221d] cursor-pointer"
          >
            {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-[#13221d] mb-1.5">
          Xác nhận mật khẩu mới
        </label>
        <div className="relative">
          <input
            type={showConfirm ? "text" : "password"}
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại chính xác mật khẩu mới"
            className="w-full px-3.5 py-2.5 pr-10 text-base sm:text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
          />
          <button
            type="button"
            onClick={() => setShowConfirm((v) => !v)}
            aria-label={showConfirm ? "Ẩn xác nhận mật khẩu" : "Hiện xác nhận mật khẩu"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#54665f] hover:text-[#13221d] cursor-pointer"
          >
            {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="p-3 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] grid sm:grid-cols-2 gap-1.5 text-[11px]">
        {checks.map((c) => (
          <div
            key={c.label}
            className={`flex items-center gap-1.5 ${
              c.ok ? "text-emerald-800 font-medium" : "text-[#54665f]"
            }`}
          >
            <span
              className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 ${
                c.ok ? "bg-emerald-600 text-white" : "bg-[#dce3db] text-transparent"
              }`}
            >
              <Check className="w-2.5 h-2.5" />
            </span>
            <span>{c.label}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onCancel && !forced && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-4 py-2.5 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#54665f] hover:bg-[#eef1ed] cursor-pointer"
          >
            Đóng
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || !allChecksPass}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0f4c3a] text-white text-xs font-semibold hover:bg-[#145a44] transition cursor-pointer disabled:opacity-50"
        >
          <KeyRound className="w-3.5 h-3.5" />
          {submitting ? "Đang cập nhật..." : "Lưu mật khẩu mới"}
        </button>
      </div>
    </form>
  );
}
