import type {
  AssessmentAssignmentListItem,
  AssessmentCycleStatus,
  AssessmentCycleType,
} from "@/types/domain";

export const CYCLE_STATUS_META: Record<
  AssessmentCycleStatus,
  { label: string; badgeClass: string; stepSummary: string }
> = {
  draft: {
    label: "Bản nháp",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
    stepSummary: "Chuẩn bị khung năng lực & danh sách nhân sự",
  },
  open: {
    label: "Đã mở kỳ",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    stepSummary: "Đã mở kỳ & gán tuyến đánh giá",
  },
  self_review: {
    label: "Tự đánh giá",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    stepSummary: "Nhân viên CD thực hiện tự đánh giá",
  },
  manager_review: {
    label: "Đang chấm điểm",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    stepSummary: "Quản lý trực tiếp chấm điểm theo khung năng lực",
  },
  calibration: {
    label: "Rà soát & Hiệu chỉnh",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    stepSummary: "CD Master / GOM rà soát mặt bằng điểm giữa các Tổ",
  },
  pending_gom_approval: {
    label: "Chờ phê duyệt công bố",
    badgeClass: "bg-[#fbf4e4] text-[#8a6315] border-[#e7cf96]",
    stepSummary: "Chờ CD Master / GOM phê duyệt chốt & công bố",
  },
  published: {
    label: "Đã công bố",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    stepSummary: "Đã công bố kết quả chính thức",
  },
  locked: {
    label: "Đã khóa kỳ",
    badgeClass: "bg-slate-900 text-white border-slate-900",
    stepSummary: "Lưu lịch sử bất biến (chỉ CD Master / GOM mở khóa)",
  },
};

export const ASSIGNMENT_STATUS_META: Record<
  AssessmentAssignmentListItem["status"],
  { label: string; badgeClass: string }
> = {
  not_started: {
    label: "Chưa chấm",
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
    label: "Đang lưu nháp",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  manager_submitted: {
    label: "Đã chấm xong",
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

export const WORKFLOW_MONTHLY_3_STEPS = [
  "1. Quản lý chấm điểm",
  "2. Công bố & Cập nhật sao",
  "3. Khóa kỳ tháng",
];

export const WORKFLOW_PERIODIC_5_STEPS = [
  "1. Mở kỳ & Tự đánh giá",
  "2. Quản lý chấm điểm",
  "3. Rà soát & Hiệu chỉnh",
  "4. Phê duyệt & Công bố",
  "5. Khóa kỳ",
];

export const WORKFLOW_ONBOARDING_3_STEPS = [
  "1. Đánh giá theo chặng đào tạo",
  "2. Công bố kết quả",
  "3. Khóa kỳ",
];

export function getWorkflowStepsForCycle(cycleType: AssessmentCycleType): string[] {
  if (cycleType === "monthly") return WORKFLOW_MONTHLY_3_STEPS;
  if (cycleType === "new_caddie_onboarding") return WORKFLOW_ONBOARDING_3_STEPS;
  return WORKFLOW_PERIODIC_5_STEPS;
}

export function getActiveStepIndex(
  status: AssessmentCycleStatus,
  cycleType: AssessmentCycleType = "periodic"
): number {
  if (cycleType === "monthly" || cycleType === "new_caddie_onboarding") {
    if (status === "locked") return 2;
    if (status === "published") return 1;
    return 0;
  }

  switch (status) {
    case "draft":
    case "open":
    case "self_review":
      return 0;
    case "manager_review":
      return 1;
    case "calibration":
    case "pending_gom_approval":
      return 2;
    case "published":
      return 3;
    case "locked":
      return 4;
  }
}
