import type { PenaltyStatus } from "@/types/domain";

export const PENALTY_STATUS_OPTIONS: Array<{
  value: PenaltyStatus;
  label: string;
  badgeClass: string;
  activeButtonClass: string;
}> = [
  {
    value: "pending",
    label: "Chưa xử lý",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-200",
    activeButtonClass: "bg-amber-600 text-white border-amber-600",
  },
  {
    value: "resolved",
    label: "Đã xử lý",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-200",
    activeButtonClass: "bg-emerald-700 text-white border-emerald-700",
  },
  {
    value: "report_submitted",
    label: "Đã có tường trình",
    badgeClass: "bg-sky-100 text-sky-900 border-sky-200",
    activeButtonClass: "bg-sky-700 text-white border-sky-700",
  },
  {
    value: "report_missing",
    label: "Chưa có tường trình",
    badgeClass: "bg-rose-100 text-rose-900 border-rose-200",
    activeButtonClass: "bg-rose-700 text-white border-rose-700",
  },
];

export const PENALTY_STATUS_META: Record<
  PenaltyStatus,
  {
    label: string;
    badgeClass: string;
    activeButtonClass: string;
  }
> = {
  pending: PENALTY_STATUS_OPTIONS[0],
  resolved: PENALTY_STATUS_OPTIONS[1],
  report_submitted: PENALTY_STATUS_OPTIONS[2],
  report_missing: PENALTY_STATUS_OPTIONS[3],
};

export function normalizePenaltyStatus(raw: unknown): PenaltyStatus {
  if (
    raw === "pending" ||
    raw === "resolved" ||
    raw === "report_submitted" ||
    raw === "report_missing"
  ) {
    return raw;
  }
  return "pending";
}
