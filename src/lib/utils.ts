import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function normalizeVietnamese(input: string): string {
  return (input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

/**
 * Chuẩn hóa Mã số CD theo quy ước sân golf:
 * - 1 chữ số -> thêm tiền tố 0 (VD: 3 -> "03", 003 -> "03")
 * - 2 chữ số -> giữ nguyên 2 chữ số (VD: 78 -> "78", 078 -> "78")
 * - 3+ chữ số -> giữ nguyên (VD: 212 -> "212")
 * Hỗ trợ tự bỏ tiền tố "CD" hoặc "#" nếu người dùng nhập "CD03" / "#3".
 */
export function normalizeCdCode(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  const stripped = trimmed.replace(/^(?:cd|#|\s)+/i, "").trim();
  if (!stripped) return null;

  if (/^\d+$/.test(stripped)) {
    const num = Number.parseInt(stripped, 10);
    if (Number.isNaN(num)) return null;
    if (num < 10) return String(num).padStart(2, "0");
    return String(num);
  }

  return stripped.toUpperCase();
}

let cachedViCollator: Intl.Collator | null = null;

export function compareVietnamese(a: string, b: string): number {
  if (!cachedViCollator) {
    cachedViCollator = new Intl.Collator("vi");
  }
  return cachedViCollator.compare(a, b);
}

/**
 * So sánh chuỗi ngày/giờ chuẩn ISO (YYYY-MM-DD, YYYY-MM, ISO timestamp) bằng ASCII < / >
 * để tránh khởi tạo ICU collation của localeCompare trên VPS 1 vCPU.
 */
export function compareIsoDesc(a: string, b: string): number {
  return a === b ? 0 : b > a ? 1 : -1;
}

export function compareIsoAsc(a: string, b: string): number {
  return a === b ? 0 : a > b ? 1 : -1;
}

export function sortCdCodeAsc(a: string | null, b: string | null): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const na = Number.parseInt(a.replace(/\D/g, ""), 10);
  const nb = Number.parseInt(b.replace(/\D/g, ""), 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) {
    return na - nb;
  }
  return compareVietnamese(a, b);
}

export function matchesCdCodeExact(cdCode: string | null, query: string): boolean {
  if (!cdCode) return false;
  const qNorm = normalizeCdCode(query);
  return Boolean(qNorm && qNorm === cdCode);
}

/**
 * Tính thứ hạng khớp cho mọi thanh tìm kiếm nhân sự:
 * Ưu tiên tuyệt đối Số CD trước (1: khớp chính xác, 2: tiền tố, 3: chứa chuỗi),
 * sau đó đến Họ tên không dấu (4: đầu tên/từ, 5: chứa chuỗi),
 * cuối cùng mới đến trường phụ tùy chọn như email/nội dung lỗi (6).
 * KHÔNG tìm theo Mã nhân viên (employeeCode / MSNV).
 * Trả về 0 khi từ khóa rỗng, trả về null khi không khớp.
 */
export function getCdNameSearchRank(
  target: {
    cdCode?: string | null;
    fullName?: string | null;
    fullNameNormalized?: string | null;
    extraText?: string | null;
  },
  rawQuery: string
): number | null {
  const trimmed = (rawQuery || "").trim();
  if (!trimmed) return 0;

  const qNorm = normalizeVietnamese(trimmed);
  if (!qNorm) return 0;

  const strippedCode = trimmed.replace(/^(?:cd|#|\s)+/i, "").trim();
  const isCodeLike = /^[a-z0-9]+$/i.test(strippedCode);
  const qCdExact =
    strippedCode && /^\d+$/.test(strippedCode)
      ? normalizeCdCode(strippedCode)
      : isCodeLike
        ? strippedCode.toUpperCase()
        : null;

  const cdRaw = target.cdCode?.trim() || "";
  if (cdRaw && isCodeLike) {
    const cdUpper = cdRaw.toUpperCase();
    const cdNorm = normalizeCdCode(cdRaw) ?? cdUpper;
    const strippedUpper = strippedCode.toUpperCase();

    if (qCdExact && (cdUpper === qCdExact || cdNorm === qCdExact)) {
      return 1;
    }
    if (
      cdUpper.startsWith(strippedUpper) ||
      (qCdExact !== null && cdNorm.startsWith(qCdExact))
    ) {
      return 2;
    }
    if (cdUpper.includes(strippedUpper)) {
      return 3;
    }
  }

  const nameNorm = target.fullNameNormalized
    ? normalizeVietnamese(target.fullNameNormalized)
    : target.fullName
      ? normalizeVietnamese(target.fullName)
      : "";
  if (nameNorm) {
    const words = nameNorm.split(/\s+/).filter(Boolean);
    const givenName = words[words.length - 1] ?? "";
    if (
      givenName.startsWith(qNorm) ||
      nameNorm.startsWith(qNorm) ||
      words.some((w) => w.startsWith(qNorm))
    ) {
      return 4;
    }
    if (nameNorm.includes(qNorm)) {
      return 5;
    }
  }

  if (target.extraText) {
    const extraNorm = normalizeVietnamese(target.extraText);
    if (extraNorm && extraNorm.includes(qNorm)) {
      return 6;
    }
  }

  return null;
}

export function formatPenaltyDays(days: number): string {
  if (Number.isInteger(days)) return `${days} ngày`;
  return `${String(days).replace(".", ",")} ngày`;
}

export function calculateExperienceYears(
  hireDateIso: string,
  referenceDate: Date = new Date()
): number {
  const hire = new Date(hireDateIso);
  if (Number.isNaN(hire.getTime())) return 0;
  const diffMs = referenceDate.getTime() - hire.getTime();
  if (diffMs <= 0) return 0;
  const years = diffMs / (365.25 * 24 * 60 * 60 * 1000);
  return Math.round(years * 10) / 10;
}

export function formatExperienceLabel(years: number): string {
  if (years < 1) return "< 1 năm kinh nghiệm";
  const formatted = years.toFixed(1).replace(".", ",").replace(",0", "");
  return `${formatted} năm kinh nghiệm`;
}

// Múi giờ Việt Nam (Asia/Ho_Chi_Minh) cố định UTC+7, không có DST -> tính toán số học nhanh,
// tránh khởi tạo hàng trăm đối tượng Intl.DateTimeFormat gây quá tải CPU trên Cloudflare Workers (Error 1102).
const VN_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

function pad2Num(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function getVietnamDateTimeParts(reference: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const vnDate = new Date(reference.getTime() + VN_UTC_OFFSET_MS);
  return {
    year: vnDate.getUTCFullYear(),
    month: vnDate.getUTCMonth() + 1,
    day: vnDate.getUTCDate(),
    hour: vnDate.getUTCHours(),
    minute: vnDate.getUTCMinutes(),
  };
}

export function formatDateVi(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parts = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (parts) {
    return `${parts[3]}/${parts[2]}/${parts[1]}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const { year, month, day } = getVietnamDateTimeParts(d);
  return `${pad2Num(day)}/${pad2Num(month)}/${year}`;
}

export function formatDateTimeVi(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const { year, month, day, hour, minute } = getVietnamDateTimeParts(d);
  return `${pad2Num(hour)}:${pad2Num(minute)} ${pad2Num(day)}/${pad2Num(month)}/${year}`;
}

function getVietnamDateParts(reference: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const { year, month, day } = getVietnamDateTimeParts(reference);
  return { year, month, day };
}

export function isValidIsoCalendarDate(isoDate: string): boolean {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function getTodayIsoLocal(reference: Date = new Date()): string {
  const { year, month, day } = getVietnamDateParts(reference);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getCurrentMonthKey(reference: Date = new Date()): string {
  const { year, month } = getVietnamDateParts(reference);
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function getMonthDateRange(monthKey: string): {
  fromDate: string;
  toDate: string;
} {
  const match = monthKey.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  const nowVn = getVietnamDateParts();
  const year = match ? Number(match[1]) : nowVn.year;
  const month = match ? Number(match[2]) : nowVn.month;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return {
    fromDate: `${year}-${mm}-01`,
    toDate: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function formatMonthLabelVi(monthKey: string): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  return `Tháng ${Number(match[2])}/${match[1]}`;
}

export interface FeePeriodInfo {
  periodKey: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
}

/**
 * Xác định kỳ tính fee hiện tại theo quy ước 26 tháng trước → 25 tháng chốt.
 * - Ngày >= 26: kỳ chốt thuộc tháng kế tiếp (26/MM – 25/MM+1).
 * - Ngày <= 25: kỳ chốt thuộc tháng hiện tại (26/MM-1 – 25/MM).
 */
export function getCurrentFeePeriod(reference: Date = new Date()): FeePeriodInfo {
  const { year, month, day } = getVietnamDateParts(reference);

  let startYear = year;
  let startMonth = month;
  let endYear = year;
  let endMonth = month;

  if (day >= 26) {
    startYear = year;
    startMonth = month;
    if (month === 12) {
      endYear = year + 1;
      endMonth = 1;
    } else {
      endYear = year;
      endMonth = month + 1;
    }
  } else {
    endYear = year;
    endMonth = month;
    if (month === 1) {
      startYear = year - 1;
      startMonth = 12;
    } else {
      startYear = year;
      startMonth = month - 1;
    }
  }

  const pad2 = (n: number) => String(n).padStart(2, "0");
  const startDate = `${startYear}-${pad2(startMonth)}-26`;
  const endDate = `${endYear}-${pad2(endMonth)}-25`;
  const periodKey = `${endYear}-${pad2(endMonth)}`;
  const periodLabel = `Tháng ${endMonth}/${endYear}`;
  const rangeLabel = `26/${pad2(startMonth)}/${startYear} – 25/${pad2(endMonth)}/${endYear}`;

  return {
    periodKey,
    periodLabel,
    startDate,
    endDate,
    rangeLabel,
  };
}

export function getVietnamGreeting(reference: Date = new Date()): string {
  const { hour } = getVietnamDateTimeParts(reference);
  if (hour >= 5 && hour < 12) return "Chào buổi sáng";
  if (hour >= 12 && hour < 14) return "Chào buổi trưa";
  if (hour >= 14 && hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
