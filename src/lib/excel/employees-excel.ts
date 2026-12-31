import ExcelJS from "exceljs";
import { sanitizeSpreadsheetCell } from "@/lib/excel/credentials-handover-excel";
import {
  addAoaWorksheet,
  dateToIsoUtc,
  excelCellToString,
  excelSerialToIsoDate,
  isOle2Buffer,
  isZipBuffer,
  LEGACY_XLS_ERROR_MESSAGE,
  loadExcelJsWorkbook,
  parseCsvToMatrix,
  workbookToBuffer,
  worksheetToMatrix,
} from "@/lib/excel/exceljs-helpers";
import {
  isValidIsoCalendarDate,
  normalizeCdCode,
  normalizeVietnamese,
} from "@/lib/utils";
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
  "Mã số CD (VD: 03, 78, 212)",
  "Họ và tên (*)",
  "Mã NV nội bộ (tùy chọn)",
  "Ngày vào làm (YYYY-MM-DD) (*)",
  "Tổ (T1/T2/T3/T4) (*)",
  "Hình thức (Full-time/Part-time) (*)",
  "Hạng CD (A/B/C)",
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
  cdCode: string | null;
  employeeCode: string;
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

const EXCEL_MAX_SCAN_ROWS = 1500;

function parseExcelDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (raw instanceof Date) {
    return dateToIsoUtc(raw);
  }
  if (typeof raw === "number") {
    return excelSerialToIsoDate(raw);
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return isValidIsoCalendarDate(str) ? str : null;
  }
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    return isValidIsoCalendarDate(iso) ? iso : null;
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
  const upper = raw
    .trim()
    .toUpperCase()
    .replace(/^HẠNG\s*/i, "")
    .replace(/^HANG\s*/i, "");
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
    if (norm.includes("anh") || norm === "en")
      return { code: "en", label: "Tiếng Anh", level: "Giao tiếp" };
    if (norm.includes("han") || norm === "ko")
      return { code: "ko", label: "Tiếng Hàn", level: "Giao tiếp" };
    if (norm.includes("trung") || norm === "zh")
      return { code: "zh", label: "Tiếng Trung", level: "Giao tiếp" };
    if (norm.includes("nhat") || norm === "ja")
      return { code: "ja", label: "Tiếng Nhật", level: "Giao tiếp" };
    if (norm.includes("viet") || norm === "vi")
      return { code: "vi", label: "Tiếng Việt", level: "Bản ngữ" };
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

