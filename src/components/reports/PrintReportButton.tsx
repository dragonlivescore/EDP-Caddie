"use client";

import { Printer } from "lucide-react";

export function PrintReportButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#d6ddd5] text-xs font-bold text-[#13221d] hover:bg-stone-50 cursor-pointer print:hidden"
    >
      <Printer className="w-4 h-4 text-[#0f4c3a]" />
      In / Lưu PDF trình duyệt
    </button>
  );
}
