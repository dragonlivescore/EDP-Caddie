import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getFeeRepository } from "@/lib/fees/provider";

const SetPeriodStatusSchema = z.object({
  periodCode: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mã kỳ chốt không hợp lệ (YYYY-MM, tháng 01–12)"),
  status: z.enum(["open", "locked"]),
  reason: z.string().max(300).nullable().optional(),
});

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const body = await request.json();
    const parsed = SetPeriodStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu khóa/mở khóa kỳ fee không hợp lệ",
        },
        { status: 400 }
      );
    }

    const updated = await getFeeRepository().setFeePeriodStatusForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Không thể cập nhật trạng thái kỳ chốt fee";
    const status =
      msg.startsWith("FORBIDDEN") || msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
