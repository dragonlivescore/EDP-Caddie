import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  checkLoginRateLimit,
  clearLoginFailureOnSuccess,
  extractClientIp,
  recordLoginFailure,
} from "@/lib/auth/login-rate-limit";
import { hashPassword, verifyPassword } from "@/lib/auth/password-hash";
import { validatePasswordStrength } from "@/lib/auth/password-policy";
import {
  getSessionUser,
  MAX_POSTGRES_SESSION_AGE_MS,
  POSTGRES_SESSION_COOKIE,
  signPostgresSessionToken,
} from "@/lib/auth/session";
import {
  applyCookiesToResponse,
  buildSessionPendingCookies,
  parseCookieHeader,
  resolveSupabaseStorageKey,
  revokeSupabaseSession,
  type PendingCookie,
} from "@/lib/auth/supabase-cookies";
import { getDataRepository } from "@/lib/data/provider";
import { changeSandboxUserPassword } from "@/lib/data/repository";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { ROLE_META } from "@/lib/rbac/permissions";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
};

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

    if (isPostgresConfigured()) {
      const isProd = process.env.NODE_ENV === "production";
      const pgClient = getPostgresQueryClient();
      const { data: userRow, error: readErr } = await pgClient
        .from("users")
        .select("id, is_active, password_hash, session_version")
        .eq("id", session.id)
        .maybeSingle();

      if (readErr) {
        return NextResponse.json(
          { error: "Không thể xác minh tài khoản lúc này. Vui lòng thử lại." },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }
      if (!userRow || userRow.is_active === false) {
        return NextResponse.json(
          { error: "Tài khoản không tồn tại hoặc đã bị khóa." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      const currentValid = await verifyPassword(
        currentPassword,
        userRow.password_hash as string | null | undefined
      );
      if (!currentValid) {
        recordLoginFailure({ clientIp, identifier: rateIdentifier });
        return NextResponse.json(
          { error: "Mật khẩu hiện tại không chính xác." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      clearLoginFailureOnSuccess({ clientIp, identifier: rateIdentifier });

      const newHash = await hashPassword(newPassword);
      const currentSv = Number(userRow.session_version ?? 1);
      const safeCurrentSv =
        Number.isInteger(currentSv) && currentSv >= 1 ? currentSv : 1;
      const nextSv = safeCurrentSv + 1;
      const nowIso = new Date().toISOString();

      // Compare-and-swap trên session_version & is_active để tránh ghi đè khi admin reset/khóa đồng thời
      const { data: updatedRows, error: updateErr } = await pgClient
        .from("users")
        .update({
          password_hash: newHash,
          must_change_password: false,
          password_changed_at: nowIso,
          session_version: nextSv,
          updated_at: nowIso,
        })
        .eq("id", session.id)
        .eq("is_active", true)
        .eq("session_version", safeCurrentSv)
        .select("id, session_version");

      if (updateErr) {
        return NextResponse.json(
          { error: `Không thể đổi mật khẩu: ${updateErr.message}` },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }
      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        return NextResponse.json(
          {
            error:
              "Trạng thái tài khoản vừa thay đổi (bị khóa hoặc reset mật khẩu). Vui lòng đăng nhập lại.",
            code: "SESSION_CONFLICT",
          },
          { status: 409, headers: NO_STORE_HEADERS }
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

      const freshToken = signPostgresSessionToken(session.id, nextSv);
      const response = NextResponse.json(
        { ok: true, redirectTo },
        { headers: NO_STORE_HEADERS }
      );
      response.cookies.set(POSTGRES_SESSION_COOKIE, freshToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        path: "/",
        maxAge: Math.floor(MAX_POSTGRES_SESSION_AGE_MS / 1000),
      });
      return response;
    }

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
      const isProd = process.env.NODE_ENV === "production";
      const existingCookies = parseCookieHeader(request.headers.get("cookie"));
      const ephemeralClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: verifyData, error: verifyErr } =
        await ephemeralClient.auth.signInWithPassword({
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
            { status: 400, headers: NO_STORE_HEADERS }
          );
        }
        return NextResponse.json(
          { error: "Không thể xác minh mật khẩu hiện tại lúc này. Vui lòng thử lại." },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }

      // CHỈ thu hồi phiên xác minh phụ cục bộ (scope: "local"); tuyệt đối không gọi global
      // vì global logout sẽ thu hồi luôn phiên cookie hiện tại của người dùng.
      if (verifyData.session?.access_token) {
        await revokeSupabaseSession(
          url,
          anonKey,
          verifyData.session.access_token,
          "local"
        );
      }

      clearLoginFailureOnSuccess({ clientIp, identifier: rateIdentifier });

      const adminClient = createSupabaseAdminClient();
      if (!adminClient) {
        return NextResponse.json(
          {
            error:
              "Máy chủ chưa cấu hình SUPABASE_SERVICE_ROLE_KEY để đồng bộ trạng thái đổi mật khẩu. Vui lòng liên hệ System Admin.",
          },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }

      const { error: adminUpdateErr } =
        await adminClient.auth.admin.updateUserById(session.id, {
          password: newPassword,
        });
      if (adminUpdateErr) {
        return NextResponse.json(
          { error: `Không thể đổi mật khẩu: ${adminUpdateErr.message}` },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      // Đăng nhập lại bằng client stateless để nén cookie phiên 1 mảnh trực tiếp lên NextResponse
      // (tránh tách .0/.1 trên iOS Safari & tránh phụ thuộc cookieStore.set() trên Cloudflare Workers)
      // đồng thời thu hồi các phiên cũ trên thiết bị khác (scope: "others").
      let pendingCookies: PendingCookie[] | null = null;
      try {
        const freshAuthClient = createClient(url, anonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { data: signInData, error: signInErr } =
          await freshAuthClient.auth.signInWithPassword({
            email: authEmail,
            password: newPassword,
          });
        if (!signInErr && signInData.session) {
          await revokeSupabaseSession(
            url,
            anonKey,
            signInData.session.access_token,
            "others"
          );
          const storageKey = resolveSupabaseStorageKey(existingCookies, url);
          pendingCookies = buildSessionPendingCookies(
            existingCookies,
            storageKey,
            signInData.session
          );
        }
      } catch (refreshErr) {
        console.warn("[auth/change-password] Session refresh/revocation after password change failed:", refreshErr);
      }

      const nowIso = new Date().toISOString();
      const { error: clearErr } = await adminClient
        .from("users")
        .update({
          must_change_password: false,
          password_changed_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", session.id);

      if (clearErr) {
        const errRes = NextResponse.json(
          {
            error: `Mật khẩu Auth đã cập nhật nhưng lỗi đồng bộ trạng thái tài khoản: ${clearErr.message}. Vui lòng liên hệ System Admin.`,
          },
          { status: 500, headers: NO_STORE_HEADERS }
        );
        return pendingCookies
          ? applyCookiesToResponse(errRes, pendingCookies, isProd)
          : errRes;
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

      const response = NextResponse.json(
        { ok: true, redirectTo },
        { headers: NO_STORE_HEADERS }
      );
      return pendingCookies
        ? applyCookiesToResponse(response, pendingCookies, isProd)
        : response;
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

    return NextResponse.json(
      { ok: true, redirectTo },
      { headers: NO_STORE_HEADERS }
    );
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
