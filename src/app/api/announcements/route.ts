import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getAnnouncementRepository } from "@/lib/announcements/provider";
import { canManageAnnouncements } from "@/lib/rbac/permissions";

const CreateAnnouncementSchema = z.object({
  title: z.string().trim().min(3, "Tiêu đề tối thiểu 3 ký tự").max(160),
  content: z.string().trim().min(3, "Nội dung tối thiểu 3 ký tự").max(2000),
  priority: z.enum(["normal", "important"]).optional(),
  isPinned: z.boolean().optional(),
  expiresAt: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const { searchParams } = new URL(request.url);
    const includeAll = searchParams.get("all") === "true";
    const repo = getAnnouncementRepository();
    const items =
      includeAll && canManageAnnouncements(session)
        ? await repo.listAllAnnouncementsForAdmin(session)
        : await repo.listActiveAnnouncements();

    return NextResponse.json({ data: items }, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể tải bảng tin nội bộ.";
    const status = msg.startsWith("FORBIDDEN") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!canManageAnnouncements(session)) {
    return NextResponse.json(
      {
        error:
          "FORBIDDEN: Chỉ GOM, Caddie Master hoặc Quản trị hệ thống mới được đăng thông báo.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = CreateAnnouncementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu thông báo không hợp lệ.",
        },
        { status: 400 }
      );
    }
    const created = await getAnnouncementRepository().createAnnouncementForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể đăng thông báo mới.";
    const status = msg.startsWith("FORBIDDEN") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
