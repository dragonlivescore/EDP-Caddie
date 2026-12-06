import * as XLSX from "xlsx";
import { normalizeVietnamese } from "@/lib/utils";
import type {
  CaddieGrade,
  ContractType,
  Employee,
  EmployeeViewModel,
  EmploymentStatus,
  LanguageSkill,
  Position,
  Team,
} from "@/types/domain";
import type { ValidatedExcelEmployeeRow } from "@/lib/data/repository";

export const EXCEL_TEMPLATE_HEADERS = [
  "Mã NV (*)",
  "Số áo",
  "Họ và tên (*)",
  "Ngày vào làm (YYYY-MM-DD) (*)",
  "Tổ (T1/T2/T3/T4) (*)",
  "Hình thức (Full-time/Part-time) (*)",
  "Hạng Caddie (A/B/C)",
  "Mã vị trí",
  "Trạng thái (active/probation/on_leave/resigned)",
  "Ngoại ngữ (VD: Tiếng Việt, Tiếng Anh)",
  "Tính cách (VD: Vui vẻ, Chu đáo)",
  "Giới tính",
  "Ngày sinh (YYYY-MM-DD)",
  "Số điện thoại",
] as const;

export interface ExcelRowValidationResult {
  rowNumber: number;
  employeeCode: string;
  bibNumber: string | null;
  fullName: string;
  status: "valid_insert" | "valid_update" | "error";
  errors: string[];
  parsed?: ValidatedExcelEmployeeRow;
}

export interface ExcelImportPreview {
  totalRows: number;
  validInsertCount: number;
  validUpdateCount: number;
  errorCount: number;
  rows: ExcelRowValidationResult[];
}

function parseExcelDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (!parsed) return null;
    return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return null;
}

function parseContractType(raw: string): ContractType | null {
  const norm = normalizeVietnamese(raw).replace(/[\s_-]+/g, "");
  if (norm === "fulltime" || norm === "toanthoigian" || norm === "chinhthuc") {
    return "full_time";
  }
  if (norm === "parttime" || norm === "banthoigian" || norm === "thoivu") {
    return "part_time";
  }
  return null;
}

function parseGrade(raw: string): CaddieGrade | null {
  const upper = raw.trim().toUpperCase().replace(/^HẠNG\s*/i, "").replace(/^HANG\s*/i, "");
  if (upper === "A" || upper === "B" || upper === "C") return upper;
  return null;
}

function parseStatus(raw: string): EmploymentStatus {
  const norm = normalizeVietnamese(raw);
  if (norm === "probation" || norm === "thu viec") return "probation";
  if (norm === "on_leave" || norm === "tam nghi") return "on_leave";
  if (norm === "resigned" || norm === "nghi viec") return "resigned";
  return "active";
}

function parseLanguages(raw: string): LanguageSkill[] {
  const parts = raw
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return [{ code: "vi", label: "Tiếng Việt", level: "Bản ngữ" }];
  }
  return parts.map((label) => {
    const norm = normalizeVietnamese(label);
    if (norm.includes("anh") || norm === "en") return { code: "en", label: "Tiếng Anh", level: "Giao tiếp" };
    if (norm.includes("han") || norm === "ko") return { code: "ko", label: "Tiếng Hàn", level: "Giao tiếp" };
    if (norm.includes("trung") || norm === "zh") return { code: "zh", label: "Tiếng Trung", level: "Giao tiếp" };
    if (norm.includes("nhat") || norm === "ja") return { code: "ja", label: "Tiếng Nhật", level: "Giao tiếp" };
    if (norm.includes("viet") || norm === "vi") return { code: "vi", label: "Tiếng Việt", level: "Bản ngữ" };
    return { code: norm.slice(0, 4) || "other", label, level: "Giao tiếp" };
  });
}

function resolveTeam(raw: string, teams: Team[]): Team | null {
  const norm = normalizeVietnamese(raw).replace(/\s+/g, "");
  return (
    teams.find(
      (t) =>
        normalizeVietnamese(t.code).replace(/\s+/g, "") === norm ||
        normalizeVietnamese(t.name).replace(/\s+/g, "") === norm ||
        (norm === "1" && t.code === "T1") ||
        (norm === "2" && t.code === "T2") ||
        (norm === "3" && t.code === "T3") ||
        (norm === "4" && t.code === "T4")
    ) ?? null
  );
}

function resolvePosition(
  rawCode: string,
  grade: CaddieGrade | null,
  positions: Position[]
): Position | null {
  if (rawCode.trim()) {
    const norm = normalizeVietnamese(rawCode).replace(/\s+/g, "");
    const match = positions.find(
      (p) =>
        normalizeVietnamese(p.code).replace(/\s+/g, "") === norm ||
        normalizeVietnamese(p.name).replace(/\s+/g, "") === norm
    );
    if (match) return match;
  }
  if (grade === "A") return positions.find((p) => p.code === "CADDIE_A") ?? null;
  if (grade === "B") return positions.find((p) => p.code === "CADDIE_B") ?? null;
  return positions.find((p) => p.code === "CADDIE_C") ?? positions[0] ?? null;
}

