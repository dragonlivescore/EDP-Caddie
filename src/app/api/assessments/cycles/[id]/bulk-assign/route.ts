import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { AssessmentValidationError } from "@/lib/assessments/repository";

const BulkAssignSchema = z.object({
  employeeIds: z.array(z.string().min(1)).max(300).optional(),
  assignAllEligible: z.boolean().optional(),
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
    const body = await request.json();
    const parsed = BulkAssignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Danh sách nhân sự gán kỳ đánh giá không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const ids = parsed.data.assignAllEligible ? [] : (parsed.data.employeeIds ?? []);
    if (!parsed.data.assignAllEligible && ids.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn danh sách nhân sự hoặc bật phân công tự động toàn bộ." },
        { status: 400 }
      );
    }
    const result =
      await getAssessmentRepository().bulkAssignEmployeesToCycleForUser(
        session,
        id,
        ids
      );
    return NextResponse.json({ data: result });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gán kỳ đánh giá hàng loạt thất bại";
    if (msg === "FORBIDDEN" || msg.startsWith("FORBIDDEN:")) {
      return NextResponse.json(
        { error: "Bạn không có quyền gán nhân sự vào kỳ đánh giá này." },
        { status: 403 }
      );
    }
    const status = err instanceof AssessmentValidationError ? 400 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
