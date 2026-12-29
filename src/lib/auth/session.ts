import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  canAccessAdminPortal,
  getPrimaryRole,
  hasPermission,
} from "@/lib/rbac/permissions";
import {
  isProductionRuntime,
  resolveSessionSecret,
  validateProductionAuthConfig,
} from "@/lib/auth/runtime-guard";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PermissionCode, RoleCode, SessionUser } from "@/types/domain";

import {
  MAX_POSTGRES_SESSION_AGE_MS,
  POSTGRES_SESSION_COOKIE,
  SANDBOX_SESSION_COOKIE,
} from "@/lib/auth/constants";
import type { PostgresSessionPayload } from "@/lib/auth/postgres-token-edge";
export {
  MAX_POSTGRES_SESSION_AGE_MS,
  POSTGRES_SESSION_COOKIE,
  SANDBOX_SESSION_COOKIE,
};
export type { PostgresSessionPayload };

function getSecret(): string {
  return resolveSessionSecret();
}

export function signSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, iat: Date.now() }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export const MAX_SANDBOX_SESSION_AGE_MS = 1000 * 60 * 60 * 24 * 7;
const MAX_CLOCK_SKEW_MS = 60 * 1000;

export function signPostgresSessionToken(
  userId: string,
  sessionVersion: number,
  iat: number = Date.now()
): string {
  const safeSv =
    Number.isInteger(sessionVersion) && sessionVersion >= 1
      ? sessionVersion
      : 1;
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, sv: safeSv, iat }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyPostgresSessionToken(
  token: string,
  nowMs: number = Date.now()
): PostgresSessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { uid?: unknown; sv?: unknown; iat?: unknown };
    if (typeof parsed.uid !== "string" || parsed.uid.length === 0) return null;
    if (
      typeof parsed.sv !== "number" ||
      !Number.isInteger(parsed.sv) ||
      parsed.sv < 1
    ) {
      return null;
    }
    if (
      typeof parsed.iat !== "number" ||
      !Number.isFinite(parsed.iat) ||
      nowMs - parsed.iat > MAX_POSTGRES_SESSION_AGE_MS ||
      parsed.iat > nowMs + MAX_CLOCK_SKEW_MS
    ) {
      return null;
    }
    return { uid: parsed.uid, sv: parsed.sv, iat: parsed.iat };
  } catch {
    return null;
  }
}

