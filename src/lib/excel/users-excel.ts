import * as XLSX from "xlsx";
import { validatePasswordStrength } from "@/lib/auth/password-policy";
import { sanitizeSpreadsheetCell } from "@/lib/excel/credentials-handover-excel";
import { ALL_ROLE_CODES, ROLE_META, canAssignRole } from "@/lib/rbac/permissions";
import {
  formatDateTimeVi,
  getCdNameSearchRank,
  normalizeCdCode,
  normalizeVietnamese,
} from "@/lib/utils";
import type {
  Employee,
  RoleCode,
  SessionUser,
  Team,
  UserAccount,
} from "@/types/domain";

export type SafeUserAccount = Omit<UserAccount, "passwordPlainDemo">;

export const USERS_IMPORT_MAX_ROWS = 1000;

export const USERS_TEMPLATE_HEADERS = [
  "Email (*)",
  "Họ và tên (*)",
  "Mã NV (MSNV)",
  "Mã số CD",
  "Vai trò (*)",
  "Tổ phụ trách (T1..T4)",
  "Trạng thái (active/locked)",
  "Mật khẩu khởi tạo (chỉ dùng khi tạo mới)",
] as const;

const ROLE_STATUS_LABELS: Record<string, string> = {
  active: "Đang làm việc",
  probation: "Thử việc",
  on_leave: "Tạm nghỉ",
  resigned: "Đã nghỉ việc",
};

export interface UsersExcelParsedRow {
  email: string;
  fullName: string;
  employeeCode: string | null;
  cdCode: string | null;
  matchedEmployeeId: string | null;
  roles: RoleCode[];
  scopedTeamIds: string[];
  isActive: boolean;
  /** Mật khẩu riêng cho dòng tạo mới (CHỈ dùng server-side khi commit, KHÔNG trả về trong preview) */
  initialPassword?: string;
  hasCustomPassword: boolean;
  existingUserId: string | null;
}

export interface UsersExcelRowResult {
  rowNumber: number;
  email: string;
  fullName: string;
  employeeCode: string | null;
  cdCode: string | null;
  roles: RoleCode[];
  teamCodes: string[];
  isActive: boolean;
  hasCustomPassword: boolean;
  status: "valid_insert" | "valid_update" | "error";
  errors: string[];
  parsed?: UsersExcelParsedRow;
}

export interface UsersExcelImportPreview {
  totalRows: number;
  validInsertCount: number;
  validUpdateCount: number;
  errorCount: number;
  rows: UsersExcelRowResult[];
}

export function filterUsersForExport(params: {
  users: SafeUserAccount[];
  employees: Array<
    Pick<Employee, "id" | "employeeCode" | "cdCode" | "teamId" | "employmentStatus">
  >;
  filters?: {
    role?: string;
    status?: string;
    teamId?: string;
    search?: string;
  };
}): SafeUserAccount[] {
  const empById = new Map(params.employees.map((e) => [e.id, e]));
  const role = params.filters?.role?.trim() || "";
  const status = params.filters?.status?.trim() || "";
  const teamId = params.filters?.teamId?.trim() || "";
  const trimmedSearch = (params.filters?.search || "").trim();

  const matched = params.users
    .map((u) => {
      const emp = u.employeeId ? empById.get(u.employeeId) : undefined;
      if (role && role !== "all" && !u.roles.includes(role as RoleCode)) {
        return null;
      }
      if (teamId && teamId !== "all") {
        const inScope = u.scopedTeamIds.includes(teamId);
        const inEmpTeam = emp?.teamId === teamId;
        if (!inScope && !inEmpTeam) return null;
      }
      if (status && status !== "all") {
        if (status === "active" && !u.isActive) return null;
        if (status === "locked" && u.isActive) return null;
        if (status === "never_logged_in" && u.lastLoginAt) return null;
        if (status === "must_change_password" && !u.mustChangePassword) return null;
        if (
          status === "resigned_active" &&
          !(u.isActive && emp?.employmentStatus === "resigned")
        ) {
          return null;
        }
      }
      const rank = trimmedSearch
        ? getCdNameSearchRank(
            { cdCode: emp?.cdCode ?? null, fullName: u.fullName, extraText: u.email },
            trimmedSearch
          )
        : 0;
      if (rank === null) return null;
      return { u, rank };
    })
    .filter((x): x is { u: SafeUserAccount; rank: number } => x !== null);

  if (trimmedSearch) {
    matched.sort((a, b) => a.rank - b.rank);
  }
  return matched.map(({ u }) => u);
}

