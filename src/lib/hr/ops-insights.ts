import { getTodayIsoVietnam } from "@/lib/fees/period";
import { sortCdCodeAsc } from "@/lib/utils";
import type { EmployeeViewModel, LanguageSkill } from "@/types/domain";

// =============================================================================
// 1. Upload ảnh chân dung (JPG, PNG, WebP <= 5 MB)
// =============================================================================
export const AVATAR_BUCKET = "employee-avatars";
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_AVATAR_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export function validateAvatarFile(file: {
  type: string;
  size: number;
}): { ok: boolean; error?: string; ext?: string } {
  const mime = (file.type || "").toLowerCase();
  if (
    !ALLOWED_AVATAR_MIME_TYPES.includes(
      mime as (typeof ALLOWED_AVATAR_MIME_TYPES)[number]
    )
  ) {
    return {
      ok: false,
      error: "Chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WebP.",
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: "Tệp ảnh trống, vui lòng chọn lại." };
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return {
      ok: false,
      error: "Dung lượng ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.",
    };
  }
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  return { ok: true, ext };
}

export function detectAvatarImageSignature(bytes: Uint8Array):
  | {
      ok: true;
      mime: (typeof ALLOWED_AVATAR_MIME_TYPES)[number];
      ext: "jpg" | "png" | "webp";
    }
  | { ok: false; error: string } {
  if (bytes.length < 12) {
    return {
      ok: false,
      error: "Tệp ảnh không hợp lệ hoặc bị hỏng.",
    };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ok: true, mime: "image/jpeg", ext: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ok: true, mime: "image/png", ext: "png" };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ok: true, mime: "image/webp", ext: "webp" };
  }

  return {
    ok: false,
    error: "Nội dung tệp không phải ảnh JPG, PNG hoặc WebP hợp lệ.",
  };
}

export function extractAvatarStoragePath(
  avatarUrl: string | null | undefined,
  options?: {
    bucket?: string;
    expectedOrigin?: string | null;
    expectedEmployeeId?: string | null;
  }
): string | null {
  if (!avatarUrl || typeof avatarUrl !== "string") return null;
  const trimmed = avatarUrl.trim();
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return null;
  }
  const bucket = options?.bucket ?? AVATAR_BUCKET;
  try {
    const url = new URL(trimmed);
    if (options?.expectedOrigin) {
      const normalizedExpected = new URL(options.expectedOrigin).origin;
      if (url.origin !== normalizedExpected) {
        return null;
      }
    }
    const marker = `/storage/v1/object/public/${bucket}/`;
    const idx = url.pathname.indexOf(marker);
    if (idx < 0) return null;
    const rawPath = decodeURIComponent(url.pathname.slice(idx + marker.length));
    if (
      !rawPath ||
      rawPath.startsWith("/") ||
      rawPath.includes("..") ||
      rawPath.includes("\\")
    ) {
      return null;
    }
    if (options?.expectedEmployeeId) {
      const prefix = `${options.expectedEmployeeId}/`;
      if (!rawPath.startsWith(prefix) || rawPath.length <= prefix.length) {
        return null;
      }
    }
    return rawPath;
  } catch {
    return null;
  }
}

// =============================================================================
// 2. Hợp đồng & Nhắc việc hết hạn
// =============================================================================
export const CONTRACT_LABEL_PRESETS = [
  "HĐLĐ Không xác định thời hạn",
  "HĐLĐ 1 năm",
  "HĐLĐ 3 năm",
  "HĐ Thử việc",
  "HĐ Cộng tác viên / Part-time",
] as const;

export type ContractExpiryStatus =
  | "none"
  | "expired"
  | "expiring_soon"
  | "upcoming"
  | "ok";

export interface ContractExpiryResult {
  status: ContractExpiryStatus;
  daysLeft: number | null;
  label: string;
}

