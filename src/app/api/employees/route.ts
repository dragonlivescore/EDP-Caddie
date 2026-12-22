import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import type { CaddieGrade, ContractType, EmploymentStatus } from "@/types/domain";

const CreateEmployeeSchema = z.object({
  employeeCode: z.string().max(32).optional(),
  cdCode: z.string().max(16).nullable().optional(),
  fullName: z.string().min(2, "Họ tên không được để trống").max(150),
  hireDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày vào làm không hợp lệ (YYYY-MM-DD)"),
  teamId: z.string().nullable(),
  positionId: z.string().min(1, "Vui lòng chọn vị trí"),
  contractType: z.enum(["full_time", "part_time"]),
  contractEndDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày hết hạn HĐ không hợp lệ (YYYY-MM-DD)")
    .nullable()
    .optional(),
  contractLabel: z.string().max(120).nullable().optional(),
  caddieGrade: z.enum(["A", "B", "C"]).nullable(),
  employmentStatus: z.enum(["active", "probation", "on_leave", "resigned"]),
  educationLevel: z.string().nullable().optional(),
  languages: z
    .array(z.object({ code: z.string(), label: z.string(), level: z.string() }))
    .optional(),
  personalityTags: z.array(z.string()).optional(),
  isPublicListed: z.boolean().optional(),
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

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const data = await getDataRepository().listEmployeesForUser(session, {
    search: searchParams.get("search") || undefined,
    teamId: searchParams.get("teamId") || undefined,
    contractType:
      (searchParams.get("contractType") as ContractType | "all") || "all",
    caddieGrade:
      (searchParams.get("caddieGrade") as CaddieGrade | "all") || "all",
    status: (searchParams.get("status") as EmploymentStatus | "all") || "all",
    onlyCaddies: searchParams.get("onlyCaddies") === "true",
  });
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = CreateEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }
    if (!parsed.data.cdCode?.trim() && !parsed.data.employeeCode?.trim()) {
      return NextResponse.json(
        { error: "Vui lòng nhập Mã số CD (VD: 03, 78, 212) hoặc Mã NV." },
        { status: 400 }
      );
    }
    const created = await getDataRepository().createEmployeeForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể tạo hồ sơ";
    const status = msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
