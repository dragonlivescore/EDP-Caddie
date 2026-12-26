import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { hasPermission } from "@/lib/rbac/permissions";

const UpdateStatusSchema = z.object({
  violationStatus: z.enum([
    "pending",
    "resolved",
    "report_submitted",
    "report_missing",
  ]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!hasPermission(session, "ops_records:write")) {
    return NextResponse.json(
      { error: "Bạn không có quyền cập nhật trạng thái biên bản phạt." },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Trạng thái lỗi vi phạm không hợp lệ",
        },
        { status: 400 }
      );
    }

    const updated = await getDataRepository().updatePenaltyStatusForUser(
      session,
      id,
      parsed.data.violationStatus
    );
    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Không thể cập nhật trạng thái lỗi vi phạm";
    const status =
      msg.startsWith("FORBIDDEN") || msg.includes("không có quyền")
        ? 403
        : msg.includes("Không tìm thấy")
          ? 404
          : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
