import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
import { sanitizeSpreadsheetCell } from "@/lib/excel/credentials-handover-excel";
import {
  formatDateVi,
  normalizeCdCode,
  normalizeVietnamese,
} from "@/lib/utils";
import type {
  AssessmentAssignmentListItem,
  AssessmentCycleView,
} from "@/types/domain";
import type { MonthlyBatchEvaluationItem } from "@/lib/assessments/interface";

export interface MonthlyExcelParsedRow {
  rowNumber: number;
  cdCode: string | null;
  employeeCode: string;
  employeeName: string;
  teamName: string | null;
  contractLabel: string;
  assignmentId: string | null;
  status: "valid" | "skipped_empty" | "error";
  errors: string[];
  scores: {
    M1: 1 | 2 | 3 | 4 | 5 | null;
    M2: 1 | 2 | 3 | 4 | 5 | null;
    M3: 1 | 2 | 3 | 4 | 5 | null;
    M4: 1 | 2 | 3 | 4 | 5 | null;
    M5: 1 | 2 | 3 | 4 | 5 | null;
  };
  bonusAwarded: boolean;
  bonusNote: string | null;
  generalComment: string | null;
  previewScore: number | null;
  payloadItem?: MonthlyBatchEvaluationItem;
}

export interface MonthlyExcelImportPreview {
  totalDataRows: number;
  validCount: number;
  skippedEmptyCount: number;
  errorCount: number;
  rows: MonthlyExcelParsedRow[];
  validItems: MonthlyBatchEvaluationItem[];
}

const EXCEL_MAX_SCAN_ROWS = 1500;

export function getMonthlyExcelFileName(
  cycle: Pick<AssessmentCycleView, "code" | "periodKey">,
  teamCode?: string | null
): string {
  const periodPart = (cycle.periodKey || cycle.code || "thang").replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  );
  const teamPart = teamCode
    ? `_${teamCode.replace(/[^a-zA-Z0-9_-]/g, "")}`
    : "";
  return `Mau_DanhGia_Thang_${periodPart}${teamPart}.xlsx`;
}

function formatContractLabel(contractType: string | null | undefined): string {
  return contractType === "part_time" ? "Part-time" : "Full-time";
}

function getGroupScore(
  item: AssessmentAssignmentListItem,
  groupCode: string
): number | "" {
  const found = item.groupScores?.find((g) => g.groupCode === groupCode);
  if (
    found?.managerScore !== null &&
    found?.managerScore !== undefined &&
    found.managerScore >= 1 &&
    found.managerScore <= 5
  ) {
    return Math.round(found.managerScore);
  }
  return "";
}

/**
 * Tạo file Excel mẫu Đánh giá Năng lực Hàng tháng điền sẵn danh sách Caddie
 * (số CD, mã NV, họ tên, tổ, Full-time/Part-time, tóm tắt Ops, 6 nhóm + ghi chú + công thức điểm dự kiến).
 */
