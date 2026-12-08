import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getIdpRepository } from "@/lib/idp/provider";

const PostIdpSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate_from_cycle"),
    cycleId: z.string().min(1, "Vui lòng chọn kỳ đánh giá"),
    gapThreshold: z.coerce.number().min(1).max(4).optional(),
  }),
  z.object({
    action: z.literal("create_goal"),
    employeeId: z.string().min(1, "Vui lòng chọn CD"),
    title: z.string().min(4, "Tiêu đề mục tiêu tối thiểu 4 ký tự").max(240),
    actionPlan: z.string().min(5, "Vui lòng nhập kế hoạch hành động").max(1000),
    groupCode: z.string().max(10).nullable().optional(),
    criteriaId: z.string().nullable().optional(),
    mentorEmployeeId: z.string().nullable().optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Hạn hoàn thành phải theo YYYY-MM-DD"),
    targetScore: z.coerce.number().min(1).max(5).optional(),
  }),
]);

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const data = await getIdpRepository().listIdpHubForUser(session, {
    teamId: searchParams.get("teamId") || undefined,
    status: searchParams.get("status") || undefined,
    onlyOverdue: searchParams.get("onlyOverdue") === "true",
    employeeId: searchParams.get("employeeId") || undefined,
    search: searchParams.get("search") || undefined,
  });
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = PostIdpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu IDP không hợp lệ" },
        { status: 400 }
      );
    }

    const repo = getIdpRepository();
    if (parsed.data.action === "generate_from_cycle") {
      const summary = await repo.generateGapBasedIdpsForCycle(
        session,
        parsed.data.cycleId,
        { gapThreshold: parsed.data.gapThreshold }
      );
      return NextResponse.json({ data: summary }, { status: 201 });
    }

    const created = await repo.createManualIdpGoalForUser(session, parsed.data);
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể xử lý IDP";
    const status =
      msg === "FORBIDDEN" || msg.includes("không có quyền") || msg.includes("Chỉ ")
        ? 403
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
