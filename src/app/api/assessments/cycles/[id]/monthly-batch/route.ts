import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const ScoreValueSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.null(),
]);

const MonthlyBatchSchema = z.object({
  submit: z.boolean().default(true),
  items: z
    .array(
      z.object({
        assignmentId: z.string().min(1),
        groupScores: z.record(z.string(), ScoreValueSchema),
        bonusAwarded: z.boolean(),
        bonusNote: z.string().max(500).nullable().optional(),
        generalComment: z.string().max(1500).nullable().optional(),
      })
    )
    .min(1, "Chưa có dòng nào để lưu")
    .max(500),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = MonthlyBatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu chấm nhanh hàng loạt không hợp lệ",
        },
        { status: 400 }
      );
    }
    const result = await getAssessmentRepository().batchSaveMonthlyEvaluationsForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: result });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
