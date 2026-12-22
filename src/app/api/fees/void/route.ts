import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getFeeRepository } from "@/lib/fees/provider";

const VoidFeeSchema = z.object({
  entryId: z.string().trim().min(1, "Thiếu mã lượt ký fee cần hủy"),
  reason: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập lý do hủy lượt ký (tối thiểu 3 ký tự)")
    .max(300),
});

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = VoidFeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu hủy lượt ký không hợp lệ",
        },
        { status: 400 }
      );
    }

    const updated = await getFeeRepository().voidFeeEntryForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể hủy lượt ký fee";
    const status =
      msg.startsWith("FORBIDDEN") || msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
