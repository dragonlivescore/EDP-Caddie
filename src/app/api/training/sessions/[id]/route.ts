import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getIdpRepository } from "@/lib/idp/provider";

const PatchSessionSchema = z.object({
  action: z.literal("add_participants"),
  employeeIds: z
    .array(z.string().min(1))
    .min(1, "Vui lòng chọn ít nhất 1 CD để bổ sung"),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = PatchSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Yêu cầu cập nhật không hợp lệ",
        },
        { status: 400 }
      );
    }
    const updated = await getIdpRepository().addParticipantsToSessionForUser(
      auth.session,
      id,
      parsed.data.employeeIds
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể cập nhật buổi đào tạo";
    const status =
      msg.includes("Chỉ ") || msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
