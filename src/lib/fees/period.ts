import type { FeeCategory, FeeHoles } from "@/types/domain";
import {
  getCurrentFeePeriod,
  getTodayIsoLocal,
  isValidIsoCalendarDate,
} from "@/lib/utils";

export const SELF_SIGN_LOOKBACK_DAYS = 7;
export const SELF_VOID_WINDOW_MINUTES = 15;
export const SELF_EDIT_WINDOW_MINUTES = SELF_VOID_WINDOW_MINUTES;
export const SELF_VOID_WINDOW_MS = SELF_VOID_WINDOW_MINUTES * 60 * 1000;
/**
 * Quy ước tính phí Booking & Đèn đêm:
 * - Fee hàng ngày tính theo hệ số số hố (9h=0.5, 18h=1, 27h=1.5, 36h=2...).
 * - Riêng Fee Booking & Fee Đèn đêm mỗi lần ký luôn tính cố định = 1 lượt (18h);
 *   nếu đi 2 lượt trong ngày thì nhập 2 lần ký.
 */
export const BOOKING_NIGHT_FLAT_FEE_VALUE = 1;

export function isWithinSelfVoidWindow(
  createdAtIso: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!createdAtIso) return false;
  const createdMs = Date.parse(createdAtIso);
  if (Number.isNaN(createdMs)) return false;
  const elapsed = nowMs - createdMs;
  // Allow slight client/server clock skew up to 60s
  return elapsed >= -60_000 && elapsed <= SELF_VOID_WINDOW_MS;
}

export function getRemainingSelfVoidMinutes(
  createdAtIso: string | null | undefined,
  nowMs: number = Date.now()
): number {
  if (!isWithinSelfVoidWindow(createdAtIso, nowMs) || !createdAtIso) return 0;
  const createdMs = Date.parse(createdAtIso);
  const elapsed = Math.max(0, nowMs - createdMs);
  return Math.max(1, Math.ceil((SELF_VOID_WINDOW_MS - elapsed) / 60_000));
}

export const FEE_HOLE_OPTIONS: Array<{
  holes: FeeHoles;
  feeValue: number;
  label: string;
  shortFee: string;
}> = [
  { holes: 9, feeValue: 0.5, label: "9 hố", shortFee: "0.5" },
  { holes: 18, feeValue: 1, label: "18 hố", shortFee: "1" },
  { holes: 27, feeValue: 1.5, label: "27 hố", shortFee: "1.5" },
  { holes: 36, feeValue: 2, label: "36 hố", shortFee: "2" },
  { holes: 45, feeValue: 2.5, label: "45 hố", shortFee: "2.5" },
  { holes: 54, feeValue: 3, label: "54 hố", shortFee: "3" },
  { holes: 63, feeValue: 3.5, label: "63 hố", shortFee: "3.5" },
  { holes: 72, feeValue: 4, label: "72 hố", shortFee: "4" },
];

export const VALID_FEE_HOLES = new Set<number>(
  FEE_HOLE_OPTIONS.map((o) => o.holes)
);

export const FEE_CATEGORY_META: Record<
  FeeCategory,
  {
    code: FeeCategory;
    label: string;
    shortLabel: string;
    sheetName: string;
    excelTitlePrefix: string;
  }
> = {
  daily: {
    code: "daily",
    label: "FEE HÀNG NGÀY",
    shortLabel: "Hàng ngày",
    sheetName: "FEE HÀNG NGÀY",
    excelTitlePrefix: "TỔNG FEE HÀNG NGÀY",
  },
  booking: {
    code: "booking",
    label: "FEE BOOKING",
    shortLabel: "Booking",
    sheetName: "FEE BOOKING",
    excelTitlePrefix: "TỔNG FEE BOOKING",
  },
  night: {
    code: "night",
    label: "FEE ĐÈN ĐÊM",
    shortLabel: "Đèn đêm",
    sheetName: "FEE ĐÈN ĐÊM",
    excelTitlePrefix: "TỔNG FEE ĐÈN ĐÊM",
  },
  booking_night: {
    code: "booking_night",
    label: "FEE BOOKING + ĐÈN ĐÊM",
    shortLabel: "Booking + Đèn đêm",
    sheetName: "FEE HÀNG NGÀY",
    excelTitlePrefix: "TỔNG FEE HÀNG NGÀY",
  },
};

