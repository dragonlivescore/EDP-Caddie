import type ExcelJS from "exceljs";
import { isValidIsoCalendarDate } from "@/lib/utils";

export type ExcelJsWorkbookCtor = new () => ExcelJS.Workbook;

export const EXCEL_MAX_SCAN_COLS = 200;
const ZIP_MAX_ENTRIES = 250;
const ZIP_MAX_SINGLE_ENTRY_BYTES = 20 * 1024 * 1024; // 20 MB
const ZIP_MAX_TOTAL_UNCOMPRESSED_BYTES = 30 * 1024 * 1024; // 30 MB
const ZIP_MAX_COMPRESSION_RATIO = 100;
const ZIP_RATIO_CHECK_THRESHOLD_BYTES = 2 * 1024 * 1024; // 2 MB

const EXCEL_SAFE_IGNORE_NODES = [
  "drawing",
  "legacyDrawing",
  "picture",
  "conditionalFormatting",
  "dataValidations",
  "autoFilter",
  "pageMargins",
  "pageSetup",
  "headerFooter",
  "extLst",
];

/**
 * Tải lớp ExcelJS.Workbook theo kiểu dynamic import tương thích cả Node.js lẫn trình duyệt.
 */
export async function resolveExcelJsWorkbookCtor(): Promise<ExcelJsWorkbookCtor> {
  const mod = (await import("exceljs")) as unknown as {
    Workbook?: ExcelJsWorkbookCtor;
    default?: { Workbook?: ExcelJsWorkbookCtor };
  };
  const globalExcel = (
    globalThis as unknown as { ExcelJS?: { Workbook?: ExcelJsWorkbookCtor } }
  ).ExcelJS;
  const ctor = mod.Workbook ?? mod.default?.Workbook ?? globalExcel?.Workbook;
  if (!ctor) {
    throw new Error("Không thể khởi tạo thư viện ExcelJS.");
  }
  return ctor;
}

export function isZipBuffer(buffer: Uint8Array): boolean {
  if (buffer.length < 4) return false;
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) return false;
  const b2 = buffer[2];
  const b3 = buffer[3];
  return (
    (b2 === 0x03 && b3 === 0x04) ||
    (b2 === 0x05 && b3 === 0x06) ||
    (b2 === 0x07 && b3 === 0x08)
  );
}

export function isOle2Buffer(buffer: Uint8Array): boolean {
  if (buffer.length < 4) return false;
  return (
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0
  );
}

export function toExactArrayBuffer(buffer: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(buffer.byteLength);
  copy.set(buffer);
  return copy.buffer;
}

export const LEGACY_XLS_ERROR_MESSAGE =
  "Định dạng Excel cũ (.xls — Office 97–2003) không còn được hỗ trợ. Vui lòng mở tệp bằng Excel, chọn Lưu thành (Save As) định dạng .xlsx rồi tải lên lại.";

/**
 * Quét ZIP End-of-Central-Directory và Central Directory trước khi giải nén
 * để chặn zip bomb / tệp .xlsx hỏng gây tràn RAM trên VPS.
 */
