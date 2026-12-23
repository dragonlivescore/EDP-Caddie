import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { id } = await context.params;
    const data = await getAssessmentRepository().getCalibrationOverviewForUser(
      session,
      id
    );
    return NextResponse.json({ data });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
