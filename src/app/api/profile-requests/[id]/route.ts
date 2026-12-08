import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const ReviewProfileChangeSchema = z.object({
  action: z.enum(["approve", "reject"]),
  reviewNote: z.string().max(400).nullable().optional(),
});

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
    const parsed = ReviewProfileChangeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu phê duyệt không hợp lệ",
        },
        { status: 400 }
      );
    }

    const updated =
      await getDataRepository().reviewProfileChangeRequestForUser(
        session,
        id,
        parsed.data
      );
    return NextResponse.json({ data: updated });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể xử lý yêu cầu";
    const status = msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