export const FEE_CATEGORY_ORDER: Array<"daily" | "booking" | "night"> = [
  "daily",
  "booking",
  "night",
];

export function isBookingFeeCategory(cat: FeeCategory): boolean {
  return cat === "booking" || cat === "booking_night";
}

export function isNightFeeCategory(cat: FeeCategory): boolean {
  return cat === "night" || cat === "booking_night";
}

export function holesToFeeValue(holes: number): number {
  if (!VALID_FEE_HOLES.has(holes)) {
    throw new Error(
      "Số hố không hợp lệ (chỉ chấp nhận 9, 18, 27, 36, 45, 54, 63 hoặc 72 hố)."
    );
  }
  return Number((holes / 18).toFixed(2));
}

export interface FeePeriodDateItem {
  iso: string;
  day: number;
  isPrevMonth: boolean;
}

export interface ResolvedFeePeriod {
  periodCode: string; // YYYY-MM
  periodLabel: string; // Tháng MM/YYYY
  startDate: string; // YYYY-MM-DD (26 tháng trước)
  endDate: string; // YYYY-MM-DD (25 tháng chốt)
  rangeLabel: string; // 26/MM/YYYY – 25/MM/YYYY
  dates: FeePeriodDateItem[];
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function isValidFeePeriodKey(periodCode: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(periodCode.trim());
}

export function parseStrictFeePeriodKey(periodCode: string): ResolvedFeePeriod {
  const trimmed = (periodCode ?? "").trim();
  if (!isValidFeePeriodKey(trimmed)) {
    throw new Error("Mã kỳ chốt không hợp lệ (định dạng YYYY-MM, tháng 01–12).");
  }
  return getFeePeriodByKey(trimmed);
}

export function getFeePeriodByKey(periodCode?: string): ResolvedFeePeriod {
  const effectiveKey =
    periodCode && /^\d{4}-\d{2}$/.test(periodCode)
      ? periodCode
      : getCurrentFeePeriod().periodKey;

  const [yearStr, monthStr] = effectiveKey.split("-");
  const endYear = Number(yearStr);
  const endMonth = Number(monthStr);
  if (!Number.isInteger(endYear) || endMonth < 1 || endMonth > 12) {
    return getFeePeriodByKey(getCurrentFeePeriod().periodKey);
  }

  const startYear = endMonth === 1 ? endYear - 1 : endYear;
  const startMonth = endMonth === 1 ? 12 : endMonth - 1;
  const prevMonthDays = daysInMonth(startYear, startMonth);

  const dates: FeePeriodDateItem[] = [];
  for (let d = 26; d <= prevMonthDays; d += 1) {
    dates.push({
      iso: `${startYear}-${pad2(startMonth)}-${pad2(d)}`,
      day: d,
      isPrevMonth: true,
    });
  }
  for (let d = 1; d <= 25; d += 1) {
    dates.push({
      iso: `${endYear}-${pad2(endMonth)}-${pad2(d)}`,
      day: d,
      isPrevMonth: false,
    });
  }

  const startDate = `${startYear}-${pad2(startMonth)}-26`;
  const endDate = `${endYear}-${pad2(endMonth)}-25`;

  return {
    periodCode: `${endYear}-${pad2(endMonth)}`,
    periodLabel: `Tháng ${endMonth}/${endYear}`,
    startDate,
    endDate,
    rangeLabel: `26/${pad2(startMonth)}/${startYear} – 25/${pad2(endMonth)}/${endYear}`,
    dates,
  };
}

export function getFeePeriodForDate(isoDate: string): ResolvedFeePeriod {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    return getFeePeriodByKey();
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (day >= 26) {
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    return getFeePeriodByKey(`${nextYear}-${pad2(nextMonth)}`);
  }
  return getFeePeriodByKey(`${year}-${pad2(month)}`);
}

export function shiftFeePeriodKey(
  periodCode: string,
  deltaMonths: number
): string {
  const resolved = getFeePeriodByKey(periodCode);
  const [y, m] = resolved.periodCode.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const dt = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays)
  );
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function getTodayIsoVietnam(now: Date = new Date()): string {
  return getTodayIsoLocal(now);
}