export async function buildMonthlyAssessmentTemplateWorkbook(params: {
  cycle: AssessmentCycleView;
  assignments: AssessmentAssignmentListItem[];
}): Promise<Buffer> {
  const { cycle, assignments } = params;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "EDP Caddie — Dragon Golf Links";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Đánh giá tháng", {
    views: [{ state: "frozen", xSplit: 4, ySplit: 3 }],
  });

  // Row 1: Title banner
  sheet.mergeCells("A1:P1");
  const titleCell = sheet.getCell("A1");
  titleCell.value = `BẢNG ĐÁNH GIÁ NĂNG LỰC HÀNG THÁNG — ${cycle.name.toUpperCase()} (${formatDateVi(cycle.startDate)} – ${formatDateVi(cycle.endDate)})`;
  titleCell.font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFF6E2B3" } };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F4C3A" },
  };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  sheet.getRow(1).height = 28;

  // Row 2: Compact instructions
  sheet.mergeCells("A2:P2");
  const noteCell = sheet.getCell("A2");
  noteCell.value =
    'Hướng dẫn: Nhập điểm số nguyên 1–5 vào 5 cột nhóm (H–L, tổng 100%). Cột Khen thưởng (+5%) chọn "Có" sẽ cộng thẳng +0.25 sao (trần 5.00) và BẮT BUỘC ghi Lý do khen thưởng. Không sửa cột Số CD / Mã NV. Dòng để trống 5 điểm sẽ được bỏ qua khi tải lên.';
  noteCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF13221D" } };
  noteCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFFBF4E4" },
  };
  noteCell.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 1 };
  sheet.getRow(2).height = 28;

  // Row 3: Column headers
  const headers = [
    "STT",
    "Số CD",
    "Mã NV",
    "Họ và tên",
    "Tổ",
    "Hình thức (FT/PT)",
    "Ops tháng (Phạt/Nghỉ/Đổi ca/Đổi CD)",
    "Ý thức, thái độ (30%)",
    "Nghiệp vụ chuyên môn (30%)",
    "Kỹ năng giao tiếp (10%)",
    "Ngoại ngữ (10%)",
    "Kỷ luật (20%)",
    "Khen thưởng (+5%)",
    "Lý do khen thưởng (Bắt buộc nếu Có)",
    "Ghi chú",
    "Điểm dự kiến (5★)",
  ];

  const headerRow = sheet.getRow(3);
  headerRow.height = 30;
  headers.forEach((text, i) => {
    const colIdx = i + 1;
    const cell = headerRow.getCell(colIdx);
    cell.value = text;
    const isReadonlyMeta = colIdx <= 7 || colIdx === 16;
    const isBonusCol = colIdx === 13 || colIdx === 14;
    cell.font = {
      name: "Calibri",
      size: 10,
      bold: true,
      color: { argb: isReadonlyMeta ? "FF13221D" : isBonusCol ? "FF7C2D12" : "FFFFFFFF" },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: isReadonlyMeta
          ? "FFE7ECE8"
          : isBonusCol
            ? "FFFDE68A"
            : "FF145A44",
      },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
    cell.border = {
      top: { style: "thin", color: { argb: "FFD0D7D2" } },
      bottom: { style: "medium", color: { argb: "FF0F4C3A" } },
      left: { style: "thin", color: { argb: "FFD0D7D2" } },
      right: { style: "thin", color: { argb: "FFD0D7D2" } },
    };
  });

  // Column widths
  const widths = [6, 10, 14, 24, 15, 13, 25, 14, 15, 14, 13, 13, 15, 28, 26, 14];
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  // Data rows
  assignments.forEach((item, idx) => {
    const rowNum = 4 + idx;
    const row = sheet.getRow(rowNum);
    row.height = 22;

    const caddieChangeTotal =
      item.opsQuick.caddieChangeCount ??
      (item.opsQuick.guestRequestedChangeCount ?? 0) +
        (item.opsQuick.selfRequestedChangeCount ?? 0);
    const opsSummary = `P:${item.opsQuick.penaltyCount}${item.opsQuick.totalPenaltyDays > 0 ? `(${item.opsQuick.totalPenaltyDays}n)` : ""} · N:${item.opsQuick.leaveCount} · Ca:${item.opsQuick.shiftSwapCount} · ĐCD:${caddieChangeTotal}`;

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = sanitizeSpreadsheetCell(item.cdCode ?? "");
    row.getCell(2).numFmt = "@";
    row.getCell(3).value = sanitizeSpreadsheetCell(item.employeeCode);
    row.getCell(4).value = sanitizeSpreadsheetCell(item.employeeName);
    row.getCell(5).value = sanitizeSpreadsheetCell(item.teamName ?? "Ban Quản lý");
    row.getCell(6).value = formatContractLabel(item.contractType);
    row.getCell(7).value = opsSummary;

    row.getCell(8).value = getGroupScore(item, "M1");
    row.getCell(9).value = getGroupScore(item, "M2");
    row.getCell(10).value = getGroupScore(item, "M3");
    row.getCell(11).value = getGroupScore(item, "M4");
    row.getCell(12).value = getGroupScore(item, "M5");
    row.getCell(13).value = item.bonusAwarded ? "Có" : "Không";
    row.getCell(14).value = sanitizeSpreadsheetCell(item.bonusNote ?? "");
    row.getCell(15).value = sanitizeSpreadsheetCell(item.generalComment ?? "");

    // Live Excel formula computing expected score (5 groups = 100% + flat +0.25 if Có, capped at 5)
    row.getCell(16).value = {
      formula: `IF(COUNT(H${rowNum}:L${rowNum})<5,"",MIN(5,ROUND(H${rowNum}*0.3+I${rowNum}*0.3+J${rowNum}*0.1+K${rowNum}*0.1+L${rowNum}*0.2+IF(M${rowNum}="Có",0.25,0),2)))`,
    };
    row.getCell(16).numFmt = "0.00";

    // Styling & data validation
    for (let c = 1; c <= 16; c += 1) {
      const cell = row.getCell(c);
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: c === 2 || c === 16,
        color: { argb: c === 16 ? "FF0F4C3A" : "FF13221D" },
      };
      if (c <= 7 || c === 16) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: idx % 2 === 0 ? "FFF7F8F5" : "FFF1F4F1" },
        };
      } else if (c === 13 || c === 14) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFFFFBEB" },
        };
      }
      cell.alignment = {
        vertical: "middle",
        horizontal:
          c === 1 || c === 2 || c === 6 || (c >= 8 && c <= 13) || c === 16
            ? "center"
            : "left",
      };
      cell.border = {
        top: { style: "hair", color: { argb: "FFE2E7E3" } },
        bottom: { style: "hair", color: { argb: "FFE2E7E3" } },
        left: { style: "hair", color: { argb: "FFE2E7E3" } },
        right: { style: "hair", color: { argb: "FFE2E7E3" } },
      };
    }

    // Data validation for 5 score columns (integer 1..5)
    for (let c = 8; c <= 12; c += 1) {
      row.getCell(c).dataValidation = {
        type: "whole",
        operator: "between",
        allowBlank: true,
        formulae: [1, 5],
        showErrorMessage: true,
        errorTitle: "Điểm không hợp lệ",
        error: "Vui lòng nhập số nguyên từ 1 đến 5.",
      };
    }

    // Data validation for Bonus column ("Không,Có")
    row.getCell(13).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"Không,Có"'],
      showErrorMessage: true,
      errorTitle: "Giá trị không hợp lệ",
      error: 'Vui lòng chọn "Không" hoặc "Có".',
    };
  });

  // Sheet 2: Scoring guide
  const guideSheet = workbook.addWorksheet("Hướng dẫn chấm điểm");
  guideSheet.getColumn(1).width = 24;
  guideSheet.getColumn(2).width = 14;
  guideSheet.getColumn(3).width = 72;

  guideSheet.addRow(["KHUNG 5 BẬC ĐÁNH GIÁ HÀNG THÁNG (6 NHÓM)", "", ""]);
  guideSheet.mergeCells("A1:C1");
  guideSheet.getCell("A1").font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFF6E2B3" } };
  guideSheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F4C3A" } };
  guideSheet.getRow(1).height = 24;

  guideSheet.addRow(["Bậc điểm", "Mức đánh giá", "Ý nghĩa áp dụng chung"]);
  guideSheet.getRow(2).font = { bold: true };
  guideSheet.addRow([1, "Chưa đạt", "Thường xuyên sai sót/vi phạm, chưa đáp ứng yêu cầu cơ bản trong tháng."]);
  guideSheet.addRow([2, "Cần cải thiện", "Đáp ứng mức tối thiểu nhưng còn điểm yếu hoặc bị nhắc nhở cần khắc phục."]);
  guideSheet.addRow([3, "Đạt yêu cầu", "Hoàn thành tốt công việc chuẩn mực hàng ngày của sân Dragon Golf Links."]);
  guideSheet.addRow([4, "Tốt", "Chủ động, ổn định cao, tạo trải nghiệm tốt cho khách và phối hợp đồng đội tốt."]);
  guideSheet.addRow([5, "Xuất sắc", "Gương mẫu vượt trội trong Tổ, không sai sót, đạt chuẩn phục vụ 5 sao."]);
  guideSheet.addRow([]);
  guideSheet.addRow(["Nhóm năng lực", "Tỷ trọng", "Quy tắc tính điểm"]);
  guideSheet.getRow(9).font = { bold: true };
  guideSheet.addRow(["1. Ý thức, thái độ làm việc", "30%", "Chấm trực tiếp thang 1–5."]);
  guideSheet.addRow(["2. Nghiệp vụ chuyên môn", "30%", "Chấm trực tiếp thang 1–5."]);
  guideSheet.addRow(["3. Kỹ năng giao tiếp", "10%", "Chấm trực tiếp thang 1–5."]);
  guideSheet.addRow(["4. Ngoại ngữ", "10%", "Chấm trực tiếp thang 1–5."]);
  guideSheet.addRow(["5. Kỷ luật", "20%", "Chấm trực tiếp thang 1–5 (đối chiếu cột Ops tháng: Phạt, Nghỉ, Đổi ca, Đổi CD)."]);
  guideSheet.addRow([
    "6. Khen thưởng",
    "+5% (ốp thẳng)",
    'Chọn "Không" = không tính. Chọn "Có" = cộng thẳng +0.25 sao vào tổng điểm (chặn trần tối đa 5.00 sao), BẮT BUỘC ghi Lý do khen thưởng.',
  ]);

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function parseScore1To5(raw: unknown): {
  empty: boolean;
  value: 1 | 2 | 3 | 4 | 5 | null;
  invalid: boolean;
} {
  if (raw === null || raw === undefined) {
    return { empty: true, value: null, invalid: false };
  }
  const str = String(raw).trim();
  if (!str) {
    return { empty: true, value: null, invalid: false };
  }
  const num = Number(str.replace(",", "."));
  if (!Number.isInteger(num) || num < 1 || num > 5) {
    return { empty: false, value: null, invalid: true };
  }
  return { empty: false, value: num as 1 | 2 | 3 | 4 | 5, invalid: false };
}

