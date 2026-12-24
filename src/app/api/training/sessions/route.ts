import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getIdpRepository } from "@/lib/idp/provider";
import type { TrainingSessionStatus } from "@/types/domain";

const ContentItemSchema = z.object({
  code: z.string().min(1).max(32),
  groupCode: z.enum(["A", "B", "C", "E"]),
  label: z.string().min(2).max(200),
});

const CreateSessionSchema = z.object({
  courseId: z.string().min(1).nullable().optional(),
  title: z.string().min(3, "Tên buổi / đợt đào tạo tối thiểu 3 ký tự").max(200),
  sessionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày bắt đầu phải có định dạng YYYY-MM-DD"),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày kết thúc phải có định dạng YYYY-MM-DD")
    .nullable()
    .optional(),
  deliveryMethod: z.enum(["classroom", "on_field", "blended"]).optional(),
  competencyGroupCode: z.enum(["A", "B", "C", "E"]).optional(),
  linkedMilestone: z
    .enum([
      "M1_ORIENTATION",
      "M2_GOLF_BASICS",
      "M3_CART_SAFETY",
      "M4_FIELD_PRACTICE",
    ])
    .nullable()
    .optional(),
  contentItems: z.array(ContentItemSchema).max(50).optional(),
  employeeIds: z
    .array(z.string().min(1))
    .min(1, "Vui lòng chọn ít nhất 1 CD tham gia"),
  summaryNote: z.string().max(1000).nullable().optional(),
});

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const { searchParams } = new URL(request.url);
  const rawStatus = searchParams.get("status");
  const status: TrainingSessionStatus | undefined =
    rawStatus === "in_progress" ||
    rawStatus === "completed" ||
    rawStatus === "cancelled"
      ? rawStatus
      : undefined;

  const data = await getIdpRepository().listTrainingSessionsForUser(
    auth.session,
    {
      employeeId: searchParams.get("employeeId") || undefined,
      teamId: searchParams.get("teamId") || undefined,
      courseId: searchParams.get("courseId") || undefined,
      status,
      onlyNeedsFollowUp: searchParams.get("onlyNeedsFollowUp") === "true",
    }
  );
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  try {
    const body = await request.json();
    const parsed = CreateSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Thông tin buổi đào tạo không hợp lệ",
        },
        { status: 400 }
      );
    }
    const created = await getIdpRepository().createTrainingSessionForUser(
      auth.session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể mở buổi đào tạo";
    const status =
      msg.includes("Chỉ ") || msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
