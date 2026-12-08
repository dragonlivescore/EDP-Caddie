import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getIdpRepository } from "@/lib/idp/provider";

const EnrollmentSchema = z.object({
  courseId: z.string().min(1, "Vui lòng chọn khóa học"),
  employeeId: z.string().min(1, "Vui lòng chọn CD"),
  preTestScore: z.coerce.number().min(0).max(100).nullable().optional(),
  postTestScore: z.coerce.number().min(0).max(100).nullable().optional(),
  status: z.enum(["enrolled", "in_progress", "completed", "failed"]).optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = EnrollmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu kiểm tra không hợp lệ" },
        { status: 400 }
      );
    }
    const result = await getIdpRepository().recordCourseEnrollmentForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: result }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể ghi nhận kết quả đào tạo";
    const status = msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