/**
 * Xuất danh sách tài khoản từ DB ra Excel (.xlsx).
 * TUYỆT ĐỐI KHÔNG bao gồm bất kỳ cột mật khẩu nào.
 */
export function buildUsersExportWorkbook(params: {
  users: SafeUserAccount[];
  employees: Array<
    Pick<Employee, "id" | "employeeCode" | "cdCode" | "employmentStatus">
  >;
  teams: Team[];
}): Buffer {
  const empById = new Map(params.employees.map((e) => [e.id, e]));
  const teamById = new Map(params.teams.map((t) => [t.id, t]));

  const header = [
    "STT",
    "Email đăng nhập",
    "Họ và tên",
    "Mã NV (MSNV)",
    "Mã số CD",
    "Trạng thái nhân sự",
    "Vai trò (mã)",
    "Vai trò (tên)",
    "Phạm vi Tổ",
    "Trạng thái tài khoản",
    "Bắt buộc đổi MK",
    "Đăng nhập gần nhất",
    "Đổi MK gần nhất",
    "Ngày tạo",
  ];

  const dataRows = params.users.map((u, idx) => {
    const emp = u.employeeId ? empById.get(u.employeeId) : undefined;
    const roleCodes = u.roles.join(", ");
    const roleNames = u.roles
      .map((rc) => ROLE_META[rc]?.shortLabel || rc)
      .join(", ");
    const teamCodes =
      u.scopedTeamIds.length > 0
        ? u.scopedTeamIds
            .map((tid) => teamById.get(tid)?.code || tid)
            .join(", ")
        : u.roles.length === 1 && u.roles[0] === "caddy_employee"
          ? "Cá nhân (Self)"
          : "Toàn bộ phận";

    return [
      idx + 1,
      sanitizeSpreadsheetCell(u.email),
      sanitizeSpreadsheetCell(u.fullName),
      sanitizeSpreadsheetCell(emp?.employeeCode || ""),
      sanitizeSpreadsheetCell(emp?.cdCode || ""),
      emp
        ? sanitizeSpreadsheetCell(
            ROLE_STATUS_LABELS[emp.employmentStatus] || emp.employmentStatus
          )
        : "Chưa liên kết",
      sanitizeSpreadsheetCell(roleCodes),
      sanitizeSpreadsheetCell(roleNames),
      sanitizeSpreadsheetCell(teamCodes),
      u.isActive ? "Hoạt động" : "Đã khóa",
      u.mustChangePassword ? "Có" : "Không",
      u.lastLoginAt ? formatDateTimeVi(u.lastLoginAt) : "Chưa đăng nhập",
      u.passwordChangedAt ? formatDateTimeVi(u.passwordChangedAt) : "Chưa đổi",
      u.createdAt ? formatDateTimeVi(u.createdAt) : "",
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet([header, ...dataRows]);
  ws["!cols"] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 26 },
    { wch: 14 },
    { wch: 10 },
    { wch: 16 },
    { wch: 28 },
    { wch: 22 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "TaiKhoanHeThong");
  return Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

export function buildUsersImportTemplateWorkbook(teams: Team[]): Buffer {
  const squadTeams = teams.filter((t) => t.teamType === "caddie_squad");
  const firstTeamCode = squadTeams[0]?.code || "T1";

  const sheet1Rows = [
    [...USERS_TEMPLATE_HEADERS],
    [
      "cd999@dgl.vn",
      "Nguyễn Văn Mẫu",
      "NV999",
      "999",
      "caddy_employee",
      "",
      "active",
      "",
    ],
    [
      "totruong.mau@dgl.vn",
      "Trần Thị Tổ Trưởng Mẫu",
      "",
      "",
      "caddy_supervisor, caddy_trainer",
      firstTeamCode,
      "active",
      "",
    ],
  ];

  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Rows);
  ws1["!cols"] = [
    { wch: 28 },
    { wch: 26 },
    { wch: 14 },
    { wch: 12 },
    { wch: 30 },
    { wch: 20 },
    { wch: 22 },
    { wch: 34 },
  ];

  const guideRows: Array<Array<string>> = [
    ["HƯỚNG DẪN NHẬP FILE EXCEL TÀI KHOẢN"],
    [],
    ["1. Quy tắc chung"],
    ["- Không đổi tên hoặc xóa dòng tiêu đề ở sheet DanhSachTaiKhoan."],
    ["- Chế độ 'Chỉ tạo mới (Insert only)': Bỏ qua các email đã tồn tại trên hệ thống."],
    [
      "- Chế độ 'Tạo mới & Cập nhật (Upsert)': Cập nhật họ tên, vai trò, tổ, trạng thái cho email đã tồn tại. TUYỆT ĐỐI KHÔNG ghi đè mật khẩu của tài khoản đang có.",
    ],
    [
      "- Cột 'Mật khẩu khởi tạo': Chỉ áp dụng cho dòng tạo mới. Nếu bỏ trống, hệ thống dùng mật khẩu mặc định hoặc tự sinh ngẫu nhiên (hiển thị 1 lần sau khi nhập).",
    ],
    ["- Có thể nhập nhiều vai trò phân cách bằng dấu phẩy (,) hoặc chấm phẩy (;)."],
    [
      "- Quyền system_admin chỉ do System Admin nhập; quyền caddy_master chỉ do System Admin hoặc Caddie Master nhập.",
    ],
    [],
    ["2. Bảng mã vai trò hợp lệ", "Tên vai trò", "Ghi chú"],
    ...ALL_ROLE_CODES.map((rc) => [rc, ROLE_META[rc].label, ROLE_META[rc].scopeNote]),
    [],
    ["3. Bảng mã Tổ phụ trách hợp lệ", "Tên tổ"],
    ...squadTeams.map((t) => [t.code, t.name]),
    [],
    ["4. Giá trị cột Trạng thái"],
    ["active", "Đang hoạt động (mặc định nếu bỏ trống)"],
    ["locked", "Đã khóa tài khoản"],
  ];

  const ws2 = XLSX.utils.aoa_to_sheet(guideRows);
  ws2["!cols"] = [{ wch: 52 }, { wch: 38 }, { wch: 44 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws1, "DanhSachTaiKhoan");
  XLSX.utils.book_append_sheet(wb, ws2, "HuongDan");
  return Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

function parseRoleCell(raw: string): { roles: RoleCode[]; invalid: string[] } {
  const validSet = new Set<string>(ALL_ROLE_CODES);
  const parts = raw
    .split(/[,;|]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const roles: RoleCode[] = [];
  const invalid: string[] = [];

  for (const part of parts) {
    if (validSet.has(part)) {
      if (!roles.includes(part as RoleCode)) roles.push(part as RoleCode);
      continue;
    }
    const norm = normalizeVietnamese(part);
    const matched = ALL_ROLE_CODES.find(
      (rc) =>
        normalizeVietnamese(ROLE_META[rc].shortLabel) === norm ||
        normalizeVietnamese(ROLE_META[rc].label) === norm
    );
    if (matched) {
      if (!roles.includes(matched)) roles.push(matched);
    } else {
      invalid.push(part);
    }
  }
  return { roles, invalid };
}

function parseActiveCell(raw: string): { isActive: boolean; valid: boolean } {
  if (!raw.trim()) return { isActive: true, valid: true };
  const norm = normalizeVietnamese(raw);
  if (
    ["active", "hoat dong", "mo", "mo khoa", "true", "1", "yes", "co"].includes(norm)
  ) {
    return { isActive: true, valid: true };
  }
  if (
    ["locked", "inactive", "khoa", "da khoa", "tam khoa", "false", "0", "no", "khong"].includes(norm)
  ) {
    return { isActive: false, valid: true };
  }
  return { isActive: true, valid: false };
}

export function stripPasswordsFromPreview(
  preview: UsersExcelImportPreview
): UsersExcelImportPreview {
  return {
    ...preview,
    rows: preview.rows.map((r) => ({
      ...r,
      parsed: r.parsed
        ? {
            ...r.parsed,
            initialPassword: undefined,
          }
        : undefined,
    })),
  };
}

export function parseAndValidateUsersExcel(
  buffer: Buffer,
  params: {
    existingUsers: SafeUserAccount[];
    employees: Array<
      Pick<Employee, "id" | "employeeCode" | "cdCode" | "employmentStatus" | "userId">
    >;
    teams: Team[];
    actor: SessionUser;
  }
): UsersExcelImportPreview {
  const wb = XLSX.read(buffer, {
    type: "buffer",
    cellFormula: false,
    sheetRows: USERS_IMPORT_MAX_ROWS + 15,
  });
  const sheetName = wb.SheetNames.includes("DanhSachTaiKhoan")
    ? "DanhSachTaiKhoan"
    : wb.SheetNames[0];
  if (!sheetName) {
    throw new Error("File Excel không có sheet nào.");
  }
  const sheet = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<Array<unknown>>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  });

  if (matrix.length < 2) {
    throw new Error("File Excel không có dữ liệu tài khoản.");
  }

  // Locate header row flexibly within first 10 rows
  let headerIdx = -1;
  let emailCol = -1;
  let nameCol = -1;
  let msnvCol = -1;
  let cdCol = -1;
  let roleCol = -1;
  let teamCol = -1;
  let statusCol = -1;
  let passwordCol = -1;

  for (let r = 0; r < Math.min(matrix.length, 10); r += 1) {
    const row = matrix[r] ?? [];
    let eIdx = -1;
    let nIdx = -1;
    let mIdx = -1;
    let cIdx = -1;
    let roIdx = -1;
    let tIdx = -1;
    let sIdx = -1;
    let pIdx = -1;

    for (let c = 0; c < row.length; c += 1) {
      const h = normalizeVietnamese(String(row[c] ?? "").replace(/[*()_]/g, " "));
      if (eIdx === -1 && (h === "email" || h.includes("email dang nhap"))) eIdx = c;
      else if (nIdx === -1 && (h.includes("ho va ten") || h === "ho ten" || h === "full name")) nIdx = c;
      else if (mIdx === -1 && (h.includes("msnv") || h.includes("ma nv") || h.includes("ma nhan vien"))) mIdx = c;
      else if (cIdx === -1 && (h.includes("so cd") || h === "cd" || h.includes("ma cd"))) cIdx = c;
      else if (roIdx === -1 && (h.includes("vai tro") || h === "role" || h === "roles")) roIdx = c;
      else if (tIdx === -1 && (h.includes("to phu trach") || h.includes("pham vi to") || h === "to" || h === "team")) tIdx = c;
      else if (sIdx === -1 && (h.includes("trang thai") || h === "status")) sIdx = c;
      else if (pIdx === -1 && (h.includes("mat khau") || h.includes("password"))) pIdx = c;
    }

    if (eIdx !== -1 && roIdx !== -1) {
      headerIdx = r;
      emailCol = eIdx;
      nameCol = nIdx;
      msnvCol = mIdx;
      cdCol = cIdx;
      roleCol = roIdx;
      teamCol = tIdx;
      statusCol = sIdx;
      passwordCol = pIdx;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      "Không tìm thấy cột bắt buộc 'Email' và 'Vai trò'. Vui lòng sử dụng file mẫu chuẩn."
    );
  }

  const dataSlice = matrix.slice(headerIdx + 1);
  const nonEmptyCount = dataSlice.filter((r) =>
    r.some((cell) => String(cell ?? "").trim() !== "")
  ).length;
  if (nonEmptyCount > USERS_IMPORT_MAX_ROWS) {
    throw new Error(
      `File vượt quá giới hạn tối đa ${USERS_IMPORT_MAX_ROWS} dòng dữ liệu.`
    );
  }

  const existingByEmail = new Map(
    params.existingUsers.map((u) => [u.email.trim().toLowerCase(), u])
  );
  const empByCode = new Map(
    params.employees.map((e) => [e.employeeCode.trim().toUpperCase(), e])
  );
  const empByCd = new Map(
    params.employees
      .filter((e) => e.cdCode && e.employmentStatus !== "resigned")
      .map((e) => [e.cdCode as string, e])
  );
  const teamByCode = new Map(
    params.teams.map((t) => [t.code.trim().toUpperCase(), t])
  );

  const seenEmails = new Set<string>();
  const seenEmployeeIds = new Set<string>();
  const rows: UsersExcelRowResult[] = [];
  let validInsertCount = 0;
  let validUpdateCount = 0;
  let errorCount = 0;

  for (let i = 0; i < dataSlice.length; i += 1) {
    const rawRow = dataSlice[i] ?? [];
    if (!rawRow.some((cell) => String(cell ?? "").trim() !== "")) continue;

    const rowNumber = headerIdx + i + 2;
    const rawEmail = String(rawRow[emailCol] ?? "").trim().toLowerCase();
    const rawName = nameCol >= 0 ? String(rawRow[nameCol] ?? "").trim() : "";
    const rawMsnv =
      msnvCol >= 0 ? String(rawRow[msnvCol] ?? "").trim().toUpperCase() : "";
    const rawCd = cdCol >= 0 ? String(rawRow[cdCol] ?? "").trim() : "";
    const rawRole = String(rawRow[roleCol] ?? "").trim();
    const rawTeam = teamCol >= 0 ? String(rawRow[teamCol] ?? "").trim() : "";
    const rawStatus = statusCol >= 0 ? String(rawRow[statusCol] ?? "").trim() : "";
    const rawPassword =
      passwordCol >= 0 ? String(rawRow[passwordCol] ?? "") : "";

    const errors: string[] = [];

    if (!rawEmail || rawEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      errors.push("Email không hợp lệ.");
    } else if (seenEmails.has(rawEmail)) {
      errors.push(`Trùng email "${rawEmail}" trong file Excel.`);
    } else {
      seenEmails.add(rawEmail);
    }

    if (!rawName || rawName.length < 2 || rawName.length > 150) {
      errors.push("Họ và tên phải từ 2 đến 150 ký tự.");
    }

    const { roles, invalid: invalidRoles } = parseRoleCell(rawRole);
    if (invalidRoles.length > 0) {
      errors.push(`Mã vai trò không hợp lệ: ${invalidRoles.join(", ")}.`);
    }
    if (roles.length === 0) {
      errors.push("Phải có ít nhất 1 vai trò hợp lệ.");
    }

    const existingUser = rawEmail ? existingByEmail.get(rawEmail) ?? null : null;

    if (existingUser) {
      if (
        existingUser.roles.includes("system_admin") &&
        !params.actor.roles.includes("system_admin")
      ) {
        errors.push("Chỉ System Admin mới được cập nhật tài khoản System Admin.");
      }
      if (existingUser.id === params.actor.id) {
        const activeCheck = parseActiveCell(rawStatus);
        if (activeCheck.valid && !activeCheck.isActive) {
          errors.push("Không thể tự khóa tài khoản đang đăng nhập của chính mình.");
        }
      }
      const oldSet = new Set(existingUser.roles);
      const nextSet = new Set(roles);
      for (const r of oldSet) {
        if (!nextSet.has(r) && !canAssignRole(params.actor, r)) {
          errors.push(`Bạn không có quyền gỡ vai trò "${r}".`);
        }
      }
      for (const r of nextSet) {
        if (!oldSet.has(r) && !canAssignRole(params.actor, r)) {
          errors.push(`Bạn không có quyền gán vai trò "${r}".`);
        }
      }
    } else {
      for (const r of roles) {
        if (!canAssignRole(params.actor, r)) {
          errors.push(`Bạn không có quyền tạo tài khoản có vai trò "${r}".`);
        }
      }
    }

    // Team codes
    const teamCodes: string[] = [];
    const scopedTeamIds: string[] = [];
    if (rawTeam) {
      const parts = rawTeam
        .split(/[,;|]/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      for (const code of parts) {
        const team = teamByCode.get(code);
        if (!team) {
          errors.push(`Mã tổ không hợp lệ: "${code}".`);
        } else if (!scopedTeamIds.includes(team.id)) {
          scopedTeamIds.push(team.id);
          teamCodes.push(team.code);
        }
      }
    }

    // Status
    const statusParsed = parseActiveCell(rawStatus);
    if (!statusParsed.valid) {
      errors.push(`Trạng thái không hợp lệ: "${rawStatus}" (chỉ nhận active/locked).`);
    }

    // Match employee by MSNV or CD code
    const normCd = rawCd ? normalizeCdCode(rawCd) : null;
    if (rawCd && !normCd) {
      errors.push(`Mã số CD không hợp lệ: "${rawCd}".`);
    }

    let matchedEmp:
      | Pick<Employee, "id" | "employeeCode" | "cdCode" | "employmentStatus" | "userId">
      | null = null;
    if (rawMsnv || normCd) {
      const matchByMsnv = rawMsnv ? empByCode.get(rawMsnv) ?? null : null;
      const matchByCd = normCd ? empByCd.get(normCd) ?? null : null;
      if (matchByMsnv && matchByCd && matchByMsnv.id !== matchByCd.id) {
        errors.push(
          `MSNV "${rawMsnv}" và Số CD "${normCd}" trỏ tới 2 nhân sự khác nhau.`
        );
      } else {
        matchedEmp = matchByMsnv || matchByCd || null;
      }
      if (!matchedEmp && !(matchByMsnv && matchByCd)) {
        errors.push(
          `Không tìm thấy nhân sự khớp với ${rawMsnv ? `MSNV "${rawMsnv}"` : ""}${rawMsnv && normCd ? " / " : ""}${normCd ? `CD "${normCd}"` : ""}.`
        );
      } else if (matchedEmp) {
        if (seenEmployeeIds.has(matchedEmp.id)) {
          errors.push(
            `Nhân sự ${matchedEmp.employeeCode} bị trùng liên kết trên nhiều dòng trong file.`
          );
        } else {
          seenEmployeeIds.add(matchedEmp.id);
        }
        if (
          matchedEmp.userId &&
          (!existingUser || matchedEmp.userId !== existingUser.id)
        ) {
          errors.push(
            `Nhân sự ${matchedEmp.employeeCode} đã liên kết với một tài khoản khác.`
          );
        }
      }
    }

    // Optional initial password (only validated & used when creating new account)
    const hasCustomPassword = rawPassword.length > 0;
    if (!existingUser && hasCustomPassword) {
      const strength = validatePasswordStrength(rawPassword);
      if (!strength.ok) {
        errors.push(`Mật khẩu khởi tạo yếu: ${strength.errors[0]}`);
      }
    }

    if (errors.length > 0) {
      errorCount += 1;
      rows.push({
        rowNumber,
        email: rawEmail,
        fullName: rawName,
        employeeCode: rawMsnv || null,
        cdCode: normCd,
        roles,
        teamCodes,
        isActive: statusParsed.isActive,
        hasCustomPassword,
        status: "error",
        errors,
      });
    } else if (existingUser) {
      validUpdateCount += 1;
      rows.push({
        rowNumber,
        email: rawEmail,
        fullName: rawName,
        employeeCode: matchedEmp?.employeeCode ?? (rawMsnv || null),
        cdCode: matchedEmp?.cdCode ?? normCd,
        roles,
        teamCodes,
        isActive: statusParsed.isActive,
        hasCustomPassword,
        status: "valid_update",
        errors: [],
        parsed: {
          email: rawEmail,
          fullName: rawName,
          employeeCode: matchedEmp?.employeeCode ?? (rawMsnv || null),
          cdCode: matchedEmp?.cdCode ?? normCd,
          matchedEmployeeId: matchedEmp?.id ?? null,
          roles,
          scopedTeamIds: roles.includes("caddy_supervisor") ? scopedTeamIds : [],
          isActive: statusParsed.isActive,
          hasCustomPassword,
          existingUserId: existingUser.id,
        },
      });
    } else {
      validInsertCount += 1;
      rows.push({
        rowNumber,
        email: rawEmail,
        fullName: rawName,
        employeeCode: matchedEmp?.employeeCode ?? (rawMsnv || null),
        cdCode: matchedEmp?.cdCode ?? normCd,
        roles,
        teamCodes,
        isActive: statusParsed.isActive,
        hasCustomPassword,
        status: "valid_insert",
        errors: [],
        parsed: {
          email: rawEmail,
          fullName: rawName,
          employeeCode: matchedEmp?.employeeCode ?? (rawMsnv || null),
          cdCode: matchedEmp?.cdCode ?? normCd,
          matchedEmployeeId: matchedEmp?.id ?? null,
          roles,
          scopedTeamIds: roles.includes("caddy_supervisor") ? scopedTeamIds : [],
          isActive: statusParsed.isActive,
          ...(hasCustomPassword ? { initialPassword: rawPassword } : {}),
          hasCustomPassword,
          existingUserId: null,
        },
      });
    }
  }

  return {
    totalRows: rows.length,
    validInsertCount,
    validUpdateCount,
    errorCount,
    rows,
  };
}