export async function parseAndValidateEmployeeExcel(
  buffer: Buffer,
  existingEmployees: Employee[],
  teams: Team[],
  positions: Position[]
): Promise<ExcelImportPreview> {
  let matrix: unknown[][] = [];
  if (isOle2Buffer(buffer)) {
    throw new Error(LEGACY_XLS_ERROR_MESSAGE);
  }
  if (isZipBuffer(buffer)) {
    const workbook = await loadExcelJsWorkbook(buffer, {
      maxRows: EXCEL_MAX_SCAN_ROWS + 50,
    });
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      return {
        totalRows: 0,
        validInsertCount: 0,
        validUpdateCount: 0,
        errorCount: 0,
        rows: [],
      };
    }
    matrix = worksheetToMatrix(sheet, { maxRows: EXCEL_MAX_SCAN_ROWS });
  } else {
    matrix = parseCsvToMatrix(buffer, EXCEL_MAX_SCAN_ROWS);
  }

  const headerIdx = matrix.findIndex((row) =>
    row.some((c) => excelCellToString(c) !== "")
  );
  if (headerIdx === -1 || headerIdx + 1 >= matrix.length) {
    return {
      totalRows: 0,
      validInsertCount: 0,
      validUpdateCount: 0,
      errorCount: 0,
      rows: [],
    };
  }

  const existingByCode = new Map(
    existingEmployees.map((e) => [e.employeeCode.toUpperCase(), e])
  );
  const existingActiveByCd = new Map(
    existingEmployees
      .filter((e) => e.cdCode && e.employmentStatus !== "resigned")
      .map((e) => [e.cdCode as string, e])
  );

  const seenCodes = new Set<string>();
  const seenCdCodes = new Set<string>();
  const results: ExcelRowValidationResult[] = [];

  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const cols = matrix[i] as unknown[];
    const rowNumber = i + 1;
    const str = (idx: number) => excelCellToString(cols[idx]);

    if (cols.every((c) => excelCellToString(c) === "")) continue;

    const errors: string[] = [];
    const cdCode = normalizeCdCode(str(0));
    const fullName = str(1);
    const rawEmpCode = str(2).toUpperCase();
    const employeeCode = rawEmpCode || (cdCode ? `CD${cdCode}` : "");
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

    if (!cdCode && !employeeCode) {
      errors.push("Thiếu Mã số CD (hoặc Mã NV nội bộ)");
    }
    if (!fullName) errors.push("Thiếu Họ và tên");
    if (!hireDate) {
      errors.push("Ngày vào làm không hợp lệ (dùng YYYY-MM-DD hoặc DD/MM/YYYY)");
    }

    if (employeeCode) {
      if (seenCodes.has(employeeCode)) {
        errors.push(`Trùng Mã NV "${employeeCode}" trong file Excel`);
      }
      seenCodes.add(employeeCode);
    }

    const employmentStatus = parseStatus(statusRaw);
    const existingByEmpCode = employeeCode
      ? existingByCode.get(employeeCode)
      : undefined;
    const cdOwner = cdCode ? existingActiveByCd.get(cdCode) : undefined;
    // Chỉ coi là cập nhật cùng nhân sự nếu khớp Mã NV nội bộ, hoặc người dùng bỏ trống cột Mã NV và khớp Mã số CD
    const existingEmp =
      existingByEmpCode || (!rawEmpCode && cdOwner ? cdOwner : undefined);

    if (cdCode) {
      if (seenCdCodes.has(cdCode)) {
        errors.push(`Trùng Mã số CD "${cdCode}" trong file Excel`);
      }
      seenCdCodes.add(cdCode);

      if (
        employmentStatus !== "resigned" &&
        cdOwner &&
        (!existingEmp || cdOwner.id !== existingEmp.id)
      ) {
        errors.push(
          `Mã số CD "${cdCode}" đang thuộc về ${cdOwner.fullName} (${cdOwner.employeeCode})`
        );
      }
    }

    const team = resolveTeam(teamRaw, teams);
    if (!team) {
      errors.push(`Tổ "${teamRaw}" không hợp lệ (dùng T1, T2, T3, T4)`);
    }

    const contractType = parseContractType(contractRaw || "Full-time");
    if (!contractType) {
      errors.push(
        `Hình thức "${contractRaw}" không hợp lệ (Full-time hoặc Part-time)`
      );
    }

    const grade = gradeRaw ? parseGrade(gradeRaw) : null;
    if (gradeRaw && !grade) {
      errors.push(`Hạng CD "${gradeRaw}" không hợp lệ (chỉ A, B hoặc C)`);
    }

    const position = resolvePosition(posRaw, grade, positions);
    if (!position) {
      errors.push(`Không xác định được vị trí "${posRaw}"`);
    }

    if (errors.length > 0) {
      results.push({
        rowNumber,
        cdCode,
        employeeCode: employeeCode || "(Trống)",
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
      cdCode,
      employeeCode,
      fullName,
      status: existingEmp ? "valid_update" : "valid_insert",
      errors: [],
      parsed: {
        rowNumber,
        employeeCode,
        cdCode,
        fullName,
        hireDate: hireDate as string,
        teamId: team?.id ?? null,
        positionId: (position as Position).id,
        contractType: contractType as ContractType,
        caddieGrade: grade,
        employmentStatus,
        languages: parseLanguages(langsRaw),
        personalityTags: tags,
        phone,
        dateOfBirth,
        gender,
        isPublicListed: false,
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

export async function buildEmployeeTemplateWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const sampleRows = [
    [...EXCEL_TEMPLATE_HEADERS],
    [
      "211",
      "Nguyễn Thị Bảo Ngọc",
      "CD211",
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
      "0909111211",
    ],
    [
      "212",
      "Trần Hoàng Nam",
      "CD212",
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
      "0909111212",
    ],
    [
      "213",
      "Lê Thị Khánh Ly",
      "CD213",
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
      "0909111213",
    ],
  ];

  addAoaWorksheet(
    wb,
    "DanhSachCD",
    sampleRows,
    [24, 24, 22, 24, 18, 26, 16, 16, 26, 30, 24, 10, 20, 16],
    [1, 3, 14]
  );

  addAoaWorksheet(
    wb,
    "HuongDan",
    [
      ["HƯỚNG DẪN NHẬP FILE EXCEL HỒ SƠ CADDIE (CD) — EDP CADDIE v3.0"],
      [
        "1. Định dạng Mã số CD: 1 chữ số tự thêm tiền tố 0 (VD: nhập 3 -> 03), 2 số giữ nguyên (78), 3 số giữ nguyên (212).",
      ],
      [
        "2. Nếu bỏ trống cột Mã NV nội bộ, hệ thống tự sinh theo Mã số CD (VD: CD03, CD78, CD212).",
      ],
      ["3. Cột Tổ chấp nhận: T1, T2, T3, T4 (hoặc Tổ 1, Tổ 2, Tổ 3, Tổ 4)."],
      ["4. Cột Hình thức chấp nhận: Full-time hoặc Part-time."],
      ["5. Cột Hạng CD chấp nhận: A, B hoặc C (để trống nếu là quản lý/trainer)."],
      ["6. Định dạng ngày chuẩn: YYYY-MM-DD (VD: 2024-03-15) hoặc DD/MM/YYYY."],
      [
        "7. Trạng thái: active (Đang làm việc), probation (Thử việc), on_leave (Tạm nghỉ), resigned (Nghỉ việc).",
      ],
    ],
    [90]
  );

  return workbookToBuffer(wb);
}

export async function buildEmployeeExportWorkbook(
  employees: EmployeeViewModel[],
  options: { includePii: boolean; includeTotalScore: boolean }
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const headers = [
    "Mã số CD",
    "Họ và tên",
    "Mã NV",
    "Tổ / Đội",
    "Vị trí",
    "Hạng",
    "Hình thức",
    "Trạng thái",
    "Ngày vào làm",
    "Kinh nghiệm (năm)",
    "Quản lý trực tiếp",
    "Phạt tháng này (lần)",
    "Ngày phạt tháng này",
    "Xin nghỉ tháng này",
    "Xin đổi ca tháng này",
    "Ngoại ngữ",
    "Thẻ tính cách",
  ];
  if (options.includeTotalScore) {
    headers.push("Điểm tổng EDP");
  }
  if (options.includePii) {
    headers.push("Giới tính", "Ngày sinh", "Số điện thoại", "Ghi chú hành chính");
  }

  const rows = employees.map((e) => {
    const base: Array<string | number> = [
      sanitizeSpreadsheetCell(e.cdCode ?? ""),
      sanitizeSpreadsheetCell(e.fullName),
      sanitizeSpreadsheetCell(e.employeeCode),
      sanitizeSpreadsheetCell(e.teamName ?? ""),
      sanitizeSpreadsheetCell(e.positionName),
      sanitizeSpreadsheetCell(e.caddieGrade ?? ""),
      e.contractType === "full_time" ? "Full-time" : "Part-time",
      e.employmentStatus,
      e.hireDate,
      e.experienceYears,
      sanitizeSpreadsheetCell(e.directManagerName ?? ""),
      e.currentMonthOps?.penaltyCount ?? 0,
      e.currentMonthOps?.totalPenaltyDays ?? 0,
      e.currentMonthOps?.leaveCount ?? 0,
      e.currentMonthOps?.shiftSwapCount ?? 0,
      sanitizeSpreadsheetCell(e.languages.map((l) => l.label).join(", ")),
      sanitizeSpreadsheetCell(e.personalityTags.join(", ")),
    ];
    if (options.includeTotalScore) {
      base.push(e.canViewTotalScore && e.edpTotalScore !== null ? e.edpTotalScore : "");
    }
    if (options.includePii) {
      base.push(
        sanitizeSpreadsheetCell(e.privateDetails?.gender ?? ""),
        sanitizeSpreadsheetCell(e.privateDetails?.dateOfBirth ?? ""),
        sanitizeSpreadsheetCell(e.privateDetails?.phone ?? ""),
        sanitizeSpreadsheetCell(e.privateDetails?.adminNotes ?? "")
      );
    }
    return base;
  });

  addAoaWorksheet(
    wb,
    "DanhSach_CD",
    [headers, ...rows],
    headers.map((h) => Math.max(h.length + 4, 15))
  );

  return workbookToBuffer(wb);
}

export interface HireDateSyncRow {
  rowNumber: number;
  msnvInput: string;
  cdInput: string;
  fullNameInput: string;
  hireDateRaw: string;
  hireDateParsed: string | null;
  matchedEmployeeId: string | null;
  matchedEmployeeCode: string | null;
  matchedCdCode: string | null;
  matchedFullName: string | null;
  matchedBy: "employee_code" | "cd_code" | "full_name" | null;
  currentHireDate: string | null;
  status: "valid_update" | "unchanged" | "not_found" | "error";
  note: string;
}

export interface HireDateSyncPreview {
  sheetName: string | null;
  headerRowNumber: number | null;
  totalRows: number;
  updateCount: number;
  unchangedCount: number;
  notFoundCount: number;
  errorCount: number;
  rows: HireDateSyncRow[];
}

function parseFlexibleExcelDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (raw instanceof Date) {
    const iso = dateToIsoUtc(raw);
    if (!iso) return null;
    const year = Number(iso.slice(0, 4));
    return year >= 1990 && year <= 2100 ? iso : null;
  }
  if (typeof raw === "number") {
    const iso = excelSerialToIsoDate(raw);
    if (!iso) return null;
    const year = Number(iso.slice(0, 4));
    return year >= 1990 && year <= 2100 ? iso : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  const ymd = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (y >= 1990 && y <= 2100) {
      const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (isValidIsoCalendarDate(iso)) return iso;
    }
  }
  const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (y >= 1990 && y <= 2100) {
      const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (isValidIsoCalendarDate(iso)) return iso;
    }
  }
  return null;
}

function detectHireDateHeaderColumns(matrix: unknown[][]): {
  headerIndex: number;
  msnvCol: number;
  cdCol: number;
  nameCol: number;
  hireDateCol: number;
} | null {
  const maxScan = Math.min(matrix.length, 15);
  for (let r = 0; r < maxScan; r++) {
    const row = (matrix[r] ?? []) as unknown[];
    let msnvCol = -1;
    let cdCol = -1;
    let nameCol = -1;
    let hireDateCol = -1;

    for (let c = 0; c < row.length; c++) {
      const h = normalizeVietnamese(String(row[c] ?? ""))
        .replace(/[*()_]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!h) continue;
      if (
        msnvCol === -1 &&
        (h === "msnv" ||
          h === "ma nv" ||
          h === "ma nhan vien" ||
          h === "employee code" ||
          h.startsWith("ma nv ") ||
          h.includes("msnv"))
      ) {
        msnvCol = c;
      } else if (
        cdCol === -1 &&
        (h === "so cd" ||
          h === "ma so cd" ||
          h === "ma cd" ||
          h === "cd code" ||
          h === "cd" ||
          h.startsWith("ma so cd"))
      ) {
        cdCol = c;
      } else if (
        nameCol === -1 &&
        (h.includes("ho va ten") ||
          h === "ho ten" ||
          h === "full name" ||
          h === "ten nhan vien")
      ) {
        nameCol = c;
      } else if (
        hireDateCol === -1 &&
        (h.includes("ngay vao lam") ||
          h === "ngay vao" ||
          h.includes("ngay nhan viec") ||
          h.includes("ngay bat dau") ||
          h.includes("ngay thu viec") ||
          h === "hire date" ||
          h === "start date" ||
          h.includes("ngay ky hd"))
      ) {
        hireDateCol = c;
      }
    }

    if (hireDateCol !== -1 && (msnvCol !== -1 || cdCol !== -1 || nameCol !== -1)) {
      return { headerIndex: r, msnvCol, cdCol, nameCol, hireDateCol };
    }
  }
  return null;
}

export async function parseAndValidateHireDateExcel(
  buffer: Buffer,
  existingEmployees: Employee[]
): Promise<HireDateSyncPreview> {
  if (isOle2Buffer(buffer)) {
    throw new Error(LEGACY_XLS_ERROR_MESSAGE);
  }

  let chosenSheet: string | null = null;
  let chosenMatrix: unknown[][] = [];
  let cols: ReturnType<typeof detectHireDateHeaderColumns> = null;

  if (isZipBuffer(buffer)) {
    const workbook = await loadExcelJsWorkbook(buffer);
    const sheets = workbook.worksheets;
    if (sheets.length === 0) {
      return {
        sheetName: null,
        headerRowNumber: null,
        totalRows: 0,
        updateCount: 0,
        unchangedCount: 0,
        notFoundCount: 0,
        errorCount: 0,
        rows: [],
      };
    }

    const activeIdx = workbook.views?.[0]?.activeTab;
    const candidateOrder =
      typeof activeIdx === "number" && sheets[activeIdx]
        ? [sheets[activeIdx], ...sheets.filter((_, idx) => idx !== activeIdx)]
        : sheets;

    for (const ws of candidateOrder) {
      const matrix = worksheetToMatrix(ws, { maxRows: EXCEL_MAX_SCAN_ROWS });
      const detected = detectHireDateHeaderColumns(matrix);
      if (detected) {
        chosenSheet = ws.name;
        chosenMatrix = matrix;
        cols = detected;
        break;
      }
    }
  } else {
    const matrix = parseCsvToMatrix(buffer, EXCEL_MAX_SCAN_ROWS);
    const detected = detectHireDateHeaderColumns(matrix);
    if (detected) {
      chosenSheet = "CSV";
      chosenMatrix = matrix;
      cols = detected;
    }
  }

  if (!chosenSheet || !cols) {
    return {
      sheetName: null,
      headerRowNumber: null,
      totalRows: 0,
      updateCount: 0,
      unchangedCount: 0,
      notFoundCount: 0,
      errorCount: 1,
      rows: [
        {
          rowNumber: 1,
          msnvInput: "",
          cdInput: "",
          fullNameInput: "",
          hireDateRaw: "",
          hireDateParsed: null,
          matchedEmployeeId: null,
          matchedEmployeeCode: null,
          matchedCdCode: null,
          matchedFullName: null,
          matchedBy: null,
          currentHireDate: null,
          status: "error",
          note: "Không tìm thấy cột 'Ngày vào làm' kèm cột định danh ('MSNV' / 'Số CD' / 'Họ và tên') trong 15 dòng đầu của các sheet.",
        },
      ],
    };
  }

  const byCode = new Map<string, Employee>();
  const byCd = new Map<string, Employee>();
  const byName = new Map<string, Employee[]>();

  for (const emp of existingEmployees) {
    byCode.set(emp.employeeCode.toUpperCase(), emp);
    if (emp.cdCode && emp.employmentStatus !== "resigned") {
      byCd.set(emp.cdCode, emp);
    }
    const normName = normalizeVietnamese(emp.fullName).replace(/\s+/g, " ").trim();
    if (normName) {
      const list = byName.get(normName) ?? [];
      list.push(emp);
      byName.set(normName, list);
    }
  }

  const rows: HireDateSyncRow[] = [];
  for (let r = cols.headerIndex + 1; r < chosenMatrix.length; r++) {
    const line = (chosenMatrix[r] ?? []) as unknown[];
    const msnvInput = cols.msnvCol >= 0 ? excelCellToString(line[cols.msnvCol]).toUpperCase() : "";
    const cdInput = cols.cdCol >= 0 ? excelCellToString(line[cols.cdCol]) : "";
    const fullNameInput =
      cols.nameCol >= 0 ? excelCellToString(line[cols.nameCol]).replace(/\s+/g, " ") : "";
    const rawDateVal = line[cols.hireDateCol];
    const hireDateRaw = excelCellToString(rawDateVal);

    if (!msnvInput && !cdInput && !fullNameInput) continue;

    let matched: Employee | null = null;
    let matchedBy: HireDateSyncRow["matchedBy"] = null;
    let nameAmbiguous = false;

    if (msnvInput && byCode.has(msnvInput)) {
      matched = byCode.get(msnvInput) ?? null;
      matchedBy = "employee_code";
    } else if (cdInput) {
      const normCd = normalizeCdCode(cdInput);
      if (normCd && byCd.has(normCd)) {
        matched = byCd.get(normCd) ?? null;
        matchedBy = "cd_code";
      }
    }

    if (!matched && fullNameInput) {
      const normName = normalizeVietnamese(fullNameInput).replace(/\s+/g, " ").trim();
      const hits = byName.get(normName) ?? [];
      if (hits.length === 1) {
        matched = hits[0];
        matchedBy = "full_name";
      } else if (hits.length > 1) {
        nameAmbiguous = true;
      }
    }

    const hireDateParsed = parseFlexibleExcelDate(rawDateVal);

    if (nameAmbiguous) {
      rows.push({
        rowNumber: r + 1,
        msnvInput,
        cdInput,
        fullNameInput,
        hireDateRaw,
        hireDateParsed,
        matchedEmployeeId: null,
        matchedEmployeeCode: null,
        matchedCdCode: null,
        matchedFullName: null,
        matchedBy: null,
        currentHireDate: null,
        status: "error",
        note: `Trùng tên "${fullNameInput}" — cần bổ sung MSNV hoặc Số CD để khớp chính xác.`,
      });
      continue;
    }

    if (!matched) {
      rows.push({
        rowNumber: r + 1,
        msnvInput,
        cdInput,
        fullNameInput,
        hireDateRaw,
        hireDateParsed,
        matchedEmployeeId: null,
        matchedEmployeeCode: null,
        matchedCdCode: null,
        matchedFullName: null,
        matchedBy: null,
        currentHireDate: null,
        status: "not_found",
        note: "Không tìm thấy nhân sự khớp trong hệ thống (sẽ bỏ qua).",
      });
      continue;
    }

    if (!hireDateParsed) {
      rows.push({
        rowNumber: r + 1,
        msnvInput,
        cdInput,
        fullNameInput,
        hireDateRaw,
        hireDateParsed: null,
        matchedEmployeeId: matched.id,
        matchedEmployeeCode: matched.employeeCode,
        matchedCdCode: matched.cdCode,
        matchedFullName: matched.fullName,
        matchedBy,
        currentHireDate: matched.hireDate,
        status: "error",
        note: hireDateRaw
          ? `Ngày vào làm "${hireDateRaw}" không đúng định dạng (dùng DD/MM/YYYY hoặc YYYY-MM-DD).`
          : "Ô Ngày vào làm đang trống.",
      });
      continue;
    }

    if (matched.hireDate === hireDateParsed) {
      rows.push({
        rowNumber: r + 1,
        msnvInput,
        cdInput,
        fullNameInput,
        hireDateRaw,
        hireDateParsed,
        matchedEmployeeId: matched.id,
        matchedEmployeeCode: matched.employeeCode,
        matchedCdCode: matched.cdCode,
        matchedFullName: matched.fullName,
        matchedBy,
        currentHireDate: matched.hireDate,
        status: "unchanged",
        note: "Ngày vào làm không đổi.",
      });
      continue;
    }

    rows.push({
      rowNumber: r + 1,
      msnvInput,
      cdInput,
      fullNameInput,
      hireDateRaw,
      hireDateParsed,
      matchedEmployeeId: matched.id,
      matchedEmployeeCode: matched.employeeCode,
      matchedCdCode: matched.cdCode,
      matchedFullName: matched.fullName,
      matchedBy,
      currentHireDate: matched.hireDate,
      status: "valid_update",
      note: `Khớp theo ${matchedBy === "employee_code" ? "MSNV" : matchedBy === "cd_code" ? "Số CD" : "Họ tên"}: ${matched.hireDate} → ${hireDateParsed}`,
    });
  }

  return {
    sheetName: chosenSheet,
    headerRowNumber: cols.headerIndex + 1,
    totalRows: rows.length,
    updateCount: rows.filter((x) => x.status === "valid_update").length,
    unchangedCount: rows.filter((x) => x.status === "unchanged").length,
    notFoundCount: rows.filter((x) => x.status === "not_found").length,
    errorCount: rows.filter((x) => x.status === "error").length,
    rows,
  };
}
