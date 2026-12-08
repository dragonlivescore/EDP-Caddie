import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const UnlockCycleSchema = z.object({
  reason: z
    .string()
    .min(20, "Lý do mở khóa kỳ đánh giá bắt buộc tối thiểu 20 ký tự")
    .max(500),
  targetStatus: z.enum(["published", "calibration"]).optional(),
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
    const parsed = UnlockCycleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Lý do mở khóa không hợp lệ" },
        { status: 400 }
      );
    }
    const updated = await getAssessmentRepository().unlockCycleForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
