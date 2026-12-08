import { NextResponse } from "next/server";
import { z } from "zod";
import {
  checkLoginRateLimit,
  clearLoginFailureOnSuccess,
  extractClientIp,
  recordLoginFailure,
} from "@/lib/auth/login-rate-limit";
import { validateProductionAuthConfig } from "@/lib/auth/runtime-guard";
import {
  SANDBOX_SESSION_COOKIE,
  signSessionToken,
} from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { authenticateSandboxUser } from "@/lib/data/repository";
import { getPrimaryRole, ROLE_META } from "@/lib/rbac/permissions";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const LoginSchema = z.object({
  // Hỗ trợ đăng nhập bằng Mã số CD (VD: 01, 03, 78, 212) hoặc Email
  identifier: z.string().min(1, "Vui lòng nhập Mã số CD hoặc Email").optional(),
  email: z.string().optional(),
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

export async function POST(request: Request) {
  try {
    const prodGuard = validateProductionAuthConfig();
    if (!prodGuard.ok) {
      return NextResponse.json(
        {
          error:
            "Cấu hình bảo mật production chưa đầy đủ. Đã chặn đăng nhập chế độ Sandbox.",
          code: "PRODUCTION_CONFIG_INVALID",
          details: prodGuard.reasons,
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu đăng nhập không hợp lệ",
        },
        { status: 400 }
      );
    }

    const identifier = (parsed.data.identifier || parsed.data.email || "").trim();
    const { password } = parsed.data;

    if (!identifier) {
      return NextResponse.json(
        { error: "Vui lòng nhập Mã số CD hoặc Email tài khoản." },
        { status: 400 }
      );
    }

    const clientIp = extractClientIp(request);
    const rate = checkLoginRateLimit({ clientIp, identifier });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
          code: "RATE_LIMITED",
          retryAfterSec: rate.retryAfterSec,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        }
      );
    }

    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json(
          { error: "Lỗi cấu hình Supabase" },
          { status: 500 }
        );
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: identifier,
        password,
      });
      if (error || !data.user) {
        recordLoginFailure({ clientIp, identifier });
        return NextResponse.json(
          { error: "Thông tin đăng nhập hoặc mật khẩu không chính xác." },
          { status: 401 }
        );
      }
      clearLoginFailureOnSuccess({ clientIp, identifier });
      return NextResponse.json({ ok: true, redirectTo: "/admin" });
    }

    const account = authenticateSandboxUser(identifier, password);
    if (!account) {
      recordLoginFailure({ clientIp, identifier });
      return NextResponse.json(
        {
          error:
            "Mã số CD / Email hoặc mật khẩu không đúng (Mật khẩu mẫu Sandbox: Demo@123).",
        },
        { status: 401 }
      );
    }

    clearLoginFailureOnSuccess({ clientIp, identifier });

    const primaryRole = getPrimaryRole(account.roles);
    const redirectTo = ROLE_META[primaryRole].defaultPath;

    await getDataRepository().appendAuditLog({
      actor: {
        id: account.id,
        email: account.email,
        fullName: account.fullName,
        roles: account.roles,
        primaryRole,
        scopedTeamIds: account.scopedTeamIds,
        employeeId: account.employeeId,
        mode: "sandbox",
      },
      action: "LOGIN",
      entityType: "auth",
      entityId: account.id,
      reason: `Đăng nhập cổng ${redirectTo} với vai trò ${ROLE_META[primaryRole].label}`,
    });

    const token = signSessionToken(account.id);
    const response = NextResponse.json({
      ok: true,
      redirectTo,
      user: {
        id: account.id,
        email: account.email,
        fullName: account.fullName,
        roles: account.roles,
        primaryRole,
      },
    });

    response.cookies.set(SANDBOX_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Đăng nhập thất bại" },
      { status: 500 }
    );
  }
}