function parseBonusToggle(raw: unknown): {
  empty: boolean;
  value: boolean;
  invalid: boolean;
} {
  if (raw === null || raw === undefined) {
    return { empty: true, value: false, invalid: false };
  }
  const str = String(raw).trim();
  if (!str) {
    return { empty: true, value: false, invalid: false };
  }
  const norm = normalizeVietnamese(str).replace(/[\s_-]+/g, "");
  if (
    [
      "co",
      "co(+5%)",
      "co+5%",
      "5%",
      "+5%",
      "yes",
      "true",
      "1",
      "x",
      "khenthuong",
    ].includes(norm)
  ) {
    return { empty: false, value: true, invalid: false };
  }
  if (["khong", "khong(+0%)", "khong+0%", "no", "false", "0", "-"].includes(norm)) {
    return { empty: false, value: false, invalid: false };
  }
  return { empty: false, value: false, invalid: true };
}

function cellText(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  return String(raw).trim();
}

interface DetectedColumns {
  headerRowIdx: number;
  cdCodeCol: number;
  empCodeCol: number;
  nameCol: number;
  teamCol: number;
  contractCol: number;
  m1Col: number;
  m2Col: number;
  m3Col: number;
  m4Col: number;
  m5Col: number;
  bonusCol: number;
  bonusNoteCol: number;
  commentCol: number;
}