export function getContractExpiryStatus(
  contractEndDate: string | null | undefined,
  todayIso: string = getTodayIsoVietnam()
): ContractExpiryResult {
  if (!contractEndDate || !/^\d{4}-\d{2}-\d{2}$/.test(contractEndDate)) {
    return { status: "none", daysLeft: null, label: "Chưa thiết lập hạn HĐ" };
  }
  const todayUtc = new Date(`${todayIso}T00:00:00.000Z`).getTime();
  const endUtc = new Date(`${contractEndDate}T00:00:00.000Z`).getTime();
  const daysLeft = Math.round((endUtc - todayUtc) / 86400000);

  if (daysLeft < 0) {
    return {
      status: "expired",
      daysLeft,
      label: `Quá hạn ${Math.abs(daysLeft)} ngày`,
    };
  }
  if (daysLeft === 0) {
    return {
      status: "expiring_soon",
      daysLeft: 0,
      label: "Hết hạn hôm nay",
    };
  }
  if (daysLeft <= 30) {
    return {
      status: "expiring_soon",
      daysLeft,
      label: `Còn ${daysLeft} ngày`,
    };
  }
  if (daysLeft <= 60) {
    return {
      status: "upcoming",
      daysLeft,
      label: `Còn ${daysLeft} ngày`,
    };
  }
  return {
    status: "ok",
    daysLeft,
    label: `Còn ${daysLeft} ngày`,
  };
}

// =============================================================================
// 3. Bảng Ngoại ngữ 4 thứ tiếng (Anh / Trung / Hàn / Nhật)
// =============================================================================
export type CoreLanguageCode = "en" | "zh" | "ko" | "ja";

export const CORE_LANGUAGES: Array<{
  code: CoreLanguageCode;
  label: string;
  shortLabel: string;
  flagLabel: string;
}> = [
  { code: "en", label: "Tiếng Anh", shortLabel: "Anh", flagLabel: "EN" },
  { code: "zh", label: "Tiếng Trung", shortLabel: "Trung", flagLabel: "ZH" },
  { code: "ko", label: "Tiếng Hàn", shortLabel: "Hàn", flagLabel: "KO" },
  { code: "ja", label: "Tiếng Nhật", shortLabel: "Nhật", flagLabel: "JA" },
];

export const CORE_LANGUAGE_LEVELS = [
  "Cơ bản",
  "Giao tiếp",
  "Khá",
  "Thành thạo",
] as const;

export function getCoreLanguageLevel(
  languages: LanguageSkill[] | null | undefined,
  code: CoreLanguageCode
): string {
  if (!Array.isArray(languages)) return "";
  const matched = languages.find((l) => {
    const c = (l.code || "").toLowerCase().trim();
    if (c === code) return true;
    const lbl = (l.label || "").toLowerCase();
    if (code === "en" && (lbl.includes("anh") || lbl.includes("english"))) return true;
    if (code === "zh" && (lbl.includes("trung") || lbl.includes("chinese"))) return true;
    if (code === "ko" && (lbl.includes("hàn") || lbl.includes("han") || lbl.includes("korean")))
      return true;
    if (code === "ja" && (lbl.includes("nhật") || lbl.includes("nhat") || lbl.includes("japanese")))
      return true;
    return false;
  });
  return matched?.level?.trim() || "";
}

export function applyFourLanguageLevels(
  existing: LanguageSkill[] | null | undefined,
  levels: Record<CoreLanguageCode, string>
): LanguageSkill[] {
  const coreCodes = new Set<string>(CORE_LANGUAGES.map((l) => l.code));
  const preserved = (existing ?? []).filter(
    (l) => !coreCodes.has((l.code || "").toLowerCase())
  );
  const hasVi = preserved.some((l) => (l.code || "").toLowerCase() === "vi");
  const next: LanguageSkill[] = hasVi
    ? [...preserved]
    : [{ code: "vi", label: "Tiếng Việt", level: "Bản ngữ" }, ...preserved];

  for (const lang of CORE_LANGUAGES) {
    const lvl = (levels[lang.code] || "").trim();
    if (lvl) {
      next.push({
        code: lang.code,
        label: lang.label,
        level: lvl,
      });
    }
  }
  return next;
}

export interface LanguageMatrixSummary {
  totalActiveCaddies: number;
  bilingualCount: number;
  byLanguage: Array<{
    code: CoreLanguageCode;
    label: string;
    shortLabel: string;
    flagLabel: string;
    total: number;
    fluentOrGood: number;
  }>;
}

