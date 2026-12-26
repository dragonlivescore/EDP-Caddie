import {
  getFeePeriodByKey,
  getFeePeriodForDate,
  getTodayIsoVietnam,
  shiftFeePeriodKey,
  type ResolvedFeePeriod,
} from "@/lib/fees/period";

export interface MonthlyAssessmentPeriod {
  periodKey: string; // YYYY-MM (tháng chốt ngày 25)
  cycleCode: string; // EDP-M-YYYY-MM
  cycleName: string; // Đánh giá Năng lực Tháng M/YYYY
  periodLabel: string; // Tháng M/YYYY
  startDate: string; // YYYY-MM-DD (26 tháng trước)
  endDate: string; // YYYY-MM-DD (25 tháng chốt)
  rangeLabel: string; // 26/MM/YYYY – 25/MM/YYYY
}

export function isValidMonthlyPeriodKey(value: string | null | undefined): value is string {
  if (!value) return false;
  const match = value.trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

function toMonthlyPeriod(resolved: ResolvedFeePeriod): MonthlyAssessmentPeriod {
  return {
    periodKey: resolved.periodCode,
    cycleCode: `EDP-M-${resolved.periodCode}`,
    cycleName: `Đánh giá Năng lực ${resolved.periodLabel}`,
    periodLabel: resolved.periodLabel,
    startDate: resolved.startDate,
    endDate: resolved.endDate,
    rangeLabel: resolved.rangeLabel,
  };
}

/**
 * Xác định kỳ đánh giá tháng hiện tại theo quy tắc ngày 26 tháng trước → 25 tháng sau
 * (theo múi giờ Việt Nam Asia/Ho_Chi_Minh).
 */
export function getCurrentMonthlyPeriodKey(now: Date = new Date()): string {
  const todayIso = getTodayIsoVietnam(now);
  return getFeePeriodForDate(todayIso).periodCode;
}

/**
 * Lấy thông tin đầy đủ của một kỳ đánh giá tháng (YYYY-MM).
 * Nếu không truyền hoặc sai định dạng -> mặc định kỳ tháng hiện tại.
 */
export function getMonthlyAssessmentPeriod(
  periodKey?: string | null,
  now: Date = new Date()
): MonthlyAssessmentPeriod {
  const effectiveKey = isValidMonthlyPeriodKey(periodKey)
    ? periodKey.trim()
    : getCurrentMonthlyPeriodKey(now);
  return toMonthlyPeriod(getFeePeriodByKey(effectiveKey));
}

export function shiftMonthlyPeriodKey(
  periodKey: string,
  deltaMonths: number
): string {
  return shiftFeePeriodKey(periodKey, deltaMonths);
}

/**
 * Khoảng cách theo số tháng giữa 2 periodKey (target - base).
 * VD: diffMonthlyPeriods("2026-12", "2027-01") === 1.
 */
export function diffMonthlyPeriods(
  basePeriodKey: string,
  targetPeriodKey: string
): number {
  const [by, bm] = basePeriodKey.split("-").map(Number);
  const [ty, tm] = targetPeriodKey.split("-").map(Number);
  if (
    !Number.isInteger(by) ||
    !Number.isInteger(bm) ||
    !Number.isInteger(ty) ||
    !Number.isInteger(tm)
  ) {
    return 9999;
  }
  return (ty - by) * 12 + (tm - bm);
}

/**
 * Lấy kỳ tháng liền trước (thường là kỳ vừa đóng sổ ngày 25 cần tổng hợp/chấm điểm)
 * và kỳ tháng đang diễn ra.
 */
export function getDefaultMonthlyPeriodKeys(now: Date = new Date()): {
  currentPeriodKey: string;
  previousPeriodKey: string;
} {
  const currentPeriodKey = getCurrentMonthlyPeriodKey(now);
  const previousPeriodKey = shiftMonthlyPeriodKey(currentPeriodKey, -1);
  return { currentPeriodKey, previousPeriodKey };
}
