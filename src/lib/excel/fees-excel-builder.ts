import type ExcelJS from "exceljs";
import { sanitizeSpreadsheetCell } from "@/lib/excel/credentials-handover-excel";
import { FEE_CATEGORY_META, FEE_CATEGORY_ORDER } from "@/lib/fees/period";
import type {
  FeeCaddiePeriodSummary,
  FeePeriodOverview,
} from "@/types/domain";

export type FeeExcelOverviewInput = Pick<
  FeePeriodOverview,
  "periodCode" | "dates" | "byCaddie"
>;

export function getFeeExportFileName(periodCode: string): string {
  const [yyyy, mm] = periodCode.split("-");
  return `FEE_THANG_${mm ?? "01"}.${yyyy ?? "2026"}.xlsx`;
}

function columnIndexToLetter(colIndex: number): string {
  let n = colIndex;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function formatPositionForFeeSheet(row: FeeCaddiePeriodSummary): string {
  if (row.positionCode === "TEAM_LEADER") return "Tổ trưởng";
  if (row.positionCode === "SECRETARY") return "Thư ký";
  if (row.positionCode === "CADDIE_ASSISTANT") return "Hỗ trợ";
  if (row.positionCode === "CADDIE_TRAINER") return "Đào tạo";
  if (row.contractType === "part_time") return "Caddy Part-time";
  return "Caddy Full-time";
}

function formatGenderForFeeSheet(gender: string | null): string {
  if (!gender) return "";
  const g = gender.trim().toLowerCase();
  if (g === "nam" || g === "male" || g === "m") return "Nam";
  if (g === "nữ" || g === "nu" || g === "female" || g === "f") return "Nữ";
  return gender.trim();
}

function formatCdCodeForExcel(cdCode: string | null): number | string {
  if (!cdCode) return "";
  const trimmed = cdCode.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

function getCategoryDayMap(
  row: FeeCaddiePeriodSummary,
  category: "daily" | "booking" | "night"
): Record<string, number> {
  if (category === "daily") return row.dailyByDate;
  if (category === "booking") return row.bookingByDate;
  return row.nightByDate;
}

function getCategoryTotal(
  row: FeeCaddiePeriodSummary,
  category: "daily" | "booking" | "night"
): number {
  if (category === "daily") return row.dailyTotal;
  if (category === "booking") return row.bookingTotal;
  return row.nightTotal;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFBFBFBF" } },
  left: { style: "thin", color: { argb: "FFBFBFBF" } },
  bottom: { style: "thin", color: { argb: "FFBFBFBF" } },
  right: { style: "thin", color: { argb: "FFBFBFBF" } },
};

const FILL_PREV_MONTH: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFD9E4F5" },
};

const FILL_CURR_MONTH: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFB4C7E7" },
};

const FILL_TOTAL_YELLOW: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFFFF00" },
};

const FILL_SUMMARY_ROW: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFEAF1FB" },
};

/**
 * Điền dữ liệu 3 bảng vào ExcelJS Workbook (dùng chung cho cả Server & Client-side):
 * - Sheet 1: FEE HÀNG NGÀY (tổng fee trong ngày, bao gồm cả Booking & Đèn đêm)
 * - Sheet 2: FEE BOOKING (sheet riêng các lượt Booking, có thêm cột off t5)
 * - Sheet 3: FEE ĐÈN ĐÊM (sheet riêng các lượt Đèn đêm)
 */
