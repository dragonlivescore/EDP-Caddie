import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import {
  createSingleUserAccount,
  updateUserProfileForAdmin,
} from "@/lib/data/account-admin-service";
import { getDataRepository } from "@/lib/data/provider";
import { canManageUserAccounts } from "@/lib/rbac/permissions";

const RoleEnum = z.enum([
  "gom",
  "caddy_master",
  "caddy_supervisor",
  "caddy_assistant",
  "caddy_trainer",
  "department_secretary",
  "system_admin",
  "caddy_employee",
]);

const CreateUserSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ."),
  fullName: z.string().trim().min(2, "Họ và tên tối thiểu 2 ký tự.").max(150),
  roles: z.array(RoleEnum).min(1, "Chọn ít nhất 1 vai trò."),
  scopedTeamIds: z.array(z.string().trim().min(1)).optional(),
  employeeId: z.string().trim().nullable().optional(),
  passwordMode: z.enum(["random", "manual"]).default("random"),
  manualPassword: z.string().optional(),
  mustChangePassword: z.boolean().optional(),
  isActive: z.boolean().optional(),
  reason: z.string().max(300).optional(),
});

const UpdateUserSchema = z.object({
  userId: z.string().trim().min(1),
  roles: z.array(RoleEnum).min(1).optional(),
  scopedTeamIds: z.array(z.string().trim().min(1)).optional(),
  isActive: z.boolean().optional(),
  fullName: z.string().trim().min(2, "Họ và tên tối thiểu 2 ký tự.").max(150).optional(),
  employeeId: z.string().trim().nullable().optional(),
  reason: z.string().max(300).optional(),
});

function errorStatusFor(msg: string): number {
  if (msg.startsWith("FORBIDDEN") || msg === "FORBIDDEN") return 403;
  if (msg.startsWith("NOT_FOUND") || msg.includes("Không tìm thấy")) return 404;
  if (msg.startsWith("CONFLICT")) return 409;
  if (msg.includes("SUPABASE_SERVICE_ROLE_KEY") || msg.startsWith("Lỗi ")) return 500;
  return 400;
}

function cleanErrorMessage(msg: string): string {
  if (msg === "FORBIDDEN") return "Không có quyền thực hiện thao tác này.";
  return msg.replace(/^(FORBIDDEN|NOT_FOUND|CONFLICT):\s*/, "");
}

export async function GET() {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  try {
    const users = await getDataRepository().listUsersForAdmin(auth.session);
    return NextResponse.json({ data: users });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể tải danh sách tài khoản";
    if (msg.startsWith("FORBIDDEN") || msg === "FORBIDDEN") {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
    }
    const parsed = CreateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }
    const created = await createSingleUserAccount(auth.session, parsed.data);
    return NextResponse.json(
      { data: created },
      { status: 201, headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Tạo tài khoản thất bại";
    return NextResponse.json(
      { error: cleanErrorMessage(msg) },
      { status: errorStatusFor(msg) }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
    }
    const parsed = UpdateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }
    const { userId, reason, fullName, employeeId, roles, scopedTeamIds, isActive } =
      parsed.data;

    // Validate quyền trước khi ghi bất kỳ thay đổi nào (tránh cập nhật roles rồi mới 403 ở profile)
    const wantsRoleMutation =
      roles !== undefined || scopedTeamIds !== undefined || isActive !== undefined;
    const wantsProfileMutation =
      fullName !== undefined || employeeId !== undefined;

    if (!wantsRoleMutation && !wantsProfileMutation) {
      return NextResponse.json(
        { error: "Không có trường dữ liệu nào cần cập nhật." },
        { status: 400 }
      );
    }

    if (wantsProfileMutation && !canManageUserAccounts(auth.session)) {
      return NextResponse.json(
        {
          error:
            "Chỉ System Admin hoặc Caddie Master mới có quyền sửa thông tin tài khoản.",
        },
        { status: 403 }
      );
    }

    let updated = null;

    if (wantsRoleMutation) {
      updated = await getDataRepository().updateUserAccountForAdmin(
        auth.session,
        userId,
        { roles, scopedTeamIds, isActive },
        reason
      );
    }

    if (wantsProfileMutation) {
      updated = await updateUserProfileForAdmin(auth.session, userId, {
        fullName,
        employeeId,
        reason,
      });
    }

    return NextResponse.json({ data: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Cập nhật thất bại";
    return NextResponse.json(
      { error: cleanErrorMessage(msg) },
      { status: errorStatusFor(msg) }
    );
  }
}
