import Link from "next/link";
import { ArrowRight, CalendarClock, ClipboardCheck } from "lucide-react";
import { formatDateVi } from "@/lib/utils";
import {
  getActionableSelfAssessments,
  type MyAssessmentEntry,
} from "@/lib/assessments/self-assessment-helpers";

export { getActionableSelfAssessments, type MyAssessmentEntry };

export function SelfAssessmentBanner({
  items,
}: {
  items: MyAssessmentEntry[];
}) {
  const actionable = getActionableSelfAssessments(items);
  if (actionable.length === 0) return null;

  return (
    <section
      aria-label="Thông báo kỳ tự đánh giá đang mở"
      className="space-y-2.5"
    >
      {actionable.map(({ cycle, assignment }) => {
        const isRevision = assignment.status === "revision_requested";
        const isInProgress = assignment.status === "self_in_progress";
        const isPublishedAck =
          cycle.status === "published" && assignment.status === "published";

        const badgeText = isPublishedAck
          ? "KẾT QUẢ ĐÁNH GIÁ CHỜ XÁC NHẬN"
          : isRevision
            ? "YÊU CẦU BỔ SUNG TỰ ĐÁNH GIÁ"
            : isInProgress
              ? "ĐANG TỰ ĐÁNH GIÁ (BẢN NHÁP)"
              : "ĐANG MỞ KỲ TỰ ĐÁNH GIÁ";

        const ctaLabel = isPublishedAck
          ? "Xem & Xác nhận Kết quả"
          : isRevision
            ? "Bổ sung Tự đánh giá ngay"
            : isInProgress
              ? "Tiếp tục Tự đánh giá"
              : "Bắt đầu Tự đánh giá ngay";

        return (
          <div
            key={assignment.id}
            className="rounded-2xl border-2 border-[#0f4c3a] bg-gradient-to-r from-[#f1faf6] via-white to-[#fbf6e9] p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] flex items-center justify-center shrink-0 shadow-xs">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                      isRevision
                        ? "bg-red-100 text-red-900"
                        : isPublishedAck
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-amber-100 text-amber-950"
                    }`}
                  >
                    {badgeText}
                  </span>
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#e7f3ee] text-[#0f4c3a]">
                    {cycle.code}
                  </span>
                </div>
                <p className="text-sm sm:text-base font-bold text-[#13221d]">
                  {cycle.name}
                </p>
                <p className="text-xs text-[#54665f] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5 text-[#0f4c3a]" />
                    {cycle.selfReviewDeadline && !isPublishedAck
                      ? `Hạn tự đánh giá: ${formatDateVi(cycle.selfReviewDeadline)}`
                      : `Kỳ: ${formatDateVi(cycle.startDate)} → ${formatDateVi(cycle.endDate)}`}
                  </span>
                  {isRevision && assignment.revisionNote && (
                    <span className="text-red-800 font-medium">
                      · Ghi chú: {assignment.revisionNote}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <Link
              href={`/my-profile/assessments/${assignment.id}`}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs sm:text-sm font-bold hover:bg-[#145a44] active:scale-[0.99] transition shadow-xs shrink-0 whitespace-nowrap"
            >
              <span>{ctaLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        );
      })}
    </section>
  );
}
