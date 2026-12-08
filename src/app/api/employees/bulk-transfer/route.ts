import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const BulkTransferSchema = z.object({
  employeeIds: z.array(z.string().min(1)).min(1).max(200),
  targetTeamId: z.string().min(1),
  reason: z.string().trim().min(3).max(300),
});

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = BulkTransferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu chuyển tổ hàng loạt không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const result = await getDataRepository().bulkTransferEmployeesForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Chuyển tổ thất bại";
    const status = msg.includes("không có quyền") || msg === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
