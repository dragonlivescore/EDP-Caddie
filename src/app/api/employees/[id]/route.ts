import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";

const UpdateEmployeeSchema = z.object({
  employeeCode: z.string().min(2).max(32).optional(),
  cdCode: z.string().max(16).nullable().optional(),
  fullName: z.string().min(2).max(150).optional(),
  hireDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  teamId: z.string().nullable().optional(),
  positionId: z.string().optional(),
  contractType: z.enum(["full_time", "part_time"]).optional(),
  contractEndDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày hết hạn HĐ không hợp lệ (YYYY-MM-DD)")
    .nullable()
    .optional(),
  contractLabel: z.string().max(120).nullable().optional(),
  avatarUrl: z.string().max(2000).nullable().optional(),
  caddieGrade: z.enum(["A", "B", "C"]).nullable().optional(),
  employmentStatus: z
    .enum(["active", "probation", "on_leave", "resigned"])
    .optional(),
  educationLevel: z.string().nullable().optional(),
  languages: z
    .array(z.object({ code: z.string(), label: z.string(), level: z.string() }))
    .optional(),
  personalityTags: z.array(z.string()).optional(),
  isPublicListed: z.boolean().optional(),
  changeReason: z.string().max(300).optional(),
  privateDetails: z
    .object({
      dateOfBirth: z.string().nullable().optional(),
      gender: z.string().nullable().optional(),
      phone: z.string().nullable().optional(),
      personalEmail: z.string().nullable().optional(),
      nationalIdMasked: z.string().nullable().optional(),
      address: z.string().nullable().optional(),
      emergencyContactName: z.string().nullable().optional(),
      emergencyContactPhone: z.string().nullable().optional(),
      adminNotes: z.string().nullable().optional(),
    })
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  const { id } = await context.params;
  const detail = await getDataRepository().getEmployeeDetailForUser(session, id);
  if (!detail) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ hoặc bạn không có quyền xem nhân sự này." },
      { status: 404 }
    );
  }
  return NextResponse.json({ data: detail });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ",
        },
        { status: 400 }
      );
    }
    const { changeReason, ...rest } = parsed.data;
    const updated = await getDataRepository().updateEmployeeForUser(
      session,
      id,
      rest,
      changeReason
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Cập nhật thất bại";
    const status =
      msg.startsWith("FORBIDDEN") || msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json(
      { error: msg.replace(/^FORBIDDEN:\s*/, "") },
      { status }
    );
  }
}
