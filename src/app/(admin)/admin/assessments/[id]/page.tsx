import { notFound, redirect } from "next/navigation";
import { requirePermissionSession } from "@/lib/auth/session";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { AssessmentEvaluateClient } from "@/components/admin/AssessmentEvaluateClient";
import { MonthlyEvaluateClient } from "@/components/admin/assessments/MonthlyEvaluateClient";

export const dynamic = "force-dynamic";

export default async function AdminAssessmentEvaluatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isEdpModulesEnabled()) {
    redirect("/admin");
  }
  const session = await requirePermissionSession("assessments:read");
  const { id } = await params;

  let detail;
  const repo = getAssessmentRepository();
  try {
    detail = await repo.getAssignmentDetailForUser(session, id);
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === "NOT_FOUND" ||
        err.message === "FORBIDDEN" ||
        err.message.startsWith("FORBIDDEN:"))
    ) {
      notFound();
    }
    throw err;
  }

  if (detail.cycle.cycleType === "monthly") {
    let nextAssignmentId: string | null = null;
    let nextAssignmentLabel: string | null = null;
    if (detail.permissions.canEditManager) {
      try {
        const nextEditable =
          await repo.findNextEditableMonthlyAssignmentForUser(
            session,
            detail.cycle.id,
            id,
            detail.cycle
          );
        if (nextEditable) {
          nextAssignmentId = nextEditable.id;
          nextAssignmentLabel = nextEditable.label;
        }
      } catch {
        // Không chặn trang nếu không tìm được phiếu kế tiếp
      }
    }

    return (
      <MonthlyEvaluateClient
        initialDetail={detail}
        backHref="/admin/assessments"
        nextAssignmentId={nextAssignmentId}
        nextAssignmentLabel={nextAssignmentLabel}
      />
    );
  }

  const defaultMode = detail.permissions.canEditManager
    ? "manager"
    : detail.permissions.canEditTrainer
      ? "trainer"
      : detail.permissions.canEditSelf
        ? "self"
        : "readonly";

  return (
    <AssessmentEvaluateClient
      initialDetail={detail}
      backHref="/admin/assessments"
      defaultMode={defaultMode}
    />
  );
}
