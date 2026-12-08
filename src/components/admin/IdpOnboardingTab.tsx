"use client";

import { useState } from "react";
import { CheckCircle2, Circle, ClipboardList } from "lucide-react";
import type {
  OnboardingEmployeeSummary,
  OnboardingItemStatus,
} from "@/types/domain";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { formatDateVi } from "@/lib/utils";

export function IdpOnboardingTab({
  summaries,
  onUpdated,
}: {
  summaries: OnboardingEmployeeSummary[];
  onUpdated: (summary: OnboardingEmployeeSummary) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggleItem(itemId: string, current: OnboardingItemStatus) {
    setBusyId(itemId);
    setError(null);
    const nextStatus: OnboardingItemStatus =
      current === "completed" ? "pending" : "completed";
    try {
      const res = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, status: nextStatus }),
      });
      const json = (await res.json()) as {
        data?: OnboardingEmployeeSummary;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "Không thể cập nhật trạng thái Onboarding.");
      } else {
        onUpdated(json.data);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="text-xs px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800">
          {error}
        </div>
      )}

      {summaries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-6 text-center text-xs text-[#54665f]">
          Chưa có checklist Onboarding nào. Khi tạo CD mới, hệ thống sẽ tự sinh
          5 hạng mục hội nhập chuẩn.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {summaries.map((s) => {
            const pct =
              s.totalCount > 0
                ? Math.round((s.completedCount / s.totalCount) * 100)
                : 0;
            return (
              <div
                key={s.employeeId}
                className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {s.cdCode && <CdCodeBadge code={s.cdCode} size="sm" />}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#13221d] truncate">
                        {s.fullName}
                      </p>
                      <p className="text-[11px] text-[#54665f]">
                        {s.teamName || "Chưa gán tổ"} · Vào làm{" "}
                        {formatDateVi(s.hireDate)}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-[#0f4c3a]">
                    <ClipboardList className="w-3.5 h-3.5" />
                    {s.completedCount}/{s.totalCount} ({pct}%)
                  </span>
                </div>

                <div className="w-full h-1.5 rounded-full bg-[#eef1ed] overflow-hidden">
                  <div
                    className="h-full bg-[#0f4c3a] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="space-y-1.5">
                  {s.items.map((item) => {
                    const done = item.status === "completed";
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => toggleItem(item.id, item.status)}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-[#edf0eb] hover:bg-[#f7f8f5] text-left text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-stone-400 shrink-0" />
                          )}
                          <span
                            className={
                              done
                                ? "line-through text-[#54665f] truncate"
                                : "text-[#13221d] font-medium truncate"
                            }
                          >
                            {item.title}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-[#54665f] shrink-0">
                          {formatDateVi(item.dueDate)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
