import type ExcelJS from "exceljs";
import { sanitizeSpreadsheetCell } from "@/lib/excel/credentials-handover-excel";
import type {
  FeeGuestReportData,
  FeeGuestReportEntryItem,
  FeeGuestReportRosterItem,
} from "@/lib/fees/interface";
import { isBookingFeeCategory, isNightFeeCategory } from "@/lib/fees/period";
import { compareIsoAsc } from "@/lib/utils";

type WorkbookCtor = new () => ExcelJS.Workbook;

async function resolveExcelJsWorkbookCtor(): Promise<WorkbookCtor> {
  const mod = (await import("exceljs")) as unknown as {
    Workbook?: WorkbookCtor;
    default?: { Workbook?: WorkbookCtor };
  };
  const globalCtor = (
    globalThis as unknown as { ExcelJS?: { Workbook?: WorkbookCtor } }
  ).ExcelJS?.Workbook;
  const ctor = mod.Workbook ?? mod.default?.Workbook ?? globalCtor;
  if (typeof ctor !== "function") {
    throw new Error("Không thể khởi tạo thư viện ExcelJS.");
  }
  return ctor;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFBFBFBF" } },
  left: { style: "thin", color: { argb: "FFBFBFBF" } },
  bottom: { style: "thin", color: { argb: "FFBFBFBF" } },
  right: { style: "thin", color: { argb: "FFBFBFBF" } },
};

const FILL_HEADER: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFD9E4F5" },
};

const FILL_LEADER_YELLOW: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFFFF00" },
};

const FILL_ALT_LIGHT: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF6F8F9" },
};

function formatIsoToViDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function formatIsoToFileDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}-${m}-${y}`;
}

function formatCdCodeForExcel(cdCode: string | null): number | string {
  if (!cdCode) return "";
  const trimmed = cdCode.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  return sanitizeSpreadsheetCell(trimmed);
}

function formatSpecialTagColumn(
  entry: FeeGuestReportEntryItem,
  roundIndexOnDate: number
): string {
  const parts: string[] = [];
  if (roundIndexOnDate >= 2) {
    parts.push(`Fee ${roundIndexOnDate}`);
  }
  if (isBookingFeeCategory(entry.feeCategory)) {
    parts.push("Booking");
  }
  if (isNightFeeCategory(entry.feeCategory)) {
    parts.push("Fee đèn");
  }
  if (entry.note && entry.note.trim().length > 0) {
    parts.push(entry.note.trim());
  }
  return parts.join(" · ");
}

export function getFeeGuestReportFileName(
  startDate: string,
  endDate: string
): string {
  if (startDate === endDate) {
    return `Bao_cao_khach_hang_${formatIsoToFileDate(startDate)}.xlsx`;
  }
  return `Bao_cao_khach_hang_${formatIsoToFileDate(startDate)}_den_${formatIsoToFileDate(endDate)}.xlsx`;
}

/**
 * Xuất Excel theo mẫu "BÁO CÁO KHÁCH HÀNG HÀNG NGÀY":
 * - Nếu chọn 1 ngày (startDate === endDate): giữ nguyên cấu trúc 8 cột chuẩn
 *   (HỌ TÊN | SỐ CD | TÊN KHÁCH | SỐ ID | SỐ XE | SỐ HỐ | GHI CHÚ | KÝ TÊN),
 *   đủ danh sách CD đang hoạt động (tô vàng Tổ trưởng như file mẫu), KHÔNG merge cell dữ liệu
 *   để lọc/sort theo SỐ CD mượt mà trên Excel.
 * - Nếu chọn khoảng nhiều ngày (startDate < endDate): thêm cột NGÀY ở đầu và liệt kê
 *   toàn bộ các lượt ký có phát sinh trong khoảng ngày đó, kèm AutoFilter.
 */
export async function buildFeeGuestReportWorkbookBytes(
  report: FeeGuestReportData
): Promise<Uint8Array> {
  const Workbook = await resolveExcelJsWorkbookCtor();
  const workbook = new Workbook();
  workbook.creator = "EDP Caddie Operations";
  workbook.created = new Date();

  const isSingleDay = report.startDate === report.endDate;
  const sheetName = isSingleDay
    ? formatIsoToFileDate(report.startDate)
    : "Báo cáo khách hàng";

  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: "frozen", xSplit: isSingleDay ? 2 : 3, ySplit: 2 }],
  });

  const colWidths = isSingleDay
    ? [24, 10, 22, 10, 10, 10, 34, 18]
    : [13, 24, 10, 22, 10, 10, 10, 34, 18];
  colWidths.forEach((width, idx) => {
    sheet.getColumn(idx + 1).width = width;
  });

  // Row 1: Title in A1 (không merge để giữ AutoFilter & Sort hoạt động tốt)
  const titleRow = sheet.getRow(1);
  titleRow.height = 28;
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = isSingleDay
    ? `BÁO CÁO KHÁCH HÀNG HÀNG NGÀY (${formatIsoToViDate(report.startDate)})`
    : `BÁO CÁO KHÁCH HÀNG (${formatIsoToViDate(report.startDate)} - ${formatIsoToViDate(report.endDate)})`;
  titleCell.font = {
    name: "Calibri",
    size: 13,
    bold: true,
    color: { argb: "FF0F172A" },
  };
  titleCell.alignment = { horizontal: "left", vertical: "middle" };

  // Row 2: Header
  const headers = isSingleDay
    ? [
        "HỌ TÊN",
        "SỐ CD",
        "TÊN KHÁCH",
        "SỐ ID",
        "SỐ XE",
        "SỐ HỐ",
        "GHI CHÚ",
        "KÝ TÊN",
      ]
    : [
        "NGÀY",
        "HỌ TÊN",
        "SỐ CD",
        "TÊN KHÁCH",
        "SỐ ID",
        "SỐ XE",
        "SỐ HỐ",
        "GHI CHÚ",
        "KÝ TÊN",
      ];

  const headerRow = sheet.getRow(2);
  headerRow.height = 30;
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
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
    cell.fill = FILL_HEADER;
    cell.border = THIN_BORDER;
  });

  const exportRoster = report.roster.filter(
    (r) => r.positionCode !== "SECRETARY"
  );
  const secretaryEmployeeIds = new Set(
    report.roster
      .filter((r) => r.positionCode === "SECRETARY")
      .map((r) => r.employeeId)
  );
  const exportEntries = report.entries.filter(
    (e) => !secretaryEmployeeIds.has(e.employeeId)
  );

  const rosterMap = new Map<string, FeeGuestReportRosterItem>(
    exportRoster.map((r) => [r.employeeId, r])
  );
  const rosterOrderMap = new Map<string, number>(
    exportRoster.map((r, idx) => [r.employeeId, idx])
  );

  // Track per-(employeeId, feeDate) round sequence (1, 2, 3...)
  const roundCounter = new Map<string, number>();
  const entryRoundMap = new Map<string, number>();
  for (const entry of exportEntries) {
    const key = `${entry.employeeId}::${entry.feeDate}`;
    const nextRound = (roundCounter.get(key) ?? 0) + 1;
    roundCounter.set(key, nextRound);
    entryRoundMap.set(entry.id, nextRound);
  }

  let currentRowIdx = 3;

  if (isSingleDay) {
    const entriesByEmp = new Map<string, FeeGuestReportEntryItem[]>();
    for (const entry of exportEntries) {
      const list = entriesByEmp.get(entry.employeeId) ?? [];
      list.push(entry);
      entriesByEmp.set(entry.employeeId, list);
    }

    for (const caddie of exportRoster) {
      const empEntries = entriesByEmp.get(caddie.employeeId) ?? [];
      const isLeader = caddie.positionCode === "TEAM_LEADER";
      const rowsToWrite: Array<FeeGuestReportEntryItem | null> =
        empEntries.length > 0 ? empEntries : [null];

      for (const entry of rowsToWrite) {
        const row = sheet.getRow(currentRowIdx);
        row.height = 22;

        const nameCell = row.getCell(1);
        nameCell.value = sanitizeSpreadsheetCell(caddie.fullName);
        nameCell.font = { name: "Calibri", size: 10, bold: isLeader };
        nameCell.alignment = { horizontal: "left", vertical: "middle" };

        const cdCell = row.getCell(2);
        const cdVal = formatCdCodeForExcel(caddie.cdCode);
        cdCell.value = cdVal;
        cdCell.font = { name: "Calibri", size: 10, bold: true };
        cdCell.alignment = { horizontal: "center", vertical: "middle" };
        if (typeof cdVal === "number") {
          cdCell.numFmt = "00";
        }

        if (isLeader) {
          nameCell.fill = FILL_LEADER_YELLOW;
          cdCell.fill = FILL_LEADER_YELLOW;
        } else {
          cdCell.fill = FILL_ALT_LIGHT;
        }

        row.getCell(3).value = sanitizeSpreadsheetCell(entry?.guestName ?? "");
        row.getCell(3).alignment = { horizontal: "left", vertical: "middle" };

        row.getCell(4).value = sanitizeSpreadsheetCell(entry?.bdcLast4 ?? "");
        row.getCell(4).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(4).numFmt = "@";

        row.getCell(5).value = sanitizeSpreadsheetCell(entry?.cartNumber ?? "");
        row.getCell(5).alignment = { horizontal: "center", vertical: "middle" };

        row.getCell(6).value = entry ? entry.holes : "";
        row.getCell(6).alignment = { horizontal: "center", vertical: "middle" };

        row.getCell(7).value = entry
          ? sanitizeSpreadsheetCell(
              formatSpecialTagColumn(entry, entryRoundMap.get(entry.id) ?? 1)
            )
          : "";
        row.getCell(7).alignment = {
          horizontal: "left",
          vertical: "middle",
          wrapText: true,
        };

        row.getCell(8).value = "";
        row.getCell(8).alignment = { horizontal: "left", vertical: "middle" };

        for (let c = 1; c <= 8; c += 1) {
          const cell = row.getCell(c);
          if (c > 2) {
            cell.font = { name: "Calibri", size: 10 };
          }
          cell.border = THIN_BORDER;
        }

        currentRowIdx += 1;
      }
    }
  } else {
    const sortedEntries = [...exportEntries].sort((a, b) => {
      if (a.feeDate !== b.feeDate) return compareIsoAsc(a.feeDate, b.feeDate);
      const orderA = rosterOrderMap.get(a.employeeId) ?? 999_999;
      const orderB = rosterOrderMap.get(b.employeeId) ?? 999_999;
      if (orderA !== orderB) return orderA - orderB;
      return compareIsoAsc(a.createdAt, b.createdAt);
    });

    for (const entry of sortedEntries) {
      const caddie = rosterMap.get(entry.employeeId);
      const isLeader = caddie?.positionCode === "TEAM_LEADER";
      const row = sheet.getRow(currentRowIdx);
      row.height = 22;

      row.getCell(1).value = formatIsoToViDate(entry.feeDate);
      row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };

      const nameCell = row.getCell(2);
      nameCell.value = sanitizeSpreadsheetCell(caddie?.fullName ?? "Nhân sự");
      nameCell.font = { name: "Calibri", size: 10, bold: isLeader };
      nameCell.alignment = { horizontal: "left", vertical: "middle" };

      const cdCell = row.getCell(3);
      const cdVal = formatCdCodeForExcel(caddie?.cdCode ?? null);
      cdCell.value = cdVal;
      cdCell.font = { name: "Calibri", size: 10, bold: true };
      cdCell.alignment = { horizontal: "center", vertical: "middle" };
      if (typeof cdVal === "number") {
        cdCell.numFmt = "00";
      }

      if (isLeader) {
        nameCell.fill = FILL_LEADER_YELLOW;
        cdCell.fill = FILL_LEADER_YELLOW;
      } else {
        cdCell.fill = FILL_ALT_LIGHT;
      }

      row.getCell(4).value = sanitizeSpreadsheetCell(entry.guestName ?? "");
      row.getCell(4).alignment = { horizontal: "left", vertical: "middle" };

      row.getCell(5).value = sanitizeSpreadsheetCell(entry.bdcLast4 ?? "");
      row.getCell(5).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(5).numFmt = "@";

      row.getCell(6).value = sanitizeSpreadsheetCell(entry.cartNumber ?? "");
      row.getCell(6).alignment = { horizontal: "center", vertical: "middle" };

      row.getCell(7).value = entry.holes;
      row.getCell(7).alignment = { horizontal: "center", vertical: "middle" };

      row.getCell(8).value = sanitizeSpreadsheetCell(
        formatSpecialTagColumn(entry, entryRoundMap.get(entry.id) ?? 1)
      );
      row.getCell(8).alignment = {
        horizontal: "left",
        vertical: "middle",
        wrapText: true,
      };

      row.getCell(9).value = "";
      row.getCell(9).alignment = { horizontal: "left", vertical: "middle" };

      for (let c = 1; c <= 9; c += 1) {
        const cell = row.getCell(c);
        if (c !== 2 && c !== 3) {
          cell.font = { name: "Calibri", size: 10 };
        }
        cell.border = THIN_BORDER;
      }

      currentRowIdx += 1;
    }
  }

  const lastCol = isSingleDay ? 8 : 9;
  const lastDataRow = Math.max(2, currentRowIdx - 1);
  sheet.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: lastDataRow, column: lastCol },
  };

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return rawBuffer instanceof Uint8Array
    ? rawBuffer
    : new Uint8Array(rawBuffer as ArrayBuffer);
}
