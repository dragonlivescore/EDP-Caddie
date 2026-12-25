"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { clearTransientUserCachesOnLogout } from "@/lib/offline/ops-queue";

export function LogoutButton({
  compact = false,
  hideLabelOnMobile = false,
}: {
  compact?: boolean;
  hideLabelOnMobile?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      clearTransientUserCachesOnLogout();
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#54665f] hover:text-red-700 px-2.5 py-1.5 rounded-lg hover:bg-red-50 transition cursor-pointer disabled:opacity-50"
      title="Đăng xuất"
    >
      <LogOut className="w-3.5 h-3.5" />
      {!compact && (
        <span className={hideLabelOnMobile ? "hidden sm:inline" : undefined}>
          {loading ? "Đang thoát..." : "Đăng xuất"}
        </span>
      )}
    </button>
  );
}