export async function resolvePostgresSessionUser(
  client: SupabaseLikeClient,
  token: string | undefined,
  nowMs: number = Date.now()
): Promise<SessionUser | null> {
  if (!token) return null;
  if (isProductionRuntime() && !validateProductionAuthConfig().ok) {
    return null;
  }
  const parsed = verifyPostgresSessionToken(token, nowMs);
  if (!parsed) return null;

  try {
    const [
      { data: profile, error: profileError },
      { data: roleRows, error: roleError },
      { data: roleDefs, error: roleDefsError },
      { data: empRow },
    ] = await Promise.all([
      client
        .from("users")
        .select(
          "id, email, full_name, is_active, must_change_password, session_version"
        )
        .eq("id", parsed.uid)
        .maybeSingle(),
      client
        .from("user_roles")
        .select("role_id, scope_team_id")
        .eq("user_id", parsed.uid),
      client.from("roles").select("id, code"),
      client
        .from("employees")
        .select("id, cd_code, team_id")
        .eq("user_id", parsed.uid)
        .maybeSingle(),
    ]);

    // Fail-closed: nếu không đọc được hồ sơ/vai trò hoặc tài khoản bị khóa / lệch session_version -> từ chối phiên
    if (
      profileError ||
      roleError ||
      roleDefsError ||
      !profile ||
      profile.is_active === false
    ) {
      return null;
    }

    const dbSv = Number(profile.session_version ?? 1);
    if (!Number.isInteger(dbSv) || dbSv !== parsed.sv) {
      return null;
    }

    const roleCodeById = new Map<string, RoleCode>();
    if (Array.isArray(roleDefs)) {
      for (const def of roleDefs) {
        if (typeof def.id === "string" && typeof def.code === "string") {
          roleCodeById.set(def.id, def.code as RoleCode);
        }
      }
    }

    const roles: RoleCode[] = [];
    const scopedTeamIds: string[] = [];
    for (const row of Array.isArray(roleRows) ? roleRows : []) {
      const r = row as {
        role_id?: unknown;
        scope_team_id?: unknown;
        roles?: { code?: RoleCode } | null;
      };
      const code =
        (typeof r.role_id === "string"
          ? roleCodeById.get(r.role_id)
          : undefined) ?? r.roles?.code;
      if (code && !roles.includes(code)) {
        roles.push(code);
      }
      if (
        typeof r.scope_team_id === "string" &&
        r.scope_team_id &&
        !scopedTeamIds.includes(r.scope_team_id)
      ) {
        scopedTeamIds.push(r.scope_team_id);
      }
    }
    if (roles.length === 0) roles.push("caddy_employee");

    const email = typeof profile.email === "string" ? profile.email : "";
    const fullName =
      typeof profile.full_name === "string" && profile.full_name
        ? profile.full_name
        : email || "Người dùng";

    return {
      id: parsed.uid,
      email,
      fullName,
      roles,
      primaryRole: getPrimaryRole(roles),
      scopedTeamIds,
      primaryTeamId: (empRow?.team_id as string | null) ?? null,
      employeeId: (empRow?.id as string | null) ?? null,
      cdCode: (empRow?.cd_code as string | null) ?? null,
      mustChangePassword: Boolean(profile.must_change_password),
      mode: "postgres",
    };
  } catch {
    return null;
  }
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { uid?: string; iat?: number };
    if (typeof parsed.uid !== "string") return null;
    if (
      typeof parsed.iat !== "number" ||
      !Number.isFinite(parsed.iat) ||
      Date.now() - parsed.iat > MAX_SANDBOX_SESSION_AGE_MS
    ) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  if (isPostgresConfigured()) {
    const cookieStore = await cookies();
    const token = cookieStore.get(POSTGRES_SESSION_COOKIE)?.value;
    return resolvePostgresSessionUser(getPostgresQueryClient(), token);
  }

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      if (!supabase) return null;
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;

      const [
        { data: profile, error: profileError },
        { data: roleRows },
        { data: roleDefs },
        { data: empRow },
      ] = await Promise.all([
        supabase
          .from("users")
          .select("id, email, full_name, is_active, must_change_password")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("user_roles")
          .select("role_id, scope_team_id")
          .eq("user_id", user.id),
        supabase.from("roles").select("id, code"),
        supabase
          .from("employees")
          .select("id, cd_code, team_id")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      // Fail-closed: nếu không đọc được hồ sơ hoặc tài khoản đã bị khóa -> từ chối phiên
      if (profileError || !profile || profile.is_active === false) return null;

      const roleCodeById = new Map<string, RoleCode>();
      if (Array.isArray(roleDefs)) {
        for (const def of roleDefs) {
          if (typeof def.id === "string" && typeof def.code === "string") {
            roleCodeById.set(def.id, def.code as RoleCode);
          }
        }
      }

      const roles: RoleCode[] = [];
      const scopedTeamIds: string[] = [];
      for (const row of Array.isArray(roleRows) ? roleRows : []) {
        const r = row as {
          role_id?: unknown;
          scope_team_id?: unknown;
          roles?: { code?: RoleCode } | null;
        };
        const code =
          (typeof r.role_id === "string"
            ? roleCodeById.get(r.role_id)
            : undefined) ?? r.roles?.code;
        if (code && !roles.includes(code)) {
          roles.push(code);
        }
        if (
          typeof r.scope_team_id === "string" &&
          r.scope_team_id &&
          !scopedTeamIds.includes(r.scope_team_id)
        ) {
          scopedTeamIds.push(r.scope_team_id);
        }
      }
      if (roles.length === 0) roles.push("caddy_employee");

      return {
        id: user.id,
        email: profile?.email || user.email || "",
        fullName: profile?.full_name || user.email || "Người dùng",
        roles,
        primaryRole: getPrimaryRole(roles),
        scopedTeamIds,
        primaryTeamId: (empRow?.team_id as string | null) ?? null,
        employeeId: empRow?.id || null,
        cdCode: (empRow?.cd_code as string | null) ?? null,
        mustChangePassword: Boolean(profile?.must_change_password),
        mode: "supabase",
      };
    } catch {
      // Fail-closed: cookie Supabase hỏng/bị cắt chunk hoặc lỗi mạng tạm thời không được làm crash 500 trang
      return null;
    }
  }

  // Local Sandbox Mode (instant dev & verification before Supabase credentials)
  if (isProductionRuntime()) return null;
  const cookieStore = await cookies();
  const token = cookieStore.get(SANDBOX_SESSION_COOKIE)?.value;
  if (!token) return null;
  const uid = verifySessionToken(token);
  if (!uid) return null;

  const {
    getSandboxEmployeeCdCode,
    getSandboxEmployeeTeamId,
    getSandboxUserById,
  } = await import("@/lib/data/repository");
  const account = getSandboxUserById(uid);
  if (!account || !account.isActive) return null;

  return {
    id: account.id,
    email: account.email,
    fullName: account.fullName,
    roles: account.roles,
    primaryRole: getPrimaryRole(account.roles),
    scopedTeamIds: account.scopedTeamIds,
    primaryTeamId: getSandboxEmployeeTeamId(account.employeeId),
    employeeId: account.employeeId,
    cdCode: getSandboxEmployeeCdCode(account.employeeId),
    mustChangePassword: Boolean(account.mustChangePassword),
    mode: "sandbox",
  };
});

export async function requireSession(): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  return session;
}

export async function requireActivePasswordSession(): Promise<SessionUser> {
  const session = await requireSession();
  if (session.mustChangePassword) {
    redirect("/change-password?forced=1");
  }
  return session;
}

/**
 * Guard cho API routes: chặn chưa đăng nhập (401) và tài khoản đang bắt buộc đổi mật khẩu (403).
 */
export async function requireActiveApiSession(): Promise<
  { session: SessionUser; errorResponse: null } | { session: null; errorResponse: Response }
> {
  const session = await getSessionUser();
  if (!session) {
    return {
      session: null,
      errorResponse: Response.json({ error: "Chưa đăng nhập" }, { status: 401 }),
    };
  }
  if (session.mustChangePassword) {
    return {
      session: null,
      errorResponse: Response.json(
        {
          error: "Vui lòng đổi mật khẩu trước khi tiếp tục sử dụng hệ thống.",
          code: "MUST_CHANGE_PASSWORD",
          redirectTo: "/change-password?forced=1",
        },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export async function requireAdminSession(): Promise<SessionUser> {
  const session = await requireActivePasswordSession();
  if (!canAccessAdminPortal(session)) {
    redirect("/my-profile?denied=admin");
  }
  return session;
}

export async function requirePermissionSession(
  permission: PermissionCode
): Promise<SessionUser> {
  const session = await requireActivePasswordSession();
  if (!hasPermission(session, permission)) {
    redirect(canAccessAdminPortal(session) ? "/admin?denied=permission" : "/my-profile?denied=permission");
  }
  return session;
}