export function populateFeePeriodWorkbook(
  workbook: ExcelJS.Workbook,
  overview: FeeExcelOverviewInput
): void {
  workbook.creator = "EDP Caddie Operations";
  workbook.created = new Date();

  const [yearStr, monthStr] = overview.periodCode.split("-");
  const mmYyyy = `${monthStr ?? "01"}/${yearStr ?? "2026"}`;
  const dates = overview.dates;
  const exportRows = overview.byCaddie.filter(
    (row) => row.positionCode !== "SECRETARY"
  );
  const dateStartCol = 8; // Column H
  const dateEndCol = dateStartCol + dates.length - 1;
  const totalCol = dateEndCol + 1;
  const caLvCol = totalCol + 1;

  const firstDateLetter = columnIndexToLetter(dateStartCol);
  const lastDateLetter = columnIndexToLetter(dateEndCol);
  const totalColLetter = columnIndexToLetter(totalCol);

  for (const category of FEE_CATEGORY_ORDER) {
    const meta = FEE_CATEGORY_META[category];
    const hasOffT5 = category === "booking";
    const lastCol = hasOffT5 ? caLvCol + 1 : caLvCol;
    const sheet = workbook.addWorksheet(meta.sheetName, {
      views: [{ state: "frozen", xSplit: 7, ySplit: 2 }],
    });

    const colWidths: number[] = [
      6, // A: STT
      14, // B: Mã nhân viên
      25, // C: Họ và tên
      8, // D: Tổ
      8, // E: Số CD
      7, // F: GT
      18, // G: Chức danh
      ...dates.map(() => 5.5),
      9, // TỔNG
      8, // CA LV
      ...(hasOffT5 ? [8] : []),
    ];
    colWidths.forEach((width, idx) => {
      sheet.getColumn(idx + 1).width = width;
    });

    // Row 1: Title in A1 (KHÔNG merge cell để Excel sort/filter mọi cột mượt mà)
    const titleRow = sheet.getRow(1);
    titleRow.height = 28;
    const titleCell = sheet.getCell(1, 1);
    titleCell.value = `${meta.excelTitlePrefix} THÁNG ${mmYyyy}`;
    titleCell.font = {
      name: "Calibri",
      size: 13,
      bold: true,
      color: { argb: "FF0F172A" },
    };
    titleCell.alignment = { horizontal: "left", vertical: "middle" };

    // Row 2: Table headers
    const headerValues: Array<string | number> = [
      "STT",
      "Mã nhân viên",
      "Họ và tên",
      "Tổ",
      "Số CD",
      "GT",
      "Chức danh",
      ...dates.map((d) => d.day),
      "TỔNG",
      "CA LV",
      ...(hasOffT5 ? ["off t5"] : []),
    ];

    const headerRow = sheet.getRow(2);
    headerRow.height = 24;
    headerValues.forEach((val, idx) => {
      const col = idx + 1;
      const cell = headerRow.getCell(col);
      cell.value = val;
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: true,
        color: { argb: "FF0F172A" },
      };
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      cell.border = THIN_BORDER;

      if (col <= 7) {
        cell.fill = FILL_PREV_MONTH;
      } else if (col <= dateEndCol) {
        const d = dates[col - dateStartCol];
        cell.fill = d?.isPrevMonth ? FILL_PREV_MONTH : FILL_CURR_MONTH;
      } else {
        cell.fill = FILL_CURR_MONTH;
      }
    });

    // Data rows (Row 3+)
    let totalCaLv = 0;
    exportRows.forEach((rowData, rowIdx) => {
      const excelRowNum = rowIdx + 3;
      const row = sheet.getRow(excelRowNum);
      row.height = 20;

      const dayMap = getCategoryDayMap(rowData, category);
      const totalVal = getCategoryTotal(rowData, category);

      const cdExcelValue = formatCdCodeForExcel(rowData.cdCode);
      const safeCdValue =
        typeof cdExcelValue === "string"
          ? sanitizeSpreadsheetCell(cdExcelValue)
          : cdExcelValue;
      const baseValues: Array<string | number | null> = [
        rowIdx + 1,
        sanitizeSpreadsheetCell(rowData.employeeCode),
        sanitizeSpreadsheetCell(rowData.fullName),
        sanitizeSpreadsheetCell(rowData.teamCode ?? ""),
        safeCdValue,
        sanitizeSpreadsheetCell(formatGenderForFeeSheet(rowData.gender)),
        sanitizeSpreadsheetCell(formatPositionForFeeSheet(rowData)),
      ];

      baseValues.forEach((v, idx) => {
        const col = idx + 1;
        const cell = row.getCell(col);
        cell.value = v;
        cell.font = { name: "Calibri", size: 10 };
        cell.border = THIN_BORDER;
        cell.alignment = {
          horizontal: col === 3 || col === 7 ? "left" : "center",
          vertical: "middle",
        };
        // Cột E (Số CD): lưu dạng số kèm format "00" để Excel sort 01, 02...140 và filter chính xác
        if (col === 5 && typeof v === "number") {
          cell.numFmt = "00";
        }
      });

      let activeDaysCount = 0;
      dates.forEach((d, dIdx) => {
        const col = dateStartCol + dIdx;
        const cell = row.getCell(col);
        const val = dayMap[d.iso];
        const hasPositiveVal = Boolean(val && val > 0);
        if (hasPositiveVal) {
          activeDaysCount += 1;
        }
        cell.value = hasPositiveVal ? val : null;
        cell.font = { name: "Calibri", size: 10 };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = THIN_BORDER;
        if (hasPositiveVal) {
          cell.numFmt = "General";
        }
      });
      totalCaLv += activeDaysCount;

      const totalCell = row.getCell(totalCol);
      totalCell.value = {
        formula: `SUM(${firstDateLetter}${excelRowNum}:${lastDateLetter}${excelRowNum})`,
        result: totalVal,
      };
      totalCell.font = {
        name: "Calibri",
        size: 10,
        bold: true,
        color: { argb: "FF0F172A" },
      };
      totalCell.alignment = { horizontal: "center", vertical: "middle" };
      totalCell.fill = FILL_TOTAL_YELLOW;
      totalCell.border = THIN_BORDER;
      totalCell.numFmt = "General";

      const caLvCell = row.getCell(caLvCol);
      caLvCell.value = {
        formula: `COUNT(${firstDateLetter}${excelRowNum}:${lastDateLetter}${excelRowNum})`,
        result: activeDaysCount,
      };
      caLvCell.font = { name: "Calibri", size: 10 };
      caLvCell.border = THIN_BORDER;
      caLvCell.alignment = { horizontal: "center", vertical: "middle" };
      caLvCell.numFmt = "0";

      if (hasOffT5) {
        const offCell = row.getCell(lastCol);
        offCell.value = null;
        offCell.border = THIN_BORDER;
        offCell.alignment = { horizontal: "center", vertical: "middle" };
      }
    });

    const lastDataRow = exportRows.length > 0 ? exportRows.length + 2 : 2;

    // Grand total footer row separated by 1 blank row & NO merged cells so Sort/Filter works cleanly
    if (exportRows.length > 0) {
      const firstDataRow = 3;
      const footerRowNum = lastDataRow + 2;
      const footerRow = sheet.getRow(footerRowNum);
      footerRow.height = 22;

      const labelCell = footerRow.getCell(3);
      labelCell.value = "TỔNG CỘNG";
      labelCell.font = { name: "Calibri", size: 10, bold: true };
      labelCell.alignment = { horizontal: "right", vertical: "middle" };
      for (let c = 1; c <= 7; c += 1) {
        footerRow.getCell(c).fill = FILL_SUMMARY_ROW;
        footerRow.getCell(c).border = THIN_BORDER;
      }

      let grandSum = 0;
      dates.forEach((d, dIdx) => {
        const col = dateStartCol + dIdx;
        const colLetter = columnIndexToLetter(col);
        const dayTotal = exportRows.reduce(
          (acc, r) => acc + (getCategoryDayMap(r, category)[d.iso] ?? 0),
          0
        );
        const roundedDayTotal = Math.round(dayTotal * 100) / 100;
        grandSum = Math.round((grandSum + roundedDayTotal) * 100) / 100;

        const cell = footerRow.getCell(col);
        cell.value = {
          formula: `SUBTOTAL(9,${colLetter}${firstDataRow}:${colLetter}${lastDataRow})`,
          result: roundedDayTotal,
        };
        cell.font = { name: "Calibri", size: 10, bold: true };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.fill = FILL_SUMMARY_ROW;
        cell.border = THIN_BORDER;
        cell.numFmt = "General";
      });

      const grandTotalCell = footerRow.getCell(totalCol);
      grandTotalCell.value = {
        formula: `SUBTOTAL(9,${totalColLetter}${firstDataRow}:${totalColLetter}${lastDataRow})`,
        result: grandSum,
      };
      grandTotalCell.font = { name: "Calibri", size: 11, bold: true };
      grandTotalCell.alignment = { horizontal: "center", vertical: "middle" };
      grandTotalCell.fill = FILL_TOTAL_YELLOW;
      grandTotalCell.border = THIN_BORDER;
      grandTotalCell.numFmt = "General";

      const caLvColLetter = columnIndexToLetter(caLvCol);
      const totalCaLvCell = footerRow.getCell(caLvCol);
      totalCaLvCell.value = {
        formula: `SUBTOTAL(9,${caLvColLetter}${firstDataRow}:${caLvColLetter}${lastDataRow})`,
        result: totalCaLv,
      };
      totalCaLvCell.font = { name: "Calibri", size: 10, bold: true };
      totalCaLvCell.alignment = { horizontal: "center", vertical: "middle" };
      totalCaLvCell.fill = FILL_SUMMARY_ROW;
      totalCaLvCell.border = THIN_BORDER;
      totalCaLvCell.numFmt = "0";
      if (hasOffT5) {
        footerRow.getCell(lastCol).fill = FILL_SUMMARY_ROW;
        footerRow.getCell(lastCol).border = THIN_BORDER;
      }
    }

    sheet.autoFilter = {
      from: { row: 2, column: 1 },
      to: { row: lastDataRow, column: lastCol },
    };
  }
}