export function validateZipStructure(buffer: Uint8Array): void {
  if (!isZipBuffer(buffer) || buffer.length < 22) {
    throw new Error("Nội dung tệp không phải file Excel (.xlsx) hợp lệ.");
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const minEocdOffset = Math.max(0, buffer.length - 65_557);
  let eocdOffset = -1;

  for (let pos = buffer.length - 22; pos >= minEocdOffset; pos -= 1) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen === buffer.length) {
        eocdOffset = pos;
        break;
      }
    }
  }

  if (eocdOffset === -1) {
    throw new Error("Tệp Excel (.xlsx) bị hỏng hoặc không đúng cấu trúc ZIP.");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error("File Excel vượt quá giới hạn dung lượng an toàn (ZIP64 không được hỗ trợ).");
  }
  if (totalEntries > ZIP_MAX_ENTRIES) {
    throw new Error(
      `File Excel chứa quá nhiều thành phần bên trong (${totalEntries} > ${ZIP_MAX_ENTRIES}). Vui lòng dùng file mẫu chuẩn.`
    );
  }
  if (cdOffset + cdSize > eocdOffset) {
    throw new Error("Cấu trúc tệp Excel (.xlsx) bị hỏng.");
  }

  let cursor = cdOffset;
  let totalUncompressed = 0;
  let totalCompressed = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > cdOffset + cdSize || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error("Cấu trúc tệp Excel (.xlsx) bị hỏng.");
    }
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);

    if (
      uncompressedSize === 0xffffffff ||
      uncompressedSize > ZIP_MAX_SINGLE_ENTRY_BYTES
    ) {
      throw new Error(
        "File Excel có trang tính quá lớn sau khi giải nén (vượt quá giới hạn an toàn 20MB)."
      );
    }

    totalUncompressed += uncompressedSize;
    totalCompressed += compressedSize;
    if (totalUncompressed > ZIP_MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error(
        "File Excel sau khi giải nén vượt quá giới hạn an toàn 30MB. Vui lòng xóa ảnh/định dạng thừa rồi thử lại."
      );
    }

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (
    totalUncompressed > ZIP_RATIO_CHECK_THRESHOLD_BYTES &&
    (totalCompressed === 0 ||
      totalUncompressed / totalCompressed > ZIP_MAX_COMPRESSION_RATIO)
  ) {
    throw new Error(
      "File Excel có tỷ lệ nén bất thường (nghi ngờ tệp lỗi hoặc chứa hàng trăm nghìn dòng định dạng trống)."
    );
  }
}

export async function loadExcelJsWorkbook(
  buffer: Uint8Array,
  options?: { maxRows?: number; maxCols?: number }
): Promise<ExcelJS.Workbook> {
  if (isOle2Buffer(buffer)) {
    throw new Error(LEGACY_XLS_ERROR_MESSAGE);
  }
  validateZipStructure(buffer);
  const Workbook = await resolveExcelJsWorkbookCtor();
  const workbook = new Workbook();
  const loadOptions = {
    ignoreNodes: EXCEL_SAFE_IGNORE_NODES,
    maxRows: options?.maxRows ?? 5000,
    maxCols: options?.maxCols ?? EXCEL_MAX_SCAN_COLS,
  } as unknown as Partial<ExcelJS.XlsxReadOptions>;

  try {
    await workbook.xlsx.load(toExactArrayBuffer(buffer), loadOptions);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/max\s*(row|col)/i.test(msg)) {
      throw new Error(
        "File Excel vượt quá giới hạn số dòng hoặc số cột cho phép. Vui lòng xóa bớt dòng/cột trống thừa rồi tải lên lại."
      );
    }
    throw new Error("Không thể đọc nội dung file Excel (.xlsx). Vui lòng kiểm tra tệp có bị hỏng hay đặt mật khẩu không.");
  }
  return workbook;
}

/**
 * Chuyển đổi Date (UTC từ ExcelJS) thành YYYY-MM-DD, làm tròn về giây gần nhất
 * để tránh sai lệch 23:59:59.999Z do làm tròn số thực trong OOXML.
 */
export function dateToIsoUtc(date: Date): string | null {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const rounded = new Date(Math.round(date.getTime() / 1000) * 1000);
  const y = rounded.getUTCFullYear();
  const m = rounded.getUTCMonth() + 1;
  const d = rounded.getUTCDate();
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isValidIsoCalendarDate(iso) ? iso : null;
}

/**
 * Chuyển đổi số serial ngày của Excel (hệ 1900) sang YYYY-MM-DD mà không cần thư viện xlsx.
 * Xử lý chính xác lỗi năm nhuận 1900 (serial 60 = 29/02/1900 không tồn tại).
 */
export function excelSerialToIsoDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1) return null;
  const wholeDays = Math.floor(serial);
  if (wholeDays === 60) return null;
  const epochMs =
    wholeDays > 60
      ? Date.UTC(1899, 11, 30)
      : Date.UTC(1899, 11, 31);
  const d = new Date(epochMs + wholeDays * 86_400_000);
  return dateToIsoUtc(d);
}

