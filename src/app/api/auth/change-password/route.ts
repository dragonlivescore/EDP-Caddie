import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  checkLoginRateLimit,
  clearLoginFailureOnSuccess,
  extractClientIp,
  recordLoginFailure,
} from "@/lib/auth/login-rate-limit";
import { validatePasswordStrength } from "@/lib/auth/password-policy";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { changeSandboxUserPassword } from "@/lib/data/repository";
import { ROLE_META } from "@/lib/rbac/permissions";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại."),
    newPassword: z.string().min(1, "Vui lòng nhập mật khẩu mới."),
    confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu mới."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp với mật khẩu mới.",
    path: ["confirmPassword"],
  });

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const clientIp = extractClientIp(request);
  const rateIdentifier = `change-pw:${session.id}`;
  const rate = checkLoginRateLimit({ clientIp, identifier: rateIdentifier });
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Quá nhiều lần nhập sai mật khẩu hiện tại. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
        code: "RATE_LIMITED",
        retryAfterSec: rate.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  try {
    const body = await request.json();
    const parsed = ChangePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const { currentPassword, newPassword } = parsed.data;
    if (newPassword === currentPassword) {
      return NextResponse.json(
        { error: "Mật khẩu mới phải khác mật khẩu hiện tại." },
        { status: 400 }
      );
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.ok) {
      return NextResponse.json(
        { error: strength.errors[0], details: strength.errors },
        { status: 400 }
      );
    }

    const redirectTo = ROLE_META[session.primaryRole].defaultPath;

    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json(
          { error: "Lỗi kết nối Supabase." },
          { status: 500 }
        );
      }

      const {
        data: { user: authUser },
      } = await supabase.auth.getUser();
      const authEmail = (authUser?.email || session.email || "").trim().toLowerCase();
      if (!authEmail) {
        return NextResponse.json(
          { error: "Không xác định được email xác thực của tài khoản." },
          { status: 400 }
        );
      }

      const { url, anonKey } = getSupabaseEnv();
      const ephemeralClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: verifyErr } = await ephemeralClient.auth.signInWithPassword({
        email: authEmail,
        password: currentPassword,
      });
      if (verifyErr) {
        const msgLower = verifyErr.message.toLowerCase();
        const isBadCredentials =
          verifyErr.status === 400 ||
          msgLower.includes("invalid login credentials");
        if (isBadCredentials) {
          recordLoginFailure({ clientIp, identifier: rateIdentifier });
          return NextResponse.json(
            { error: "Mật khẩu hiện tại không chính xác." },
            { status: 400 }
          );
        }
        return NextResponse.json(
          { error: "Không thể xác minh mật khẩu hiện tại lúc này. Vui lòng thử lại." },
          { status: 503 }
        );
      }

      // CHỈ thu hồi phiên phụ cục bộ (scope: "local"); tuyệt đối không gọi signOut() global
      // vì global signOut sẽ thu hồi luôn phiên cookie hiện tại của người dùng.
      try {
        await ephemeralClient.auth.signOut({ scope: "local" });
      } catch {
        // Bỏ qua lỗi dọn dẹp phiên phụ
      }

      clearLoginFailureOnSuccess({ clientIp, identifier: rateIdentifier });

      const adminClient = createSupabaseAdminClient();
      if (adminClient) {
        const { error: adminUpdateErr } =
          await adminClient.auth.admin.updateUserById(session.id, {
            password: newPassword,
          });
        if (adminUpdateErr) {
          return NextResponse.json(
            { error: `Không thể đổi mật khẩu: ${adminUpdateErr.message}` },
            { status: 400 }
          );
        }
      } else {
        const { error: updateErr } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (updateErr) {
          return NextResponse.json(
            { error: `Không thể đổi mật khẩu: ${updateErr.message}` },
            { status: 400 }
          );
        }
      }

      // Làm mới cookie phiên hiện tại với mật khẩu mới để người dùng không bị đăng xuất
      try {
        await supabase.auth.signInWithPassword({
          email: authEmail,
          password: newPassword,
        });
      } catch (refreshErr) {
        console.warn("[auth/change-password] Session refresh after password change failed:", refreshErr);
      }

      const nowIso = new Date().toISOString();
      if (!adminClient) {
        return NextResponse.json(
          {
            error:
              "Mật khẩu Auth đã cập nhật nhưng máy chủ thiếu SUPABASE_SERVICE_ROLE_KEY để đồng bộ cờ bắt buộc đổi mật khẩu.",
          },
          { status: 500 }
        );
      }
      const { error: clearErr } = await adminClient
        .from("users")
        .update({
          must_change_password: false,
          password_changed_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", session.id);

      if (clearErr) {
        return NextResponse.json(
          {
            error: `Mật khẩu Auth đã cập nhật nhưng lỗi đồng bộ trạng thái tài khoản: ${clearErr.message}. Vui lòng liên hệ System Admin.`,
          },
          { status: 500 }
        );
      }

      try {
        await getDataRepository().appendAuditLog({
          actor: session,
          action: "CHANGE_PASSWORD",
          entityType: "user",
          entityId: session.id,
          oldData: null,
          newData: { mustChangePassword: false, passwordChangedAt: nowIso },
          reason: "Người dùng tự đổi mật khẩu cá nhân",
        });
      } catch (auditErr) {
        console.warn("[auth/change-password] Audit log failed:", auditErr);
      }

      return NextResponse.json({ ok: true, redirectTo });
    }

    try {
      changeSandboxUserPassword(session.id, currentPassword, newPassword);
      clearLoginFailureOnSuccess({ clientIp, identifier: rateIdentifier });
    } catch (sbErr) {
      const msg = sbErr instanceof Error ? sbErr.message : "Đổi mật khẩu thất bại.";
      if (msg.includes("không chính xác")) {
        recordLoginFailure({ clientIp, identifier: rateIdentifier });
      }
      throw sbErr;
    }

    return NextResponse.json({ ok: true, redirectTo });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Đổi mật khẩu thất bại.";
    const isForbidden = msg.startsWith("FORBIDDEN");
    const isValidation =
      err instanceof SyntaxError ||
      msg.includes("không chính xác") ||
      msg.includes("phải khác") ||
      msg.includes("Mật khẩu");
    return NextResponse.json(
      { error: msg.replace(/^FORBIDDEN:\s*/, "") },
      { status: isForbidden ? 403 : isValidation ? 400 : 500 }
    );
  }
}