type WorkbookCtor = new () => ExcelJS.Workbook;

async function resolveExcelJsWorkbookCtor(): Promise<WorkbookCtor> {
  const mod = (await import("exceljs")) as unknown as {
    Workbook?: WorkbookCtor;
    default?: { Workbook?: WorkbookCtor };
  };
  const globalExcel = (
    globalThis as unknown as { ExcelJS?: { Workbook?: WorkbookCtor } }
  ).ExcelJS;
  const ctor =
    mod.Workbook ?? mod.default?.Workbook ?? globalExcel?.Workbook;
  if (!ctor) {
    throw new Error("Không thể khởi tạo thư viện ExcelJS trên trình duyệt.");
  }
  return ctor;
}

/**
 * Dựng file Excel 3 bảng phía trình duyệt (client-side) — trả về Uint8Array chuẩn Web API,
 * không dùng Node `Buffer` để chạy an toàn trên mọi trình duyệt và tránh Error 1102 trên Cloudflare Workers.
 */
export async function buildFeePeriodWorkbookBytes(
  overview: FeeExcelOverviewInput
): Promise<Uint8Array> {
  const Workbook = await resolveExcelJsWorkbookCtor();
  const workbook = new Workbook();
  populateFeePeriodWorkbook(workbook, overview);
  const rawBuffer = await workbook.xlsx.writeBuffer();
  if (rawBuffer instanceof Uint8Array) {
    return rawBuffer;
  }
  return new Uint8Array(rawBuffer as ArrayBuffer);
}
