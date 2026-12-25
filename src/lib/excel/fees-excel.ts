import ExcelJS from "exceljs";
import {
  getFeeExportFileName,
  populateFeePeriodWorkbook,
  type FeeExcelOverviewInput,
} from "./fees-excel-builder";

export { getFeeExportFileName, populateFeePeriodWorkbook };

/**
 * Xuất workbook Excel 3 bảng dạng Node Buffer (dùng cho server route fallback & unit tests).
 */
export async function buildFeePeriodWorkbook(
  overview: FeeExcelOverviewInput
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  populateFeePeriodWorkbook(workbook, overview);
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
