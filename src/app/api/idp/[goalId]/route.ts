import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getIdpRepository } from "@/lib/idp/provider";

const PatchGoalSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    note: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal("assign_mentor"),
    mentorEmployeeId: z.string().nullable(),
    note: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal("update_progress"),
    status: z.enum(["draft", "in_progress", "completed", "cancelled"]).optional(),
    progressPercent: z.coerce.number().min(0).max(100).optional(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("mentor_checkin"),
    status: z.enum(["in_progress", "completed"]).optional(),
    progressPercent: z.coerce.number().min(0).max(100).optional(),
    note: z.string().min(3, "Vui lòng nhập nhận xét của Mentor").max(500),
  }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ goalId: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { goalId } = await context.params;
    const body = await request.json();
    const parsed = PatchGoalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ" },
        { status: 400 }
      );
    }

    const repo = getIdpRepository();
    if (parsed.data.action === "approve") {
      const updated = await repo.approveIdpGoalForUser(
        session,
        goalId,
        parsed.data.note
      );
      return NextResponse.json({ data: updated });
    }
    if (parsed.data.action === "assign_mentor") {
      const updated = await repo.assignMentorForGoal(
        session,
        goalId,
        parsed.data.mentorEmployeeId,
        parsed.data.note
      );
      return NextResponse.json({ data: updated });
    }

    const updated = await repo.updateIdpGoalProgressForUser(session, goalId, {
      status: parsed.data.status,
      progressPercent: parsed.data.progressPercent,
      actionType:
        parsed.data.action === "mentor_checkin"
          ? "mentor_checkin"
          : "status_change",
      note: parsed.data.note,
    });
    return NextResponse.json({ data: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể cập nhật IDP";
    const status =
      msg === "FORBIDDEN" ||
      msg.startsWith("FORBIDDEN:") ||
      msg.includes("không có quyền") ||
      msg.includes("Chỉ ")
        ? 403
        : 400;
    return NextResponse.json(
      { error: msg.replace(/^FORBIDDEN:\s*/, "") },
      { status }
    );
  }
}
