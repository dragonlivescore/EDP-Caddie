import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const CarryForwardSchema = z.object({
  teamId: z.string().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = CarryForwardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tham số không hợp lệ." },
        { status: 400 }
      );
    }

    const result = await getAssessmentRepository().carryForwardMonthlyScoresForUser(
      session,
      id,
      { teamId: parsed.data.teamId }
    );
    return NextResponse.json({ data: result });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
