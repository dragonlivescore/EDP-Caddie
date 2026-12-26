import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const SaveEvaluationSchema = z.object({
  responderType: z.enum(["self", "manager", "trainer"]),
  submit: z.boolean(),
  responses: z.array(
    z.object({
      criteriaId: z.string().min(1),
      score: z
        .union([
          z.literal(1),
          z.literal(2),
          z.literal(3),
          z.literal(4),
          z.literal(5),
          z.null(),
        ]),
      isNa: z.boolean(),
      comment: z.string().max(1500),
    })
  ),
  evidence: z
    .array(
      z.object({
        criteriaId: z.string().min(1),
        evidenceType: z.enum([
          "observation",
          "ops_record",
          "training_record",
          "incident_report",
          "peer_note",
        ]),
        title: z.string().min(3).max(200),
        description: z.string().max(500).nullable().optional(),
        referenceUrl: z.string().max(500).nullable().optional(),
      })
    )
    .optional(),
  bonusAwarded: z.boolean().optional(),
  bonusNote: z.string().max(500).nullable().optional(),
  generalComment: z.string().max(1500).nullable().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { id } = await context.params;
    const data = await getAssessmentRepository().getAssignmentDetailForUser(
      session,
      id
    );
    return NextResponse.json({ data });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}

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
    const parsed = SaveEvaluationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu phiếu đánh giá không hợp lệ" },
        { status: 400 }
      );
    }
    const updated = await getAssessmentRepository().saveAssignmentEvaluationForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
