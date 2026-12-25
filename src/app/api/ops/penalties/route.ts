import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const RecordPenaltySchema = z.object({
  employeeId: z.string().min(1, "Vui lòng chọn CD"),
  incidentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày mắc lỗi không hợp lệ (YYYY-MM-DD)"),
  violationContent: z
    .string()
    .min(3, "Vui lòng nhập nội dung lỗi (tối thiểu 3 ký tự)")
    .max(500),
  penaltyMode: z.enum(["days", "custom"]).optional(),
  penaltyDays: z.coerce
    .number()
    .min(0, "Số ngày bị phạt không được âm")
    .max(365, "Số ngày bị phạt tối đa 365 ngày")
    .optional(),
  customHandling: z.string().max(400).nullable().optional(),
  violationStatus: z
    .enum(["pending", "resolved", "report_submitted", "report_missing"])
    .optional(),
  notes: z.string().max(400).nullable().optional(),
  clientRequestId: z.string().trim().min(4).max(100).nullable().optional(),
});

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const body = await request.json();
    const parsed = RecordPenaltySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu phạt không hợp lệ" },
        { status: 400 }
      );
    }

    const created = await getDataRepository().recordPenaltyForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể ghi nhận phạt";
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
