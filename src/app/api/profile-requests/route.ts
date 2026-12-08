import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import type { ProfileChangeRequestStatus } from "@/types/domain";

const SubmitProfileChangeSchema = z.object({
  requestedFields: z.object({
    phone: z.string().max(40).nullable().optional(),
    personalEmail: z
      .string()
      .max(120)
      .refine(
        (val) => !val || val.trim() === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim()),
        "Email cá nhân không hợp lệ"
      )
      .nullable()
      .optional(),
    address: z.string().max(300).nullable().optional(),
    emergencyContactName: z.string().max(120).nullable().optional(),
    emergencyContactPhone: z.string().max(40).nullable().optional(),
    educationLevel: z.string().max(120).nullable().optional(),
    personalityTags: z.array(z.string().max(40)).max(8).nullable().optional(),
  }),
  note: z.string().max(400).nullable().optional(),
});

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const status: ProfileChangeRequestStatus | "all" | undefined =
      statusParam === "pending" ||
      statusParam === "approved" ||
      statusParam === "rejected" ||
      statusParam === "all"
        ? statusParam
        : undefined;
    const employeeId = searchParams.get("employeeId") || undefined;

    const data = await getDataRepository().listProfileChangeRequestsForUser(
      session,
      { status, employeeId }
    );
    return NextResponse.json({ data });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể tải danh sách yêu cầu";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = SubmitProfileChangeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu yêu cầu cập nhật không hợp lệ",
        },
        { status: 400 }
      );
    }

    const created = await getDataRepository().submitProfileChangeRequestForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể gửi yêu cầu cập nhật";
    const status = msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