/**
 * Xác định ngày hiển thị mặc định cho danh sách lượt ký trong 1 kỳ fee:
 * - Kỳ hiện tại (hôm nay nằm trong startDate..endDate): luôn mặc định là Hôm nay
 *   (qua 00:00 ngày mới tự động ẩn danh sách ngày cũ).
 * - Kỳ cũ đã kết thúc: mặc định ngày cuối kỳ (ngày 25).
 * - Kỳ tương lai: mặc định ngày đầu kỳ (ngày 26).
 */
export function resolveDefaultFeeSelectedDate(
  period: { startDate: string; endDate: string },
  todayIso: string = getTodayIsoVietnam()
): string {
  if (todayIso >= period.startDate && todayIso <= period.endDate) {
    return todayIso;
  }
  if (todayIso > period.endDate) {
    return period.endDate;
  }
  return period.startDate;
}

/**
 * Trả về ngày (YYYY-MM-DD) theo múi giờ Việt Nam (UTC+7) của thời điểm bấm ký `createdAt`.
 */
export function getCreatedDateIsoVietnam(
  createdAtIso: string | null | undefined
): string | null {
  if (!createdAtIso) return null;
  const dt = new Date(createdAtIso);
  if (Number.isNaN(dt.getTime())) return null;
  return getTodayIsoLocal(dt);
}

/**
 * Nhận diện lượt ký bù: ngày phục vụ `feeDate` nhỏ hơn ngày thực tế bấm ký (giờ VN).
 */
export function isBackdatedFeeSign(
  feeDate: string,
  createdAtIso: string | null | undefined
): boolean {
  const createdDate = getCreatedDateIsoVietnam(createdAtIso);
  if (!createdDate || !feeDate) return false;
  return feeDate < createdDate;
}

/**
 * Kiểm tra cửa sổ ngày tự ký fee cho Caddie:
 * Cho phép ký từ (hôm nay - lookbackDays) đến hết hôm nay (mặc định 7 ngày).
 */
export function isWithinSelfSignWindow(
  feeDateIso: string,
  todayIso: string = getTodayIsoVietnam(),
  lookbackDays: number = SELF_SIGN_LOOKBACK_DAYS
): { ok: boolean; reason?: string; minDate: string; maxDate: string } {
  const maxDate = todayIso;
  const minDate = addDaysIso(todayIso, -lookbackDays);
  if (!isValidIsoCalendarDate(feeDateIso)) {
    return {
      ok: false,
      reason: "Ngày phục vụ không hợp lệ.",
      minDate,
      maxDate,
    };
  }
  if (feeDateIso > maxDate) {
    return {
      ok: false,
      reason: "Không thể ký fee cho ngày trong tương lai.",
      minDate,
      maxDate,
    };
  }
  if (feeDateIso < minDate) {
    return {
      ok: false,
      reason: `Chỉ cho phép tự ký fee trong vòng ${lookbackDays} ngày gần nhất (từ ${minDate.split("-").reverse().join("/")} đến ${maxDate.split("-").reverse().join("/")}).`,
      minDate,
      maxDate,
    };
  }
  return { ok: true, minDate, maxDate };
}

export function formatFeeNumber(val: number): string {
  if (Number.isInteger(val)) return String(val);
  return Number(val.toFixed(2)).toString();
}
