import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getCalibrationOverviewForUser } from "@/lib/assessments/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const data = getCalibrationOverviewForUser(session, id);
    return NextResponse.json({ data });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
