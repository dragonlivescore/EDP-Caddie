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
  } catch {
    notFound();
  }

  if (detail.cycle.cycleType === "monthly") {
    let nextAssignmentId: string | null = null;
    let nextAssignmentLabel: string | null = null;
    if (detail.permissions.canEditManager) {
      try {
        const siblings = await repo.listAssignmentsForCycle(
          session,
          detail.cycle.id
        );
        const editableSiblings = siblings.filter((s) => s.canEditManager);
        const currentIdx = editableSiblings.findIndex((s) => s.id === id);
        const afterCurrent =
          currentIdx >= 0 ? editableSiblings.slice(currentIdx + 1) : editableSiblings;
        const nextUnscored =
          afterCurrent.find((s) => s.status !== "manager_submitted") ??
          editableSiblings.find(
            (s) => s.id !== id && s.status !== "manager_submitted"
          ) ??
          afterCurrent[0] ??
          null;
        if (nextUnscored && nextUnscored.id !== id) {
          nextAssignmentId = nextUnscored.id;
          nextAssignmentLabel = `${nextUnscored.cdCode ? `CD ${nextUnscored.cdCode} — ` : ""}${nextUnscored.employeeName}`;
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
