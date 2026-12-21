import crypto from "node:crypto";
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
} from "@/lib/auth/runtime-guard";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PermissionCode, RoleCode, SessionUser } from "@/types/domain";

import { SANDBOX_SESSION_COOKIE } from "@/lib/auth/constants";
export { SANDBOX_SESSION_COOKIE };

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
    ) as { uid?: string };
    return typeof parsed.uid === "string" ? parsed.uid : null;
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const [{ data: profile }, { data: roleRows }, { data: empRow }] =
      await Promise.all([
        supabase
          .from("users")
          .select("id, email, full_name, is_active")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("user_roles")
          .select("scope_team_id, roles(code)")
          .eq("user_id", user.id),
        supabase
          .from("employees")
          .select("id, cd_code, team_id")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

    if (profile && !profile.is_active) return null;

    const roles: RoleCode[] = [];
    const scopedTeamIds: string[] = [];
    for (const row of roleRows || []) {
      const roleObj = row.roles as unknown as { code?: RoleCode } | null;
      if (roleObj?.code && !roles.includes(roleObj.code)) {
        roles.push(roleObj.code);
      }
      if (row.scope_team_id && !scopedTeamIds.includes(row.scope_team_id)) {
        scopedTeamIds.push(row.scope_team_id);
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
      mode: "supabase",
    };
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
    mode: "sandbox",
  };
}

export async function requireSession(): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  return session;
}

export async function requireAdminSession(): Promise<SessionUser> {
  const session = await requireSession();
  if (!canAccessAdminPortal(session)) {
    redirect("/my-profile?denied=admin");
  }
  return session;
}

export async function requirePermissionSession(
  permission: PermissionCode
): Promise<SessionUser> {
  const session = await requireSession();
  if (!hasPermission(session, permission)) {
    redirect(canAccessAdminPortal(session) ? "/admin?denied=permission" : "/my-profile?denied=permission");
  }
  return session;
}
