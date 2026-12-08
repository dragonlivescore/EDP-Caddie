import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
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

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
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
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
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
