import { notFound, redirect } from "next/navigation";
import { requirePermissionSession } from "@/lib/auth/session";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { AssessmentEvaluateClient } from "@/components/admin/AssessmentEvaluateClient";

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
  try {
    detail = await getAssessmentRepository().getAssignmentDetailForUser(
      session,
      id
    );
  } catch {
    notFound();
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
