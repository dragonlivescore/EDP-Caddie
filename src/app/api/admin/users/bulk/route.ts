import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { runBulkAccountAction } from "@/lib/data/account-admin-service";

const BulkActionSchema = z.object({
  action: z.enum(["lock", "unlock", "reset_password"]),
  userIds: z
    .array(z.string().trim().min(1))
    .min(1, "Vui lòng chọn ít nhất 1 tài khoản.")
    .max(250, "Tối đa 200 tài khoản mỗi lần thao tác."),
  reason: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập lý do thao tác (tối thiểu 3 ký tự).")
    .max(300),
  mustChangePassword: z.boolean().optional(),
});

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
    }
    const parsed = BulkActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }
    const result = await runBulkAccountAction(auth.session, parsed.data);
    return NextResponse.json(
      { data: result },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Thao tác hàng loạt thất bại.";
    const status = msg.startsWith("FORBIDDEN")
      ? 403
      : msg.includes("SUPABASE_SERVICE_ROLE_KEY")
        ? 500
        : 400;
    return NextResponse.json(
      { error: msg.replace(/^FORBIDDEN:\s*/, "") },
      { status }
    );
  }
}
