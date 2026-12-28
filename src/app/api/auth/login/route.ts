import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  checkLoginRateLimit,
  clearLoginFailureOnSuccess,
  extractClientIp,
  recordLoginFailure,
} from "@/lib/auth/login-rate-limit";
import { verifyPassword } from "@/lib/auth/password-hash";
import { validateProductionAuthConfig } from "@/lib/auth/runtime-guard";
import {
  MAX_POSTGRES_SESSION_AGE_MS,
  POSTGRES_SESSION_COOKIE,
  SANDBOX_SESSION_COOKIE,
  signPostgresSessionToken,
  signSessionToken,
} from "@/lib/auth/session";
import {
  applyCookiesToResponse,
  buildSessionPendingCookies,
  clearSupabaseAuthCookies,
  parseCookieHeader,
  resolveSupabaseStorageKey,
  revokeSupabaseSession,
} from "@/lib/auth/supabase-cookies";
import { getDataRepository } from "@/lib/data/provider";
import { authenticateSandboxUser } from "@/lib/data/repository";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { getPrimaryRole, ROLE_META } from "@/lib/rbac/permissions";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { normalizeCdCode } from "@/lib/utils";
import type { RoleCode } from "@/types/domain";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
};

interface PostgresUserAuthRow {
  id: string;
  email: string;
  full_name: string | null;
  password_hash: string | null;
  is_active: boolean | null;
  must_change_password: boolean | null;
  session_version: number | null;
}

const PG_USER_AUTH_SELECT =
  "id, email, full_name, password_hash, is_active, must_change_password, session_version";

const DUMMY_BCRYPT_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8uV5Q5lY0z1uQ9N7f9W1M4x8eQ2P5K";

class PostgresAuthDbError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PostgresAuthDbError";
  }
}

async function resolvePostgresLoginUser(
  pgClient: SupabaseLikeClient,
  identifier: string
): Promise<PostgresUserAuthRow | null> {
  const trimmed = identifier.trim();
  const lower = trimmed.toLowerCase();

  const findUserByEmailCI = async (
    candidateEmail: string
  ): Promise<PostgresUserAuthRow | null> => {
    const escaped = candidateEmail.replace(/[\\%_]/g, "\\$&");
    const { data, error } = await pgClient
      .from("users")
      .select(PG_USER_AUTH_SELECT)
      .ilike!("email", escaped)
      .limit(1);
    if (error) {
      throw new PostgresAuthDbError(
        `Lỗi truy vấn tài khoản đăng nhập: ${error.message}`
      );
    }
    const row = Array.isArray(data) ? data[0] : null;
    return row?.id ? (row as unknown as PostgresUserAuthRow) : null;
  };

  if (lower.includes("@")) {
    const exactUser = await findUserByEmailCI(lower);
    if (exactUser) {
      return exactUser;
    }

    if (lower.endsWith("@edpcaddie.vn")) {
      const localPart = lower.slice(0, -"@edpcaddie.vn".length);
      const mappedLocal = /^caddie(\d+)$/.test(localPart)
        ? localPart.replace(/^caddie(\d+)$/, "cd$1")
        : localPart;
      return findUserByEmailCI(`${mappedLocal}@dgl.vn`);
    }
    return null;
  }

  // 1. Short alias lookup (case-insensitive qua ILIKE để khớp cả dữ liệu email viết hoa cũ)
  const shortAliasCandidates = new Set<string>([
    `${lower}@dgl.vn`,
    `${lower}@edpcaddie.vn`,
  ]);
  const tlMatch = lower.match(/^tl0?([1-9]\d*)$/);
  if (tlMatch) {
    shortAliasCandidates.add(`totruong${tlMatch[1]}@dgl.vn`);
    shortAliasCandidates.add(`totruong${tlMatch[1]}@edpcaddie.vn`);
  }
  const cdAliasMatch = lower.match(/^cd(\d+)$/);
  if (cdAliasMatch) {
    const rawNum = cdAliasMatch[1];
    const noZero = String(Number(rawNum));
    shortAliasCandidates.add(`cd${rawNum}@dgl.vn`);
    shortAliasCandidates.add(`cd${noZero}@dgl.vn`);
    shortAliasCandidates.add(`caddie${rawNum}@edpcaddie.vn`);
    shortAliasCandidates.add(`caddie${noZero}@edpcaddie.vn`);
  }

  const aliasMatches = (
    await Promise.all(
      Array.from(shortAliasCandidates).map((email) => findUserByEmailCI(email))
    )
  ).filter((r): r is PostgresUserAuthRow => r !== null);
  if (aliasMatches.length > 0) {
    return aliasMatches.find((r) => r.is_active !== false) ?? aliasMatches[0];
  }

  // 2. Employee lookup by CD code or employee_code (dùng mảng thay vì maybeSingle để tránh lỗi PGRST116 khi trùng mã)
  const cdInput = cdAliasMatch ? cdAliasMatch[1] : trimmed;
  const normCd = normalizeCdCode(cdInput);
  const upperCode = trimmed.toUpperCase();

  const findEmployeeUserId = async (
    column: "cd_code" | "employee_code",
    value: string
  ): Promise<string | null> => {
    const { data, error } = await pgClient
      .from("employees")
      .select("user_id, employment_status")
      .eq(column, value);
    if (error) {
      throw new PostgresAuthDbError(
        `Lỗi tra cứu hồ sơ nhân sự khi đăng nhập: ${error.message}`
      );
    }
    const candidates = (Array.isArray(data) ? data : []).filter(
      (r) => typeof r.user_id === "string" && r.user_id.length > 0
    );
    if (candidates.length === 0) return null;
    const activeMatch = candidates.find(
      (r) => r.employment_status !== "resigned"
    );
    return String((activeMatch ?? candidates[0]).user_id);
  };

  let matchedUserId: string | null = null;
  if (normCd) {
    matchedUserId = await findEmployeeUserId("cd_code", normCd);
  }
  if (!matchedUserId) {
    matchedUserId = await findEmployeeUserId("employee_code", upperCode);
  }
  if (!matchedUserId) return null;

  const { data: userRow, error: userErr } = await pgClient
    .from("users")
    .select(PG_USER_AUTH_SELECT)
    .eq("id", matchedUserId)
    .maybeSingle();
  if (userErr) {
    throw new PostgresAuthDbError(
      `Lỗi truy vấn tài khoản đăng nhập: ${userErr.message}`
    );
  }
  return userRow?.id ? (userRow as unknown as PostgresUserAuthRow) : null;
}

