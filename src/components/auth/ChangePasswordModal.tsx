"use client";

import { useEffect, useRef } from "react";
import { KeyRound, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { ChangePasswordForm } from "./ChangePasswordForm";

export function ChangePasswordModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-[#e3e8e2] shadow-2xl">
        <div className="sticky top-0 z-10 px-5 py-4 border-b border-[#eef1ed] flex items-center justify-between gap-2 bg-[#f7f8f5]">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h2
                id="change-password-modal-title"
                className="text-sm font-bold text-[#13221d]"
              >
                Đổi mật khẩu
              </h2>
              <p className="text-[11px] text-[#54665f]">
                Cập nhật mật khẩu đăng nhập cá nhân
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại đổi mật khẩu"
            className="w-8 h-8 rounded-lg hover:bg-[#e3e8e2] flex items-center justify-center text-[#54665f] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          <ChangePasswordForm
            onCancel={onClose}
            onSuccess={() => {
              router.refresh();
              closeTimerRef.current = setTimeout(() => {
                onClose();
              }, 800);
            }}
          />
        </div>
      </div>
    </div>
  );
}
