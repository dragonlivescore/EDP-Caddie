import type {
  AssessmentAssignmentListItem,
  AssessmentCycleStatus,
} from "@/types/domain";

export const CYCLE_STATUS_META: Record<
  AssessmentCycleStatus,
  { label: string; badgeClass: string; stepSummary: string }
> = {
  draft: {
    label: "Bản nháp (Bước 1)",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
    stepSummary: "Bước 1–2: Chuẩn bị khung & gán tuyến",
  },
  open: {
    label: "Đã mở kỳ (Bước 2)",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    stepSummary: "Bước 2–3: Gán tuyến đánh giá & mở tự đánh giá",
  },
  self_review: {
    label: "Tự đánh giá (Bước 3)",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    stepSummary: "Bước 3: Nhân viên CD hoàn thành tự đánh giá",
  },
  manager_review: {
    label: "Quản lý chấm (Bước 4–6)",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    stepSummary: "Bước 4–6: Tổ trưởng/Trainer/GOM chấm & CD Master rà soát",
  },
  calibration: {
    label: "Hiệu chỉnh (Bước 7)",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    stepSummary: "Bước 7: Hiệu chỉnh mặt bằng điểm giữa các Tổ",
  },
  pending_gom_approval: {
    label: "Chờ GOM phê duyệt (Bước 8)",
    badgeClass: "bg-[#fbf4e4] text-[#8a6315] border-[#e7cf96]",
    stepSummary: "Bước 8: Chờ GOM phê duyệt chốt & công bố kết quả",
  },
  published: {
    label: "Đã công bố (Bước 9–10)",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    stepSummary: "Bước 9–10: CD xác nhận kết quả & cập nhật IDP",
  },
  locked: {
    label: "Đã khóa kỳ (Bước 11)",
    badgeClass: "bg-slate-900 text-white border-slate-900",
    stepSummary: "Bước 11: Lưu lịch sử bất biến (chỉ GOM được mở khóa)",
  },
};

export const ASSIGNMENT_STATUS_META: Record<
  AssessmentAssignmentListItem["status"],
  { label: string; badgeClass: string }
> = {
  not_started: {
    label: "Chưa bắt đầu",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
  },
  self_in_progress: {
    label: "Đang tự chấm",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
  },
  self_submitted: {
    label: "Đã tự đánh giá",
    badgeClass: "bg-sky-100 text-sky-900 border-sky-200",
  },
  manager_in_progress: {
    label: "Quản lý đang chấm",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  manager_submitted: {
    label: "Quản lý đã chấm",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-200",
  },
  revision_requested: {
    label: "Yêu cầu bổ sung",
    badgeClass: "bg-red-50 text-red-800 border-red-200",
  },
  calibrated: {
    label: "Đã hiệu chỉnh",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  published: {
    label: "Đã công bố",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  acknowledged: {
    label: "CD đã xác nhận",
    badgeClass: "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]",
  },
  appealed: {
    label: "Đề nghị xem xét lại",
    badgeClass: "bg-rose-100 text-rose-900 border-rose-300",
  },
};

export const WORKFLOW_11_STEPS = [
  "1. Tạo kỳ",
  "2. Gán tuyến",
  "3. Tự đánh giá",
  "4. Quản lý chấm",
  "5. Minh chứng 1/2/5",
  "6. Rà soát",
  "7. Calibration",
  "8. GOM Chốt",
  "9. CD Xác nhận",
  "10. Gắn IDP",
  "11. Khóa kỳ",
];

export function getActiveStepIndex(status: AssessmentCycleStatus): number {
  switch (status) {
    case "draft":
      return 0;
    case "open":
      return 1;
    case "self_review":
      return 2;
    case "manager_review":
      return 5;
    case "calibration":
      return 6;
    case "pending_gom_approval":
      return 7;
    case "published":
      return 9;
    case "locked":
      return 10;
  }
}
