import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const RecordAttendanceSchema = z.object({
  employeeId: z.string().min(1, "Vui lòng chọn CD"),
  markType: z.enum(["leave", "shift_swap"]),
  markDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày đánh dấu không hợp lệ (YYYY-MM-DD)"),
  swapPartnerEmployeeId: z.string().nullable().optional(),
  note: z.string().max(300).nullable().optional(),
  clientRequestId: z.string().trim().min(4).max(100).nullable().optional(),
});

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = RecordAttendanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu đánh dấu không hợp lệ" },
        { status: 400 }
      );
    }

    const created = await getDataRepository().recordAttendanceMarkForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể đánh dấu";
    const status = msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
