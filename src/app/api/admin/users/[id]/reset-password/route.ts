import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { resetUserPasswordForAdmin } from "@/lib/data/account-admin-service";

const ResetPasswordSchema = z.object({
  passwordMode: z.enum(["random", "manual"]).default("random"),
  newPassword: z.string().optional(),
  mustChangePassword: z.boolean().optional(),
  reason: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập lý do reset mật khẩu (tối thiểu 3 ký tự).")
    .max(300),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;

  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: "Thiếu mã tài khoản." }, { status: 400 });
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
    }
    const parsed = ResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const handover = await resetUserPasswordForAdmin(
      auth.session,
      id,
      parsed.data
    );
    return NextResponse.json(
      { data: handover },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Reset mật khẩu thất bại.";
    const status = msg.startsWith("FORBIDDEN")
      ? 403
      : msg.startsWith("NOT_FOUND") || msg.includes("Không tìm thấy")
        ? 404
        : msg.includes("SUPABASE_SERVICE_ROLE_KEY")
          ? 500
          : 400;
    return NextResponse.json(
      { error: msg.replace(/^(FORBIDDEN|NOT_FOUND|CONFLICT):\s*/, "") },
      { status }
    );
  }
}
