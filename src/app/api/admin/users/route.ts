import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const UpdateUserSchema = z.object({
  userId: z.string().min(1),
  roles: z
    .array(
      z.enum([
        "gom",
        "caddy_master",
        "caddy_supervisor",
        "caddy_assistant",
        "caddy_trainer",
        "department_secretary",
        "system_admin",
        "caddy_employee",
      ])
    )
    .min(1)
    .optional(),
  scopedTeamIds: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
  reason: z.string().max(300).optional(),
});

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const users = await getDataRepository().listUsersForAdmin(session);
    return NextResponse.json({ data: users });
  } catch {
    return NextResponse.json(
      { error: "Không có quyền truy cập" },
      { status: 403 }
    );
  }
}

export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = UpdateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }
    const { userId, reason, ...rest } = parsed.data;
    const updated = await getDataRepository().updateUserAccountForAdmin(
      session,
      userId,
      rest,
      reason
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Cập nhật thất bại";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("System Admin") ? 403 : 400 }
    );
  }
}