export function buildLanguageMatrixSummary(
  employees: EmployeeViewModel[]
): LanguageMatrixSummary {
  const active = employees.filter((e) => e.employmentStatus !== "resigned");
  let bilingualCount = 0;

  const counts: Record<CoreLanguageCode, { total: number; fluentOrGood: number }> = {
    en: { total: 0, fluentOrGood: 0 },
    zh: { total: 0, fluentOrGood: 0 },
    ko: { total: 0, fluentOrGood: 0 },
    ja: { total: 0, fluentOrGood: 0 },
  };

  for (const emp of active) {
    let anyLang = false;
    for (const lang of CORE_LANGUAGES) {
      const lvl = getCoreLanguageLevel(emp.languages, lang.code);
      if (lvl) {
        anyLang = true;
        counts[lang.code].total += 1;
        const norm = lvl.toLowerCase();
        if (
          norm.includes("thành thạo") ||
          norm.includes("khá") ||
          norm.includes("tốt") ||
          norm.includes("giao tiếp")
        ) {
          counts[lang.code].fluentOrGood += 1;
        }
      }
    }
    if (anyLang) bilingualCount += 1;
  }

  return {
    totalActiveCaddies: active.length,
    bilingualCount,
    byLanguage: CORE_LANGUAGES.map((l) => ({
      ...l,
      total: counts[l.code].total,
      fluentOrGood: counts[l.code].fluentOrGood,
    })),
  };
}

// =============================================================================
// 4. Sinh nhật 12 tháng
// =============================================================================
export interface BirthdayMonthItem {
  employeeId: string;
  cdCode: string | null;
  employeeCode: string;
  fullName: string;
  avatarUrl: string | null;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
  positionName: string;
  dateOfBirth: string;
  day: number;
  month: number;
  turningAge: number;
  isToday: boolean;
}

export interface BirthdaysYearOverview {
  currentMonth: number;
  currentYear: number;
  totalWithDob: number;
  missingDobCount: number;
  byMonth: Record<number, BirthdayMonthItem[]>;
  missingDobEmployees: Array<{
    employeeId: string;
    cdCode: string | null;
    employeeCode: string;
    fullName: string;
    teamName: string | null;
  }>;
}

export function buildBirthdaysYearOverview(
  employees: EmployeeViewModel[],
  todayIso: string = getTodayIsoVietnam()
): BirthdaysYearOverview {
  const currentYear = Number(todayIso.slice(0, 4));
  const currentMonth = Number(todayIso.slice(5, 7));
  const currentDay = Number(todayIso.slice(8, 10));

  const byMonth: Record<number, BirthdayMonthItem[]> = {};
  for (let m = 1; m <= 12; m += 1) {
    byMonth[m] = [];
  }

  let totalWithDob = 0;
  const missingDobEmployees: BirthdaysYearOverview["missingDobEmployees"] = [];

  for (const emp of employees) {
    if (emp.employmentStatus === "resigned") continue;
    const dob = emp.privateDetails?.dateOfBirth ?? null;
    const match = dob?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) {
      missingDobEmployees.push({
        employeeId: emp.id,
        cdCode: emp.cdCode,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        teamName: emp.teamName,
      });
      continue;
    }

    totalWithDob += 1;
    const birthYear = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12) continue;

    byMonth[month].push({
      employeeId: emp.id,
      cdCode: emp.cdCode,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      avatarUrl: emp.avatarUrl,
      teamId: emp.teamId,
      teamCode: emp.teamCode,
      teamName: emp.teamName,
      positionName: emp.positionName,
      dateOfBirth: `${match[1]}-${match[2]}-${match[3]}`,
      day,
      month,
      turningAge: Math.max(0, currentYear - birthYear),
      isToday: month === currentMonth && day === currentDay,
    });
  }

  for (let m = 1; m <= 12; m += 1) {
    byMonth[m].sort(
      (a, b) =>
        Number(b.isToday) - Number(a.isToday) ||
        a.day - b.day ||
        sortCdCodeAsc(a.cdCode, b.cdCode)
    );
  }

  missingDobEmployees.sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode));

  return {
    currentMonth,
    currentYear,
    totalWithDob,
    missingDobCount: missingDobEmployees.length,
    byMonth,
    missingDobEmployees,
  };
}
