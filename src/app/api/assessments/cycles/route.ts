import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const CreateCycleSchema = z.object({
  code: z.string().min(3, "Vui lòng nhập mã kỳ đánh giá").max(40),
  name: z.string().min(5, "Vui lòng nhập tên kỳ đánh giá").max(200),
  cycleType: z.enum(["periodic", "new_caddie_onboarding"]).optional(),
  periodType: z.enum(["quarterly", "semi_annual", "annual"]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  selfReviewDeadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  managerReviewDeadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  frameworkId: z.string().optional(),
  initialStatus: z.enum(["draft", "open", "self_review", "manager_review"]).optional(),
  teamIds: z.array(z.string()).optional(),
  employeeIds: z.array(z.string()).optional(),
});

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const data = await getAssessmentRepository().listCyclesForUser(session);
    return NextResponse.json({ data });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = CreateCycleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin kỳ đánh giá không hợp lệ" },
        { status: 400 }
      );
    }
    const created = await getAssessmentRepository().createCycleForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