/**
 * Trích xuất giá trị gốc từ ExcelJS.CellValue (xử lý richText, hyperlink, formula cached result, error).
 */
export function extractExcelCellValue(raw: ExcelJS.CellValue): unknown {
  if (raw === null || raw === undefined) return "";
  if (raw instanceof Date) return raw;
  if (
    typeof raw === "string" ||
    typeof raw === "number" ||
    typeof raw === "boolean"
  ) {
    return raw;
  }
  if (typeof raw === "object") {
    if ("richText" in raw && Array.isArray(raw.richText)) {
      return raw.richText.map((part) => part.text ?? "").join("");
    }
    if ("hyperlink" in raw && "text" in raw) {
      return extractExcelCellValue(raw.text as ExcelJS.CellValue);
    }
    if ("formula" in raw || "sharedFormula" in raw) {
      const result = (raw as { result?: ExcelJS.CellValue }).result;
      if (result === null || result === undefined) return "";
      if (typeof result === "object" && "error" in result) return "";
      return extractExcelCellValue(result);
    }
    if ("error" in raw) {
      return "";
    }
  }
  return "";
}

/**
 * Đọc giá trị từ đối tượng ExcelJS.Cell (xử lý bug ExcelJS bỏ mất result falsy 0/false của công thức
 * và giữ số 0 đầu với ô định dạng custom zero-pad như "0000000000").
 */
function readCellValueSafe(cell: ExcelJS.Cell): unknown {
  // ExcelJS ValueType.Formula === 6: cell.value đánh rơi result khi result là 0 hoặc false,
  // còn cell.result giữ nguyên giá trị cached thật.
  if (Number(cell.type) === 6) {
    const res = cell.result as ExcelJS.CellValue;
    if (res === null || res === undefined) return "";
    if (typeof res === "object" && "error" in res) return "";
    const extracted = extractExcelCellValue(res);
    return applyZeroPadFormat(extracted, cell.numFmt);
  }
  const extracted = extractExcelCellValue(cell.value);
  return applyZeroPadFormat(extracted, cell.numFmt);
}

function applyZeroPadFormat(val: unknown, numFmt: string | undefined): unknown {
  if (
    typeof val === "number" &&
    Number.isInteger(val) &&
    val >= 0 &&
    typeof numFmt === "string" &&
    /^0+$/.test(numFmt)
  ) {
    return String(val).padStart(numFmt.length, "0");
  }
  return val;
}

/**
 * Chuyển đổi giá trị ô đã trích xuất thành chuỗi text an toàn (Date -> YYYY-MM-DD).
 */
export function excelCellToString(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (raw instanceof Date) {
    return dateToIsoUtc(raw) ?? "";
  }
  return String(raw).trim();
}

export interface WorksheetMatrixResult {
  matrix: unknown[][];
  truncated: boolean;
}

/**
 * Chuyển ExcelJS.Worksheet thành ma trận 0-based (matrix[r] tương ứng dòng Excel r + 1).
 * - Bỏ qua ô slave trong vùng merge để tránh lặp nội dung banner sang mọi cột.
 * - Đọc đúng kết quả công thức cached kể cả 0 / false.
 * - Giới hạn cột/dòng chống OOM và báo cờ `truncated` nếu vượt `maxRows`.
 */