export function parseAndValidateEmployeeExcel(
  buffer: Buffer,
  existingEmployees: Employee[],
  teams: Team[],
  positions: Position[]
): ExcelImportPreview {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { totalRows: 0, validInsertCount: 0, validUpdateCount: 0, errorCount: 0, rows: [] };
  }

  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    blankrows: false,
  });

  if (matrix.length <= 1) {
    return { totalRows: 0, validInsertCount: 0, validUpdateCount: 0, errorCount: 0, rows: [] };
  }

  const existingByCode = new Map(
    existingEmployees.map((e) => [e.employeeCode.toUpperCase(), e])
  );
  const existingByBib = new Map(
    existingEmployees
      .filter((e) => e.bibNumber)
      .map((e) => [e.bibNumber as string, e])
  );

  const seenCodes = new Set<string>();
  const seenBibs = new Set<string>();
  const results: ExcelRowValidationResult[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i] as unknown[];
    const rowNumber = i + 1;
    const str = (idx: number) => String(cols[idx] ?? "").trim();

    // Skip completely empty rows
    if (cols.every((c) => String(c ?? "").trim() === "")) continue;

    const errors: string[] = [];
    const employeeCode = str(0).toUpperCase();
    const bibNumber = str(1) || null;
    const fullName = str(2);
    const hireDate = parseExcelDate(cols[3]);
    const teamRaw = str(4);
    const contractRaw = str(5);
    const gradeRaw = str(6);
    const posRaw = str(7);
    const statusRaw = str(8);
    const langsRaw = str(9);
    const tagsRaw = str(10);
    const gender = str(11) || null;
    const dateOfBirth = parseExcelDate(cols[12]);
    const phone = str(13) || null;

    if (!employeeCode) errors.push("Thiếu Mã NV");
    if (!fullName) errors.push("Thiếu Họ và tên");
    if (!hireDate) errors.push("Ngày vào làm không hợp lệ (dùng YYYY-MM-DD hoặc DD/MM/YYYY)");

    if (employeeCode) {
      if (seenCodes.has(employeeCode)) {
        errors.push(`Trùng Mã NV "${employeeCode}" trong file Excel`);
      }
      seenCodes.add(employeeCode);
    }

    const existingEmp = employeeCode ? existingByCode.get(employeeCode) : undefined;

    if (bibNumber) {
      if (seenBibs.has(bibNumber)) {
        errors.push(`Trùng Số áo "#${bibNumber}" trong file Excel`);
      }
      seenBibs.add(bibNumber);

      const bibOwner = existingByBib.get(bibNumber);
      if (bibOwner && (!existingEmp || bibOwner.id !== existingEmp.id)) {
        errors.push(`Số áo "#${bibNumber}" đã thuộc về ${bibOwner.employeeCode} (${bibOwner.fullName})`);
      }
    }

    const team = resolveTeam(teamRaw, teams);
    if (!team) {
      errors.push(`Tổ "${teamRaw}" không hợp lệ (dùng T1, T2, T3, T4)`);
    }

    const contractType = parseContractType(contractRaw || "Full-time");
    if (!contractType) {
      errors.push(`Hình thức "${contractRaw}" không hợp lệ (Full-time hoặc Part-time)`);
    }

    const grade = gradeRaw ? parseGrade(gradeRaw) : null;
    if (gradeRaw && !grade) {
      errors.push(`Hạng Caddie "${gradeRaw}" không hợp lệ (chỉ A, B hoặc C)`);
    }

    const position = resolvePosition(posRaw, grade, positions);
    if (!position) {
      errors.push(`Không xác định được vị trí "${posRaw}"`);
    }

    if (errors.length > 0) {
      results.push({
        rowNumber,
        employeeCode: employeeCode || "(Trống)",
        bibNumber,
        fullName: fullName || "(Trống)",
        status: "error",
        errors,
      });
      continue;
    }

    const tags = tagsRaw
      .split(/[,;|]/)
      .map((t) => t.trim())
      .filter(Boolean);

    results.push({
      rowNumber,
      employeeCode,
      bibNumber,
      fullName,
      status: existingEmp ? "valid_update" : "valid_insert",
      errors: [],
      parsed: {
        rowNumber,
        employeeCode,
        bibNumber,
        fullName,
        hireDate: hireDate as string,
        teamId: team?.id ?? null,
        positionId: (position as Position).id,
        contractType: contractType as ContractType,
        caddieGrade: grade,
        employmentStatus: parseStatus(statusRaw),
        languages: parseLanguages(langsRaw),
        personalityTags: tags,
        phone,
        dateOfBirth,
        gender,
        isPublicListed: Boolean(bibNumber),
      },
    });
  }

  return {
    totalRows: results.length,
    validInsertCount: results.filter((r) => r.status === "valid_insert").length,
    validUpdateCount: results.filter((r) => r.status === "valid_update").length,
    errorCount: results.filter((r) => r.status === "error").length,
    rows: results,
  };
}

