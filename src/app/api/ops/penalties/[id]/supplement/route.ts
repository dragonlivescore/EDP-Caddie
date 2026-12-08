import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const SupplementSchema = z.object({
  supplementMode: z.enum(["days", "custom"]),
  additionalPenaltyDays: z.coerce.number().min(0).max(365).optional(),
  customHandling: z.string().max(400).nullable().optional(),
  reason: z
    .string()
    .min(10, "Vui lòng nhập lý do bổ sung xử lý phạt (tối thiểu 10 ký tự)")
    .max(500),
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
    const parsed = SupplementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu bổ sung không hợp lệ" },
        { status: 400 }
      );
    }

    const updated = await getDataRepository().addPenaltySupplementForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: updated }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể bổ sung xử lý phạt";
    const status = msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
