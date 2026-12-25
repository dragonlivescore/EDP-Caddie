import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("revision_request"),
    note: z.string().min(10, "Vui lòng nhập lý do yêu cầu bổ sung (tối thiểu 10 ký tự)").max(600),
  }),
  z.object({
    action: z.literal("calibrate"),
    calibratedScore: z.coerce.number().min(1).max(5),
    rationale: z.string().min(15, "Lý do hiệu chỉnh tối thiểu 15 ký tự").max(600),
  }),
  z.object({
    action: z.literal("acknowledge"),
  }),
  z.object({
    action: z.literal("appeal"),
    reason: z.string().min(15, "Lý do xem xét lại tối thiểu 15 ký tự").max(600),
  }),
  z.object({
    action: z.literal("resolve_appeal"),
    appealId: z.string().min(1),
    decision: z.enum(["accepted", "rejected"]),
    resolutionNote: z.string().min(10).max(600),
    adjustedFinalScore: z.coerce.number().min(1).max(5).optional(),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thao tác không hợp lệ" },
        { status: 400 }
      );
    }

    const repo = getAssessmentRepository();
    const payload = parsed.data;
    if (payload.action === "revision_request") {
      const data = await repo.requestAssignmentRevisionForUser(
        session,
        id,
        payload.note
      );
      return NextResponse.json({ data });
    }
    if (payload.action === "calibrate") {
      const data = await repo.calibrateAssignmentForUser(session, id, {
        calibratedScore: payload.calibratedScore,
        rationale: payload.rationale,
      });
      return NextResponse.json({ data });
    }
    if (payload.action === "acknowledge" || payload.action === "appeal") {
      const data = await repo.acknowledgeOrAppealAssignmentForUser(
        session,
        id,
        {
          action: payload.action,
          reason: payload.action === "appeal" ? payload.reason : undefined,
        }
      );
      return NextResponse.json({ data });
    }
    const data = await repo.resolveAppealForUser(session, payload.appealId, {
      decision: payload.decision,
      resolutionNote: payload.resolutionNote,
      adjustedFinalScore: payload.adjustedFinalScore,
      expectedAssignmentId: id,
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