export function worksheetToMatrixWithMeta(
  sheet: ExcelJS.Worksheet,
  options?: { maxRows?: number }
): WorksheetMatrixResult {
  const maxRows = options?.maxRows ?? 2000;
  const rowMap = new Map<number, unknown[]>();
  let highestRow = 0;
  let truncated = false;

  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber < 1) return;
    if (rowNumber > maxRows) {
      let hasDataBeyondLimit = false;
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        if (hasDataBeyondLimit || colNumber < 1 || colNumber > EXCEL_MAX_SCAN_COLS) {
          return;
        }
        if (cell.isMerged && cell.master !== cell) return;
        const val = readCellValueSafe(cell);
        if (val !== "" && val !== null && val !== undefined) {
          hasDataBeyondLimit = true;
        }
      });
      if (hasDataBeyondLimit) truncated = true;
      return;
    }

    const arr: unknown[] = [];
    let hasValue = false;
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      if (colNumber < 1 || colNumber > EXCEL_MAX_SCAN_COLS) return;
      if (cell.isMerged && cell.master !== cell) return;
      const val = readCellValueSafe(cell);
      if (val !== "" && val !== null && val !== undefined) {
        hasValue = true;
      }
      arr[colNumber - 1] = val;
    });
    if (!hasValue) return;
    for (let c = 0; c < arr.length; c += 1) {
      if (arr[c] === undefined) arr[c] = "";
    }
    rowMap.set(rowNumber, arr);
    if (rowNumber > highestRow) highestRow = rowNumber;
  });

  if (highestRow === 0) return { matrix: [], truncated };
  const matrix: unknown[][] = new Array(highestRow);
  for (let r = 1; r <= highestRow; r += 1) {
    matrix[r - 1] = rowMap.get(r) ?? [];
  }
  return { matrix, truncated };
}

export function worksheetToMatrix(
  sheet: ExcelJS.Worksheet,
  options?: { maxRows?: number }
): unknown[][] {
  return worksheetToMatrixWithMeta(sheet, options).matrix;
}

function detectCsvDelimiter(sampleLine: string): string {
  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestCount = -1;
  for (const delim of candidates) {
    let inQ = false;
    let count = 0;
    for (let i = 0; i < sampleLine.length; i += 1) {
      const ch = sampleLine[i];
      if (ch === '"') inQ = !inQ;
      else if (!inQ && ch === delim) count += 1;
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return bestCount > 0 ? best : ",";
}

/**
 * Parse tệp CSV chuẩn RFC-4180 (UTF-8, tự bỏ BOM, hỗ trợ dấu `,` / `;` / `\t` và `sep=X` của Excel VN).
 */
export function parseCsvToMatrix(
  buffer: Uint8Array,
  maxRows = 2000
): unknown[][] {
  const sampleLen = Math.min(buffer.length, 512);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buffer[i] === 0x00) {
      throw new Error("Nội dung tệp không phải file Excel (.xlsx) hoặc CSV hợp lệ.");
    }
  }
  let text = new TextDecoder("utf-8").decode(buffer);
  if (text.startsWith("\uFEFF")) {
    text = text.slice(1);
  }

  let delimiter: string | null = null;
  const sepMatch = text.match(/^sep=([,;\t|])\r?\n/i);
  if (sepMatch) {
    delimiter = sepMatch[1];
    text = text.slice(sepMatch[0].length);
  }

  if (!delimiter) {
    const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
    delimiter = detectCsvDelimiter(firstLine);
  }

  const rows: unknown[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      if (row.length < EXCEL_MAX_SCAN_COLS) {
        row.push(field);
      }
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      if (row.length < EXCEL_MAX_SCAN_COLS) {
        row.push(field);
      }
      rows.push(row);
      row = [];
      field = "";
      if (rows.length >= maxRows) return rows;
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    if (row.length < EXCEL_MAX_SCAN_COLS) {
      row.push(field);
    }
    rows.push(row);
  }

  return rows;
}

export function addAoaWorksheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>,
  colWidths?: ReadonlyArray<number>,
  textColumns?: ReadonlyArray<number>
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName);
  for (const row of rows) {
    sheet.addRow([...row]);
  }
  if (colWidths) {
    colWidths.forEach((width, idx) => {
      sheet.getColumn(idx + 1).width = width;
    });
  }
  if (textColumns) {
    for (const colIdx of textColumns) {
      sheet.getColumn(colIdx).numFmt = "@";
    }
  }
  return sheet;
}

export async function workbookToUint8Array(
  workbook: ExcelJS.Workbook
): Promise<Uint8Array> {
  const raw = await workbook.xlsx.writeBuffer();
  if (raw instanceof Uint8Array) {
    return raw;
  }
  return new Uint8Array(raw as ArrayBuffer);
}

export async function workbookToBuffer(
  workbook: ExcelJS.Workbook
): Promise<Buffer> {
  const bytes = await workbookToUint8Array(workbook);
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
