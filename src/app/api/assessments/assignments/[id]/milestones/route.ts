import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const UpdateMilestonesSchema = z.object({
  unlockedMilestones: z
    .array(
      z.enum([
        "M1_ORIENTATION",
        "M2_GOLF_BASICS",
        "M3_CART_SAFETY",
        "M4_FIELD_PRACTICE",
      ])
    )
    .min(1),
  note: z.string().max(400).nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateMilestonesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu mở khóa không hợp lệ" },
        { status: 400 }
      );
    }
    const updated = await getAssessmentRepository().updateAssignmentMilestonesForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
