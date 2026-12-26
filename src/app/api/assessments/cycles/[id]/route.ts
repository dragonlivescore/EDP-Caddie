import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const UpdateCycleStatusSchema = z.object({
  status: z.enum([
    "draft",
    "open",
    "self_review",
    "manager_review",
    "calibration",
    "pending_gom_approval",
    "published",
    "locked",
  ]),
  note: z.string().max(500).optional(),
});

const UpdateCycleDetailsSchema = z.object({
  code: z.string().trim().min(2, "Mã kỳ tối thiểu 2 ký tự").max(60).optional(),
  name: z.string().trim().min(3, "Tên kỳ tối thiểu 3 ký tự").max(200).optional(),
  periodType: z.enum(["monthly", "quarterly", "semi_annual", "annual"]).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày bắt đầu không hợp lệ").optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày kết thúc không hợp lệ").optional(),
  selfReviewDeadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Hạn tự đánh giá không hợp lệ")
    .nullable()
    .optional(),
  managerReviewDeadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Hạn quản lý chấm không hợp lệ")
    .nullable()
    .optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const repo = getAssessmentRepository();
    const cycles = await repo.listCyclesForUser(session);
    const cycle = cycles.find((c) => c.id === id);
    if (!cycle) {
      return NextResponse.json({ error: "Không tìm thấy kỳ đánh giá" }, { status: 404 });
    }
    const assignments = await repo.listAssignmentsForCycle(session, id, {
      teamId: searchParams.get("teamId") || undefined,
      status: searchParams.get("status") || undefined,
      search: searchParams.get("search") || undefined,
      onlyDiscrepancy: searchParams.get("onlyDiscrepancy") === "true",
    });
    return NextResponse.json({ data: { cycle, assignments } });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateCycleStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Trạng thái kỳ không hợp lệ" },
        { status: 400 }
      );
    }
    const updated = await getAssessmentRepository().updateCycleStatusForUser(
      session,
      id,
      parsed.data.status,
      parsed.data.note
    );
    return NextResponse.json({ data: updated });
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
    const parsed = UpdateCycleDetailsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin kỳ đánh giá không hợp lệ" },
        { status: 400 }
      );
    }
    const updated = await getAssessmentRepository().updateCycleDetailsForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { id } = await context.params;
    let reason: string | undefined;
    try {
      const body = (await request.json()) as { reason?: string };
      if (typeof body?.reason === "string") reason = body.reason;
    } catch {
      // Body là tùy chọn khi DELETE
    }
    const deleted = await getAssessmentRepository().deleteCycleForUser(
      session,
      id,
      reason
    );
    return NextResponse.json({ data: deleted });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
