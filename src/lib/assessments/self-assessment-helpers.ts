import type {
  AssessmentAssignmentListItem,
  AssessmentCycle,
} from "@/types/domain";

export interface MyAssessmentEntry {
  cycle: AssessmentCycle;
  assignment: AssessmentAssignmentListItem;
}

export function getActionableSelfAssessments(
  items: MyAssessmentEntry[]
): MyAssessmentEntry[] {
  return items.filter(({ cycle, assignment }) => {
    if (cycle.status === "locked") return false;
    // Đánh giá hàng tháng bỏ tự đánh giá -> chỉ hiện khi đã công bố và CD chưa xác nhận
    const needsSelf =
      cycle.cycleType !== "monthly" &&
      cycle.status !== "published" &&
      ["not_started", "self_in_progress", "revision_requested"].includes(
        assignment.status
      );
    const needsAck =
      cycle.status === "published" && assignment.status === "published";
    return needsSelf || needsAck;
  });
}
