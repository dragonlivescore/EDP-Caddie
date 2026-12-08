import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getIdpRepository } from "@/lib/idp/provider";

const EnsureOnboardingSchema = z.object({
  employeeId: z.string().min(1, "Vui lòng chọn CD"),
});

const PatchOnboardingSchema = z.object({
  itemId: z.string().min(1),
  status: z.enum(["pending", "in_progress", "completed"]),
  note: z.string().max(400).optional(),
});

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const data = await getIdpRepository().listOnboardingChecklistsForUser(
    session,
    {
      teamId: searchParams.get("teamId") || undefined,
      employeeId: searchParams.get("employeeId") || undefined,
    }
  );
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = EnsureOnboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thiếu mã nhân sự" },
        { status: 400 }
      );
    }
    const data = await getIdpRepository().ensureOnboardingChecklistForEmployee(
      session,
      parsed.data.employeeId
    );
    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể khởi tạo Onboarding";
    const status = msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = PatchOnboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }
    const data = await getIdpRepository().updateOnboardingItemStatusForUser(
      session,
      parsed.data.itemId,
      parsed.data.status,
      parsed.data.note
    );
    return NextResponse.json({ data });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể cập nhật Onboarding";
    const status = msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