function detectMonthlyExcelColumns(rows: unknown[][]): DetectedColumns | null {
  const maxScan = Math.min(rows.length, 12);
  for (let r = 0; r < maxScan; r += 1) {
    const row = rows[r] ?? [];
    const normalized = row.map((cell) => normalizeVietnamese(cellText(cell)));

    // Ưu tiên thứ tự matcher cụ thể trước và hỗ trợ loại trừ cột đã khớp / từ khóa gây nhầm
    const findCol = (
      matchers: string[],
      opts?: { excludeCols?: Set<number>; excludeTerms?: string[] }
    ): number => {
      for (const m of matchers) {
        const idx = normalized.findIndex((h, i) => {
          if (opts?.excludeCols?.has(i)) return false;
          if (opts?.excludeTerms?.some((t) => h.includes(t))) return false;
          return h.includes(m);
        });
        if (idx >= 0) return idx;
      }
      return -1;
    };

    const m1Col = findCol(["y thuc, thai do", "y thuc", "thai do"]);
    const m2Col = findCol(["nghiep vu chuyen mon", "nghiep vu", "chuyen mon"]);
    const m3Col = findCol(["ky nang giao tiep", "giao tiep"]);
    const m4Col = findCol(["ngoai ngu"]);
    const m5Col = findCol(["ky luat"]);

    if (m1Col >= 0 && m2Col >= 0 && m3Col >= 0 && m4Col >= 0 && m5Col >= 0) {
      const usedCols = new Set<number>([m1Col, m2Col, m3Col, m4Col, m5Col]);

      // Tìm Lý do khen thưởng TRƯỚC rồi mới tìm Khen thưởng (+5%) để không bao giờ trỏ trùng 1 cột
      const bonusNoteCol = findCol(["ly do khen thuong"], {
        excludeCols: usedCols,
      });
      if (bonusNoteCol >= 0) usedCols.add(bonusNoteCol);

      const bonusCol = findCol(["khen thuong (+5", "khen thuong"], {
        excludeCols: usedCols,
        excludeTerms: ["ly do"],
      });
      if (bonusCol >= 0) usedCols.add(bonusCol);

      // Tìm cột Tổ theo nguyên từ (tránh khớp nhầm "Tổng điểm", "Tổ trưởng", "Tốt nghiệp")
      const teamCol = normalized.findIndex((h, i) => {
        if (usedCols.has(i)) return false;
        if (h.includes("tong") || h.includes("truong") || h.includes("tot")) {
          return false;
        }
        return (
          h === "to" ||
          h === "ten to" ||
          h.startsWith("to /") ||
          h.startsWith("to/") ||
          h.startsWith("to doi") ||
          h.startsWith("to (")
        );
      });

      return {
        headerRowIdx: r,
        cdCodeCol: findCol(["so cd", "ma so cd", "ma cd"], { excludeCols: usedCols }),
        empCodeCol: findCol(["ma nv", "msnv"], { excludeCols: usedCols }),
        nameCol: findCol(["ho va ten", "ho ten", "ten caddie"], { excludeCols: usedCols }),
        teamCol,
        contractCol: findCol(["hinh thuc", "loai hop dong", "hop dong", "ft/pt", "part-time"], {
          excludeCols: usedCols,
        }),
        m1Col,
        m2Col,
        m3Col,
        m4Col,
        m5Col,
        bonusCol,
        bonusNoteCol,
        commentCol: findCol(["ghi chu"], { excludeCols: usedCols }),
      };
    }
  }
  return null;
}