async function resolveSupabaseLoginEmail(
  identifier: string
): Promise<{ email: string } | { error: string; status: number }> {
  const trimmed = identifier.trim();
  const lower = trimmed.toLowerCase();
  const adminClient = createSupabaseAdminClient();

  if (lower.includes("@")) {
    // Tương thích ngược: nếu người dùng gõ email cũ @edpcaddie.vn (VD: caddie01@edpcaddie.vn)
    // nhưng tài khoản đã chuyển sang @dgl.vn (cd01@dgl.vn) thì tự động ánh xạ sang email mới.
    if (adminClient && lower.endsWith("@edpcaddie.vn")) {
      const { data: exactUser } = await adminClient
        .from("users")
        .select("email, is_active")
        .eq("email", lower)
        .maybeSingle();
      if (exactUser?.email) {
        return { email: String(exactUser.email).toLowerCase() };
      }
      const localPart = lower.slice(0, -"@edpcaddie.vn".length);
      const mappedLocal = /^caddie(\d+)$/.test(localPart)
        ? localPart.replace(/^caddie(\d+)$/, "cd$1")
        : localPart;
      const candidateDgl = `${mappedLocal}@dgl.vn`;
      const { data: migratedUser } = await adminClient
        .from("users")
        .select("email, is_active")
        .eq("email", candidateDgl)
        .maybeSingle();
      if (migratedUser?.email) {
        return { email: String(migratedUser.email).toLowerCase() };
      }
    }
    return { email: lower };
  }

  if (!adminClient) {
    return {
      error:
        "Đăng nhập bằng Mã số CD / tên viết tắt trên Supabase yêu cầu cấu hình SUPABASE_SERVICE_ROLE_KEY, hoặc vui lòng đăng nhập bằng Email.",
      status: 400,
    };
  }

  // 1. Hỗ trợ tên viết tắt ngắn không cần @ (VD: cd01, cd31, master, gom, admin, totruong1, tl1, tl01)
  const shortAliasCandidates = new Set<string>([
    `${lower}@dgl.vn`,
    `${lower}@edpcaddie.vn`,
  ]);
  const tlMatch = lower.match(/^tl0?([1-9]\d*)$/);
  if (tlMatch) {
    shortAliasCandidates.add(`totruong${tlMatch[1]}@dgl.vn`);
    shortAliasCandidates.add(`totruong${tlMatch[1]}@edpcaddie.vn`);
  }
  const cdAliasMatch = lower.match(/^cd(\d+)$/);
  if (cdAliasMatch) {
    const rawNum = cdAliasMatch[1];
    const noZero = String(Number(rawNum));
    shortAliasCandidates.add(`cd${rawNum}@dgl.vn`);
    shortAliasCandidates.add(`cd${noZero}@dgl.vn`);
    shortAliasCandidates.add(`caddie${rawNum}@edpcaddie.vn`);
    shortAliasCandidates.add(`caddie${noZero}@edpcaddie.vn`);
  }

  const { data: aliasRows } = await adminClient
    .from("users")
    .select("email, is_active")
    .in("email", Array.from(shortAliasCandidates));
  const matchedAlias = (aliasRows || []).find((r) => r.email && r.is_active !== false);
  if (matchedAlias?.email) {
    return { email: String(matchedAlias.email).toLowerCase() };
  }

  // 2. Tra cứu theo Mã số CD (VD: 01, 31, 78, cd01) hoặc Mã nhân viên (GF000094, TL04...)
  const cdInput = cdAliasMatch ? cdAliasMatch[1] : trimmed;
  const normCd = normalizeCdCode(cdInput);
  const upperCode = trimmed.toUpperCase();

  let matchedEmp: { user_id: string | null } | null = null;

  if (normCd) {
    const { data } = await adminClient
      .from("employees")
      .select("user_id")
      .neq("employment_status", "resigned")
      .eq("cd_code", normCd)
      .maybeSingle();
    if (data) matchedEmp = data;
  }

  if (!matchedEmp) {
    const { data } = await adminClient
      .from("employees")
      .select("user_id")
      .neq("employment_status", "resigned")
      .eq("employee_code", upperCode)
      .maybeSingle();
    if (data) matchedEmp = data;
  }

  if (!matchedEmp?.user_id) {
    return {
      error: "Thông tin đăng nhập hoặc mật khẩu không chính xác.",
      status: 401,
    };
  }

  const { data: userRow } = await adminClient
    .from("users")
    .select("email, is_active")
    .eq("id", matchedEmp.user_id)
    .maybeSingle();

  if (!userRow?.email || userRow.is_active === false) {
    return {
      error: "Thông tin đăng nhập hoặc mật khẩu không chính xác.",
      status: 401,
    };
  }

  return { email: String(userRow.email).toLowerCase() };
}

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

    if (isPostgresConfigured()) {
      const pgClient = getPostgresQueryClient();
      const isProd = process.env.NODE_ENV === "production";
      let resolvedUser: PostgresUserAuthRow | null;
      try {
        resolvedUser = await resolvePostgresLoginUser(pgClient, identifier);
      } catch (dbErr) {
        console.error(
          "[auth/login] Postgres lookup failed:",
          dbErr instanceof Error ? dbErr.message : dbErr
        );
        return NextResponse.json(
          { error: "Tạm thời không thể kết nối cơ sở dữ liệu. Vui lòng thử lại sau." },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }

      if (!resolvedUser) {
        // Dummy bcrypt compare để giảm chênh lệch thời gian phản hồi giữa user tồn tại và không tồn tại
        await verifyPassword(password, DUMMY_BCRYPT_HASH);
        recordLoginFailure({ clientIp, identifier });
        return NextResponse.json(
          { error: "Thông tin đăng nhập hoặc mật khẩu không chính xác." },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const canonicalEmail = String(resolvedUser.email || "").toLowerCase();
      const canonicalRate = checkLoginRateLimit({
        clientIp,
        identifier: canonicalEmail,
        canonicalAccount: canonicalEmail,
      });
      if (!canonicalRate.allowed) {
        return NextResponse.json(
          {
            error: `Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau ${canonicalRate.retryAfterSec} giây.`,
            code: "RATE_LIMITED",
            retryAfterSec: canonicalRate.retryAfterSec,
          },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              "Retry-After": String(canonicalRate.retryAfterSec),
            },
          }
        );
      }

      const passwordValid = await verifyPassword(
        password,
        resolvedUser.password_hash
      );
      if (!passwordValid) {
        recordLoginFailure({
          clientIp,
          identifier,
          extraIdentifiers:
            identifier.toLowerCase() !== canonicalEmail
              ? [canonicalEmail]
              : undefined,
          canonicalAccount: canonicalEmail,
        });
        return NextResponse.json(
          { error: "Thông tin đăng nhập hoặc mật khẩu không chính xác." },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      // Kiểm tra is_active SAU khi mật khẩu đúng để tránh lộ trạng thái khóa tài khoản
      if (resolvedUser.is_active === false) {
        recordLoginFailure({
          clientIp,
          identifier,
          canonicalAccount: canonicalEmail,
        });
        const lockedRes = NextResponse.json(
          {
            error:
              "Tài khoản đã bị khóa. Vui lòng liên hệ System Admin hoặc Caddie Master.",
            code: "ACCOUNT_LOCKED",
          },
          { status: 403, headers: NO_STORE_HEADERS }
        );
        lockedRes.cookies.set(POSTGRES_SESSION_COOKIE, "", {
          path: "/",
          maxAge: 0,
          httpOnly: true,
          sameSite: "lax",
          secure: isProd,
        });
        return lockedRes;
      }

      clearLoginFailureOnSuccess({
        clientIp,
        identifier,
        extraIdentifiers:
          identifier.toLowerCase() !== canonicalEmail
            ? [canonicalEmail]
            : undefined,
        canonicalAccount: canonicalEmail,
      });

      const { error: lastLoginErr } = await pgClient
        .from("users")
        .update({ last_login_at: new Date().toISOString() })
        .eq("id", resolvedUser.id);
      if (lastLoginErr) {
        console.warn(
          "[auth/login] Failed to update last_login_at:",
          lastLoginErr.message
        );
      }

      const [{ data: roleRows }, { data: roleDefs }, { data: empRow }] =
        await Promise.all([
          pgClient
            .from("user_roles")
            .select("role_id, scope_team_id")
            .eq("user_id", resolvedUser.id),
          pgClient.from("roles").select("id, code"),
          pgClient
            .from("employees")
            .select("id, cd_code, team_id")
            .eq("user_id", resolvedUser.id)
            .maybeSingle(),
        ]);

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

      const primaryRole = getPrimaryRole(roles);
      const mustChangePassword = Boolean(resolvedUser.must_change_password);
      const redirectTo = mustChangePassword
        ? "/change-password?forced=1"
        : ROLE_META[primaryRole].defaultPath;

      try {
        await getDataRepository().appendAuditLog({
          actor: {
            id: resolvedUser.id,
            email: canonicalEmail,
            fullName: resolvedUser.full_name || canonicalEmail || "Người dùng",
            roles,
            primaryRole,
            scopedTeamIds,
            primaryTeamId: (empRow?.team_id as string | null) ?? null,
            employeeId: (empRow?.id as string | null) ?? null,
            cdCode: (empRow?.cd_code as string | null) ?? null,
            mustChangePassword,
            mode: "postgres",
          },
          action: "LOGIN",
          entityType: "auth",
          entityId: resolvedUser.id,
          reason: `Đăng nhập cổng ${redirectTo} với vai trò ${ROLE_META[primaryRole].label}`,
        });
      } catch (auditErr) {
        console.warn("[auth/login] Audit log failed:", auditErr);
      }

      const rawSv = Number(resolvedUser.session_version ?? 1);
      const sessionVersion =
        Number.isInteger(rawSv) && rawSv >= 1 ? rawSv : 1;
      const token = signPostgresSessionToken(resolvedUser.id, sessionVersion);

      const response = NextResponse.json(
        { ok: true, redirectTo, mustChangePassword },
        { headers: NO_STORE_HEADERS }
      );
      response.cookies.set(POSTGRES_SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        path: "/",
        maxAge: Math.floor(MAX_POSTGRES_SESSION_AGE_MS / 1000),
      });
      return response;
    }

    if (isSupabaseConfigured()) {
      const resolved = await resolveSupabaseLoginEmail(identifier);
      if ("error" in resolved) {
        if (resolved.status === 401) {
          recordLoginFailure({ clientIp, identifier });
        }
        return NextResponse.json(
          { error: resolved.error },
          { status: resolved.status }
        );
      }

      // Chặn brute-force qua nhiều alias (01, cd01, #01, MSNV, email) cùng trỏ về 1 tài khoản
      const canonicalRate = checkLoginRateLimit({
        clientIp,
        identifier: resolved.email,
        canonicalAccount: resolved.email,
      });
      if (!canonicalRate.allowed) {
        return NextResponse.json(
          {
            error: `Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau ${canonicalRate.retryAfterSec} giây.`,
            code: "RATE_LIMITED",
            retryAfterSec: canonicalRate.retryAfterSec,
          },
          {
            status: 429,
            headers: { "Retry-After": String(canonicalRate.retryAfterSec) },
          }
        );
      }

      const { url, anonKey } = getSupabaseEnv();
      const isProd = process.env.NODE_ENV === "production";
      const existingCookies = parseCookieHeader(request.headers.get("cookie"));

      // Dùng client stateless để đăng nhập và gắn Set-Cookie trực tiếp lên NextResponse,
      // tránh phụ thuộc vào side-effect cookieStore.set() trên Cloudflare Workers / vinext.
      const authClient = createClient(url, anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
      const { data, error } = await authClient.auth.signInWithPassword({
        email: resolved.email,
        password,
      });
      if (error || !data.user || !data.session) {
        recordLoginFailure({
          clientIp,
          identifier,
          extraIdentifiers:
            identifier.toLowerCase() !== resolved.email
              ? [resolved.email]
              : undefined,
          canonicalAccount: resolved.email,
        });
        return NextResponse.json(
          { error: "Thông tin đăng nhập hoặc mật khẩu không chính xác." },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const userScopedClient = createClient(url, anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${data.session.access_token}`,
          },
        },
      });

      const adminClient = createSupabaseAdminClient();
      const userReadClient = adminClient ?? userScopedClient;
      const { data: userProfile, error: profileErr } = await userReadClient
        .from("users")
        .select("is_active, must_change_password")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileErr || !userProfile) {
        await revokeSupabaseSession(url, anonKey, data.session.access_token, "local");
        const res = NextResponse.json(
          {
            error: "Không thể xác minh trạng thái tài khoản. Vui lòng thử lại sau.",
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
        return clearSupabaseAuthCookies(existingCookies, res, isProd);
      }

      if (userProfile.is_active === false) {
        await revokeSupabaseSession(url, anonKey, data.session.access_token, "global");
        recordLoginFailure({
          clientIp,
          identifier,
          canonicalAccount: resolved.email,
        });
        const res = NextResponse.json(
          {
            error:
              "Tài khoản đã bị khóa. Vui lòng liên hệ System Admin hoặc Caddie Master.",
            code: "ACCOUNT_LOCKED",
          },
          { status: 403, headers: NO_STORE_HEADERS }
        );
        return clearSupabaseAuthCookies(existingCookies, res, isProd);
      }

      clearLoginFailureOnSuccess({
        clientIp,
        identifier,
        extraIdentifiers:
          identifier.toLowerCase() !== resolved.email
            ? [resolved.email]
            : undefined,
        canonicalAccount: resolved.email,
      });

      if (adminClient) {
        const { error: lastLoginErr } = await adminClient
          .from("users")
          .update({ last_login_at: new Date().toISOString() })
          .eq("id", data.user.id);
        if (lastLoginErr) {
          console.warn("[auth/login] Failed to update last_login_at:", lastLoginErr.message);
        }
      }

      const [{ data: roleRows }, { data: roleDefs }] = await Promise.all([
        userScopedClient
          .from("user_roles")
          .select("role_id")
          .eq("user_id", data.user.id),
        userScopedClient.from("roles").select("id, code"),
      ]);

      const roleCodeById = new Map<string, RoleCode>();
      if (Array.isArray(roleDefs)) {
        for (const def of roleDefs) {
          if (typeof def.id === "string" && typeof def.code === "string") {
            roleCodeById.set(def.id, def.code as RoleCode);
          }
        }
      }

      const roles: RoleCode[] = [];
      for (const row of Array.isArray(roleRows) ? roleRows : []) {
        const r = row as {
          role_id?: unknown;
          roles?: { code?: RoleCode } | null;
        };
        const code =
          (typeof r.role_id === "string"
            ? roleCodeById.get(r.role_id)
            : undefined) ?? r.roles?.code;
        if (code && !roles.includes(code)) {
          roles.push(code);
        }
      }
      if (roles.length === 0) roles.push("caddy_employee");
      const primaryRole = getPrimaryRole(roles);
      const mustChangePassword = Boolean(userProfile?.must_change_password);
      const redirectTo = mustChangePassword
        ? "/change-password?forced=1"
        : ROLE_META[primaryRole].defaultPath;

      const storageKey = resolveSupabaseStorageKey(existingCookies, url);
      const pendingCookies = buildSessionPendingCookies(
        existingCookies,
        storageKey,
        data.session
      );
      const response = NextResponse.json(
        { ok: true, redirectTo, mustChangePassword },
        { headers: NO_STORE_HEADERS }
      );
      return applyCookiesToResponse(response, pendingCookies, isProd);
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
    const mustChangePassword = Boolean(account.mustChangePassword);
    const redirectTo = mustChangePassword
      ? "/change-password?forced=1"
      : ROLE_META[primaryRole].defaultPath;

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
    const response = NextResponse.json(
      {
        ok: true,
        redirectTo,
        mustChangePassword,
        user: {
          id: account.id,
          email: account.email,
          fullName: account.fullName,
          roles: account.roles,
          primaryRole,
        },
      },
      { headers: NO_STORE_HEADERS }
    );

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
