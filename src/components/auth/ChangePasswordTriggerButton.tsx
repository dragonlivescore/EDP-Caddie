"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { ChangePasswordModal } from "./ChangePasswordModal";

export function ChangePasswordTriggerButton({
  label = "Đổi mật khẩu",
  className,
}: {
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        className={
          className ||
          "inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#d6ddd5] bg-white text-[#13221d] hover:bg-[#f3f9f6] hover:border-[#0f4c3a]/40 cursor-pointer"
        }
      >
        <KeyRound className="w-3.5 h-3.5 text-[#0f4c3a]" />
        <span className="hidden sm:inline">{label}</span>
      </button>
      <ChangePasswordModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
