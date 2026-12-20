import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getIdpRepository } from "@/lib/idp/provider";

const CreateCourseSchema = z.object({
  code: z.string().min(2, "Mã khóa học tối thiểu 2 ký tự").max(40),
  title: z.string().min(4, "Tên khóa học tối thiểu 4 ký tự").max(200),
  description: z.string().max(1000).optional(),
  competencyGroupCode: z.enum(["A", "B", "C", "E"]),
  linkedMilestone: z
    .enum([
      "M1_ORIENTATION",
      "M2_GOLF_BASICS",
      "M3_CART_SAFETY",
      "M4_FIELD_PRACTICE",
    ])
    .nullable()
    .optional(),
  trainingContentItems: z
    .array(
      z.object({
        code: z.string().min(1).max(32),
        groupCode: z.enum(["A", "B", "C", "E"]),
        label: z.string().min(2).max(200),
      })
    )
    .max(50)
    .optional(),
  targetAudiences: z.array(z.string().min(1).max(80)).max(20).optional(),
  deliveryMethod: z.enum(["classroom", "on_field", "blended"]).optional(),
  durationHours: z.coerce.number().min(0.5).max(200),
  passScore: z.coerce.number().min(1).max(100).optional(),
  isMandatoryOnboarding: z.boolean().optional(),
});

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const data = await getIdpRepository().listCoursesAndEnrollmentsForUser(
    session,
    {
      groupCode: searchParams.get("groupCode") || undefined,
      employeeId: searchParams.get("employeeId") || undefined,
    }
  );
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = CreateCourseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin khóa học không hợp lệ" },
        { status: 400 }
      );
    }
    const created = await getIdpRepository().createCourseForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể tạo khóa học";
    const status = msg.includes("Chỉ ") || msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
