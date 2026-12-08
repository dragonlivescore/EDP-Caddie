import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const HistorySchema = z.object({
  eventType: z.enum([
    "achievement",
    "recognition",
    "training_completed",
    "assessment_completed",
    "manager_change",
    "position_change",
    "grade_change",
    "team_change",
    "contract_change",
    "status_change",
    "hire",
  ]),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày sự kiện không hợp lệ"),
  title: z.string().min(3, "Tiêu đề tối thiểu 3 ký tự").max(200),
  description: z.string().max(1000).optional(),
});

export async function POST(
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
    const parsed = HistorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu sự kiện không hợp lệ" },
        { status: 400 }
      );
    }
    const created = await getDataRepository().addEmployeeHistoryEventForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể thêm lịch sử";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("không có quyền") ? 403 : 400 }
    );
  }
}
