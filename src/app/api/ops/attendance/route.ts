import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const RecordAttendanceSchema = z.object({
  employeeId: z.string().min(1, "Vui lòng chọn CD"),
  markType: z.enum([
    "leave",
    "shift_swap",
    "caddie_change_guest",
    "caddie_change_self",
  ]),
  markDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày đánh dấu không hợp lệ (YYYY-MM-DD)"),
  swapPartnerEmployeeId: z.string().nullable().optional(),
  note: z.string().max(300).nullable().optional(),
  clientRequestId: z.string().trim().min(4).max(100).nullable().optional(),
});

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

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
    const isForbidden =
      msg.startsWith("FORBIDDEN") || msg.includes("không có quyền");
    const isTransientServer =
      msg.startsWith("Lỗi đọc dữ liệu") ||
      msg.startsWith("Lỗi ghi dữ liệu") ||
      msg.startsWith("Lỗi cập nhật") ||
      msg.includes("Chưa xác thực phiên Supabase") ||
      msg.includes("fetch failed") ||
      msg.includes("ECONNREFUSED") ||
      msg.includes("timeout");
    const status = isForbidden ? 403 : isTransientServer ? 503 : 400;
    return NextResponse.json(
      {
        error: isTransientServer
          ? "Hệ thống dữ liệu đang bận, vui lòng thử lại sau giây lát."
          : msg.replace(/^FORBIDDEN:\s*/, ""),
      },
      { status }
    );
  }
}