export function buildEmployeeTemplateWorkbook(): Buffer {
  const wb = XLSX.utils.book_new();
  const sampleRows = [
    [...EXCEL_TEMPLATE_HEADERS],
    [
      "CD201",
      "201",
      "Nguyễn Thị Bảo Ngọc",
      "2024-03-15",
      "T1",
      "Full-time",
      "A",
      "CADDIE_A",
      "active",
      "Tiếng Việt, Tiếng Anh, Tiếng Hàn",
      "Vui vẻ, Chu đáo",
      "Nữ",
      "1997-08-20",
      "0909111201",
    ],
    [
      "CD202",
      "202",
      "Trần Hoàng Nam",
      "2025-01-10",
      "T2",
      "Part-time",
      "B",
      "CADDIE_B",
      "active",
      "Tiếng Việt, Tiếng Anh",
      "Nhanh nhẹn, Nhiệt tình",
      "Nam",
      "1999-05-12",
      "0909111202",
    ],
    [
      "CD203",
      "203",
      "Lê Thị Khánh Ly",
      "2026-10-01",
      "T3",
      "Full-time",
      "C",
      "CADDIE_C",
      "probation",
      "Tiếng Việt",
      "Điềm đạm, Kiên nhẫn",
      "Nữ",
      "2001-11-04",
      "0909111203",
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(sampleRows);
  ws["!cols"] = [
    { wch: 12 },
    { wch: 10 },
    { wch: 24 },
    { wch: 24 },
    { wch: 18 },
    { wch: 26 },
    { wch: 18 },
    { wch: 16 },
    { wch: 24 },
    { wch: 30 },
    { wch: 24 },
    { wch: 10 },
    { wch: 20 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, "DanhSachCaddie");

  const guideSheet = XLSX.utils.aoa_to_sheet([
    ["HƯỚNG DẪN NHẬP FILE EXCEL HỒ SƠ CADDIE — EDP CADDIE"],
    ["1. Các cột có dấu (*) là bắt buộc; Mã NV và Số áo phải là duy nhất."],
    ["2. Cột Tổ chấp nhận: T1, T2, T3, T4 (hoặc Tổ 1, Tổ 2, Tổ 3, Tổ 4)."],
    ["3. Cột Hình thức chấp nhận: Full-time hoặc Part-time."],
    ["4. Cột Hạng Caddie chấp nhận: A, B hoặc C (để trống nếu là quản lý/trainer)."],
    ["5. Định dạng ngày chuẩn: YYYY-MM-DD (VD: 2024-03-15) hoặc DD/MM/YYYY."],
    ["6. Trạng thái: active (Đang làm việc), probation (Thử việc), on_leave (Tạm nghỉ), resigned (Nghỉ việc)."],
  ]);
  guideSheet["!cols"] = [{ wch: 80 }];
  XLSX.utils.book_append_sheet(wb, guideSheet, "HuongDan");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function buildEmployeeExportWorkbook(
  employees: EmployeeViewModel[],
  options: { includePii: boolean; includeTotalScore: boolean }
): Buffer {
  const wb = XLSX.utils.book_new();
  const headers = [
    "Mã NV",
    "Số áo",
    "Họ và tên",
    "Tổ / Đội",
    "Vị trí",
    "Hạng",
    "Hình thức",
    "Trạng thái",
    "Ngày vào làm",
    "Kinh nghiệm (năm)",
    "Quản lý trực tiếp",
    "Ngoại ngữ",
    "Thẻ tính cách",
    "Sao công khai",
  ];
  if (options.includeTotalScore) {
    headers.push("Điểm tổng EDP");
  }
  if (options.includePii) {
    headers.push("Giới tính", "Ngày sinh", "Số điện thoại", "Ghi chú hành chính");
  }

  const rows = employees.map((e) => {
    const base: Array<string | number> = [
      e.employeeCode,
      e.bibNumber ?? "",
      e.fullName,
      e.teamName ?? "",
      e.positionName,
      e.caddieGrade ?? "",
      e.contractType === "full_time" ? "Full-time" : "Part-time",
      e.employmentStatus,
      e.hireDate,
      e.experienceYears,
      e.directManagerName ?? "",
      e.languages.map((l) => l.label).join(", "),
      e.personalityTags.join(", "),
      e.publicSkillStars ?? "Chưa có kỳ",
    ];
    if (options.includeTotalScore) {
      base.push(e.canViewTotalScore && e.edpTotalScore !== null ? e.edpTotalScore : "");
    }
    if (options.includePii) {
      base.push(
        e.privateDetails?.gender ?? "",
        e.privateDetails?.dateOfBirth ?? "",
        e.privateDetails?.phone ?? "",
        e.privateDetails?.adminNotes ?? ""
      );
    }
    return base;
  });

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws["!cols"] = headers.map((h) => ({ wch: Math.max(h.length + 4, 15) }));
  XLSX.utils.book_append_sheet(wb, ws, "EDP_Caddies");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
