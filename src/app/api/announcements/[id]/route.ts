import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getAnnouncementRepository } from "@/lib/announcements/provider";
import { canManageAnnouncements } from "@/lib/rbac/permissions";

const UpdateAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  content: z.string().trim().min(3).max(2000).optional(),
  priority: z.enum(["normal", "important"]).optional(),
  isPinned: z.boolean().optional(),
  expiresAt: z.string().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!canManageAnnouncements(session)) {
    return NextResponse.json(
      {
        error:
          "FORBIDDEN: Chỉ GOM, Caddie Master hoặc Quản trị hệ thống mới được cập nhật thông báo.",
      },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateAnnouncementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu cập nhật thông báo không hợp lệ.",
        },
        { status: 400 }
      );
    }
    const updated = await getAnnouncementRepository().updateAnnouncementForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể cập nhật thông báo.";
    const status = msg.startsWith("FORBIDDEN")
      ? 403
      : msg.includes("Không tìm thấy")
        ? 404
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!canManageAnnouncements(session)) {
    return NextResponse.json(
      {
        error:
          "FORBIDDEN: Chỉ GOM, Caddie Master hoặc Quản trị hệ thống mới được xóa thông báo.",
      },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    await getAnnouncementRepository().deleteAnnouncementForUser(session, id);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể xóa thông báo.";
    const status = msg.startsWith("FORBIDDEN")
      ? 403
      : msg.includes("Không tìm thấy")
        ? 404
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
