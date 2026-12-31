import ExcelJS from "exceljs";
import { sanitizeSpreadsheetCell } from "@/lib/excel/credentials-handover-excel";
import {
  addAoaWorksheet,
  workbookToBuffer,
} from "@/lib/excel/exceljs-helpers";
import { PENALTY_STATUS_META, normalizePenaltyStatus } from "@/lib/ops/penalty-status";
import { formatDateVi } from "@/lib/utils";
import type { OpsStatisticsResult } from "@/types/domain";

/**
 * Xuất báo cáo Thống kê Phạt – Xin nghỉ – Xin đổi ca gồm 3 Sheet:
 * 1. TongHop_TheoCD (Mã số CD đứng đầu tiên)
 * 2. ChiTiet_Phat (Ngày mắc lỗi, Nội dung lỗi, Số ngày bị phạt)
 * 3. ChiTiet_Nghi_DoiCa (Ngày đánh dấu, Loại, CD đổi cùng)
 */
export async function buildOpsStatisticsWorkbook(
  stats: OpsStatisticsResult
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();

  // Sheet 1: Tổng hợp theo từng CD
  const summaryHeader = [
    "Mã số CD",
    "Họ và tên",
    "Tổ",
    "Hạng",
    "Số lần vi phạm (Phạt)",
    "Tổng số ngày bị phạt",
    "Số lần xin nghỉ",
    "Số lần xin đổi ca",
    "Hỗ trợ đổi ca",
    "Bị khách đổi CD",
    "Xin đổi CD (phục vụ khách)",
    "Lưu ý / Cảnh báo",
  ];

  const summaryRows = stats.byCaddie.map((c) => [
    sanitizeSpreadsheetCell(c.cdCode ?? c.employeeCode),
    sanitizeSpreadsheetCell(c.fullName),
    sanitizeSpreadsheetCell(c.teamName ?? ""),
    c.caddieGrade ? `Hạng ${c.caddieGrade}` : "",
    c.penaltyCount,
    c.totalPenaltyDays,
    c.leaveCount,
    c.shiftSwapCount,
    c.swapSupportCount,
    c.guestRequestedChangeCount,
    c.selfRequestedChangeCount,
    sanitizeSpreadsheetCell(c.alerts.join("; ")),
  ]);

  addAoaWorksheet(
    wb,
    "TongHop_TheoCD",
    [
      [
        `THỐNG KÊ PHẠT, XIN NGHỈ, ĐỔI CA & ĐỔI CD (${formatDateVi(stats.fromDate)} → ${formatDateVi(stats.toDate)})`,
      ],
      [],
      summaryHeader,
      ...summaryRows,
    ],
    [12, 26, 10, 10, 22, 20, 16, 18, 16, 20, 24, 30]
  );

  // Sheet 2: Chi tiết Phạt
  const penaltyHeader = [
    "Mã số CD",
    "Họ và tên",
    "Tổ",
    "Ngày mắc lỗi",
    "Nội dung lỗi",
    "Trạng thái lỗi",
    "Số ngày bị phạt (Tổng)",
    "Hình thức xử lý khác & Bổ sung",
    "Ghi chú",
    "Người ghi nhận",
  ];
  const penaltyRows = stats.penalties
    .filter((p) => !p.isVoided)
    .map((p) => {
      const supplementTexts = (p.supplements || []).map((s) =>
        s.supplementMode === "custom"
          ? `[Bổ sung: ${s.customHandling || ""} | Lý do: ${s.reason}]`
          : `[Bổ sung: +${s.additionalPenaltyDays} ngày | Lý do: ${s.reason}]`
      );
      const handlingSummary = [
        p.customHandling ? `Xử lý khác: ${p.customHandling}` : "",
        ...supplementTexts,
      ]
        .filter(Boolean)
        .join("; ");
      return [
        sanitizeSpreadsheetCell(p.employeeCdCode ?? ""),
        sanitizeSpreadsheetCell(p.employeeName),
        sanitizeSpreadsheetCell(p.teamName ?? ""),
        formatDateVi(p.incidentDate),
        sanitizeSpreadsheetCell(p.violationContent),
        PENALTY_STATUS_META[normalizePenaltyStatus(p.violationStatus)].label,
        p.effectivePenaltyDays,
        sanitizeSpreadsheetCell(handlingSummary),
        sanitizeSpreadsheetCell(p.notes ?? ""),
        sanitizeSpreadsheetCell(p.recordedByName),
      ];
    });
  addAoaWorksheet(
    wb,
    "ChiTiet_Phat",
    [penaltyHeader, ...penaltyRows],
    [12, 24, 10, 14, 42, 22, 20, 44, 24, 26]
  );

  // Sheet 3: Chi tiết Xin nghỉ & Xin đổi ca
  const markHeader = [
    "Mã số CD",
    "Họ và tên",
    "Tổ",
    "Ngày",
    "Loại đánh dấu",
    "CD đổi cùng (Hỗ trợ)",
    "Ghi chú",
    "Người đánh dấu",
  ];
  const markRows = stats.attendanceMarks
    .filter((m) => !m.isVoided)
    .map((m) => [
      sanitizeSpreadsheetCell(m.employeeCdCode ?? ""),
      sanitizeSpreadsheetCell(m.employeeName),
      sanitizeSpreadsheetCell(m.teamName ?? ""),
      formatDateVi(m.markDate),
      m.markType === "leave"
        ? "Xin nghỉ"
        : m.markType === "shift_swap"
          ? "Xin đổi ca"
          : m.markType === "caddie_change_guest"
            ? "Bị khách đổi CD"
            : "Xin đổi CD (phục vụ khách)",
      sanitizeSpreadsheetCell(
        m.swapPartnerCdCode
          ? `[${m.swapPartnerCdCode}] ${m.swapPartnerName || ""}`
          : ""
      ),
      sanitizeSpreadsheetCell(m.note ?? ""),
      sanitizeSpreadsheetCell(m.recordedByName),
    ]);
  addAoaWorksheet(
    wb,
    "ChiTiet_Nghi_DoiCa",
    [markHeader, ...markRows],
    [12, 24, 10, 14, 16, 26, 30, 28]
  );

  return workbookToBuffer(wb);
}