/**
 * Đọc và kiểm tra file Excel đánh giá hàng loạt theo kỳ tháng hiện hành.
 */
export function parseMonthlyAssessmentExcel(
  buffer: Buffer | Uint8Array,
  assignments: AssessmentAssignmentListItem[]
): MonthlyExcelImportPreview {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheetName =
    workbook.SheetNames.find((n) =>
      normalizeVietnamese(n).includes("danh gia")
    ) ?? workbook.SheetNames[0];

  if (!sheetName) {
    throw new Error("File Excel không có trang tính (sheet) nào.");
  }

  const sheet = workbook.Sheets[sheetName];
  const sheetRef = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]) : null;
  const startRowOffset = sheetRef ? sheetRef.s.r : 0;
  // Giữ blankrows: true để rowNumber khớp chính xác 100% số dòng hiển thị trên Excel
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    blankrows: true,
  });

  const cols = detectMonthlyExcelColumns(rawRows);
  if (!cols) {
    throw new Error(
      'Không tìm thấy đúng tiêu đề 5 cột đánh giá ("Ý thức, thái độ", "Nghiệp vụ chuyên môn", "Kỹ năng giao tiếp", "Ngoại ngữ", "Kỷ luật"). Vui lòng tải và sử dụng đúng file Excel mẫu.'
    );
  }

  // Index assignments by normalized CD code and employee code
  const byCdCode = new Map<string, AssessmentAssignmentListItem>();
  const byEmpCode = new Map<string, AssessmentAssignmentListItem>();
  for (const a of assignments) {
    const normCd = normalizeCdCode(a.cdCode);
    if (normCd) byCdCode.set(normCd, a);
    if (a.employeeCode) byEmpCode.set(a.employeeCode.trim().toUpperCase(), a);
  }

  const seenAssignmentIds = new Set<string>();
  const parsedRows: MonthlyExcelParsedRow[] = [];
  const validItems: MonthlyBatchEvaluationItem[] = [];

  const scanLimit = Math.min(
    rawRows.length,
    cols.headerRowIdx + 1 + EXCEL_MAX_SCAN_ROWS
  );

  for (let r = cols.headerRowIdx + 1; r < scanLimit; r += 1) {
    const row = rawRows[r] ?? [];
    const excelRowNum = startRowOffset + r + 1;

    const rawCd = cols.cdCodeCol >= 0 ? cellText(row[cols.cdCodeCol]) : "";
    const rawEmpCode = cols.empCodeCol >= 0 ? cellText(row[cols.empCodeCol]) : "";
    const rawName = cols.nameCol >= 0 ? cellText(row[cols.nameCol]) : "";
    const rawTeam = cols.teamCol >= 0 ? cellText(row[cols.teamCol]) : "";
    const rawContract = cols.contractCol >= 0 ? cellText(row[cols.contractCol]) : "";

    const m1 = parseScore1To5(row[cols.m1Col]);
    const m2 = parseScore1To5(row[cols.m2Col]);
    const m3 = parseScore1To5(row[cols.m3Col]);
    const m4 = parseScore1To5(row[cols.m4Col]);
    const m5 = parseScore1To5(row[cols.m5Col]);
    const bonusParsed =
      cols.bonusCol >= 0
        ? parseBonusToggle(row[cols.bonusCol])
        : { empty: true, value: false, invalid: false };
    const bonusNoteRaw =
      cols.bonusNoteCol >= 0 ? cellText(row[cols.bonusNoteCol]) : "";
    const commentRaw =
      cols.commentCol >= 0 ? cellText(row[cols.commentCol]) : "";

    const allIdentityEmpty = !rawCd && !rawEmpCode && !rawName;
    const allScoresEmpty =
      m1.empty && m2.empty && m3.empty && m4.empty && m5.empty;

    if (allIdentityEmpty && allScoresEmpty && !bonusParsed.value && !bonusNoteRaw) {
      continue;
    }

    const normCd = normalizeCdCode(rawCd);
    const matchedByCd = normCd ? byCdCode.get(normCd) ?? null : null;
    const matchedByEmp = rawEmpCode
      ? byEmpCode.get(rawEmpCode.toUpperCase()) ?? null
      : null;

    const errors: string[] = [];
    let matched: AssessmentAssignmentListItem | null = null;

    // Kiểm tra lệch cặp Số CD / Mã NV để tránh ghi nhầm sang người khác
    if (rawCd && !matchedByCd) {
      errors.push(
        `Không tìm thấy Số CD "${rawCd}" trong phạm vi kỳ đánh giá tháng này.`
      );
    } else if (matchedByCd && matchedByEmp && matchedByCd.id !== matchedByEmp.id) {
      errors.push(
        `Lệch thông tin: Số CD "${rawCd}" (${matchedByCd.employeeName}) không khớp với Mã NV "${rawEmpCode}" (${matchedByEmp.employeeName}).`
      );
    } else {
      matched = matchedByCd ?? matchedByEmp;
      if (!matched) {
        errors.push(
          `Không tìm thấy nhân sự (${rawEmpCode || rawName || "trống"}) trong phạm vi kỳ tháng này.`
        );
      }
    }

    if (matched) {
      if (seenAssignmentIds.has(matched.id)) {
        errors.push(
          `Trùng lặp nhân sự ${matched.cdCode ? `CD ${matched.cdCode}` : matched.employeeCode} trong file Excel.`
        );
      } else {
        seenAssignmentIds.add(matched.id);
      }
    }

    // Dòng có nhân sự hợp lệ nhưng bỏ trống cả 5 cột điểm & không bật khen thưởng -> bỏ qua nhẹ nhàng (kể cả dòng ngoài quyền chấm như tổ trực hộ nếu để trống)
    if (
      errors.length === 0 &&
      matched &&
      allScoresEmpty &&
      !bonusParsed.invalid &&
      !bonusParsed.value
    ) {
      parsedRows.push({
        rowNumber: excelRowNum,
        cdCode: matched.cdCode,
        employeeCode: matched.employeeCode,
        employeeName: matched.employeeName,
        teamName: matched.teamName,
        contractLabel: formatContractLabel(matched.contractType),
        assignmentId: matched.id,
        status: "skipped_empty",
        errors: [],
        scores: { M1: null, M2: null, M3: null, M4: null, M5: null },
        bonusAwarded: false,
        bonusNote: null,
        generalComment: commentRaw || null,
        previewScore: null,
      });
      continue;
    }

    if (matched && !matched.canEditManager) {
      errors.push(
        "Bạn không có quyền chấm điểm cho nhân sự này (ngoài tổ chính hoặc là phiếu của chính bạn)."
      );
    }

    const scoreEntries: Array<[string, ReturnType<typeof parseScore1To5>]> = [
      ["Ý thức, thái độ", m1],
      ["Nghiệp vụ chuyên môn", m2],
      ["Kỹ năng giao tiếp", m3],
      ["Ngoại ngữ", m4],
      ["Kỷ luật", m5],
    ];
    for (const [label, parsed] of scoreEntries) {
      if (parsed.empty) {
        errors.push(`Thiếu điểm cột "${label}" (1–5).`);
      } else if (parsed.invalid) {
        errors.push(`Cột "${label}" phải là số nguyên từ 1 đến 5.`);
      }
    }

    if (bonusParsed.invalid) {
      errors.push('Cột "Khen thưởng (+5%)" chỉ nhận giá trị "Có" hoặc "Không".');
    }
    if (bonusParsed.value && bonusNoteRaw.length < 3) {
      errors.push(
        'Khi chọn Khen thưởng = "Có", bắt buộc nhập Lý do khen thưởng (tối thiểu 3 ký tự).'
      );
    }
    if (bonusNoteRaw.length > 500) {
      errors.push("Lý do khen thưởng tối đa 500 ký tự.");
    }
    if (commentRaw.length > 1500) {
      errors.push("Ghi chú tối đa 1500 ký tự.");
    }

    const previewScore =
      m1.value && m2.value && m3.value && m4.value && m5.value
        ? Math.round(
            Math.min(
              5,
              m1.value * 0.3 +
                m2.value * 0.3 +
                m3.value * 0.1 +
                m4.value * 0.1 +
                m5.value * 0.2 +
                (bonusParsed.value ? 0.25 : 0)
            ) * 100
          ) / 100
        : null;

    if (errors.length === 0 && matched) {
      const payloadItem: MonthlyBatchEvaluationItem = {
        assignmentId: matched.id,
        groupScores: {
          M1: m1.value,
          M2: m2.value,
          M3: m3.value,
          M4: m4.value,
          M5: m5.value,
        },
        bonusAwarded: bonusParsed.value,
        bonusNote: bonusParsed.value ? bonusNoteRaw : null,
        generalComment: commentRaw || null,
      };
      validItems.push(payloadItem);
      parsedRows.push({
        rowNumber: excelRowNum,
        cdCode: matched.cdCode,
        employeeCode: matched.employeeCode,
        employeeName: matched.employeeName,
        teamName: matched.teamName,
        contractLabel: formatContractLabel(matched.contractType),
        assignmentId: matched.id,
        status: "valid",
        errors: [],
        scores: {
          M1: m1.value,
          M2: m2.value,
          M3: m3.value,
          M4: m4.value,
          M5: m5.value,
        },
        bonusAwarded: bonusParsed.value,
        bonusNote: bonusParsed.value ? bonusNoteRaw : null,
        generalComment: commentRaw || null,
        previewScore,
        payloadItem,
      });
    } else {
      parsedRows.push({
        rowNumber: excelRowNum,
        cdCode: matched?.cdCode ?? (normCd || null),
        employeeCode: matched?.employeeCode ?? rawEmpCode,
        employeeName: matched?.employeeName ?? rawName,
        teamName: matched?.teamName ?? (rawTeam || null),
        contractLabel: matched
          ? formatContractLabel(matched.contractType)
          : rawContract || "—",
        assignmentId: matched?.id ?? null,
        status: "error",
        errors,
        scores: {
          M1: m1.value,
          M2: m2.value,
          M3: m3.value,
          M4: m4.value,
          M5: m5.value,
        },
        bonusAwarded: bonusParsed.value,
        bonusNote: bonusNoteRaw || null,
        generalComment: commentRaw || null,
        previewScore,
      });
    }
  }

  return {
    totalDataRows: parsedRows.length,
    validCount: parsedRows.filter((r) => r.status === "valid").length,
    skippedEmptyCount: parsedRows.filter((r) => r.status === "skipped_empty")
      .length,
    errorCount: parsedRows.filter((r) => r.status === "error").length,
    rows: parsedRows,
    validItems,
  };
}
