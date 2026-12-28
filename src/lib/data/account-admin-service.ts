import crypto from "node:crypto";
import { hashPassword } from "@/lib/auth/password-hash";
import {
  generateSecureTemporaryPassword,
  validatePasswordStrength,
} from "@/lib/auth/password-policy";
import { getDataRepository } from "@/lib/data/provider";
import {
  appendAuditLog,
  loadSandboxDb,
  saveSandboxDb,
} from "@/lib/data/repository";
import { rowToUserAccount } from "@/lib/data/supabase-mappers";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import {
  canAssignRole,
  canManageTargetAccount,
  canManageUserAccounts,
} from "@/lib/rbac/permissions";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { RoleCode, SessionUser, UserAccount } from "@/types/domain";

export type SafeUserAccount = Omit<UserAccount, "passwordPlainDemo">;

export interface CreateSingleUserInput {
  email: string;
  fullName: string;
  roles: RoleCode[];
  scopedTeamIds?: string[];
  employeeId?: string | null;
  passwordMode: "random" | "manual";
  manualPassword?: string;
  mustChangePassword?: boolean;
  isActive?: boolean;
  reason?: string;
}

export interface CredentialHandoverRow {
  userId: string;
  email: string;
  fullName: string;
  cdCode: string | null;
  employeeCode: string | null;
  temporaryPassword: string;
  mustChangePassword: boolean;
}

export interface ResetPasswordInput {
  passwordMode: "random" | "manual";
  newPassword?: string;
  mustChangePassword?: boolean;
  reason: string;
}

export interface UpdateUserProfileInput {
  fullName?: string;
  employeeId?: string | null;
  reason?: string;
}

export interface BulkAccountActionInput {
  action: "lock" | "unlock" | "reset_password";
  userIds: string[];
  reason: string;
  mustChangePassword?: boolean;
}

export interface BulkAccountActionResult {
  action: "lock" | "unlock" | "reset_password";
  succeeded: string[];
  skipped: Array<{ userId: string; reason: string }>;
  failed: Array<{ userId: string; error: string }>;
  credentials?: CredentialHandoverRow[];
}

function stripPassword(user: UserAccount): SafeUserAccount {
  const { passwordPlainDemo: _pw, ...safe } = user;
  void _pw;
  return safe;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function resolveInitialPassword(
  mode: "random" | "manual",
  manual?: string
): string {
  if (mode === "manual") {
    const pw = manual ?? "";
    const strength = validatePasswordStrength(pw);
    if (!strength.ok) {
      throw new Error(strength.errors[0]);
    }
    return pw;
  }
  return generateSecureTemporaryPassword(10);
}

function requireServiceRoleClient() {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new Error(
      "Chưa cấu hình SUPABASE_SERVICE_ROLE_KEY trên máy chủ để thực hiện tác vụ quản trị tài khoản."
    );
  }
  return admin;
}

async function fetchSupabaseUserWithRoles(
  admin: SupabaseLikeClient,
  userId: string
): Promise<{
  user: SafeUserAccount;
  employeeCode: string | null;
  cdCode: string | null;
} | null> {
  const [
    { data: userRow, error: uErr },
    { data: roleRows, error: rErr },
    { data: roleDefs, error: rDefErr },
    { data: empRow },
  ] = await Promise.all([
    admin
      .from("users")
      .select(
        "id, email, full_name, is_active, last_login_at, must_change_password, password_changed_at, password_reset_by, password_reset_at, created_at"
      )
      .eq("id", userId)
      .maybeSingle(),
    admin
      .from("user_roles")
      .select("user_id, role_id, scope_team_id")
      .eq("user_id", userId),
    admin.from("roles").select("id, code"),
    admin
      .from("employees")
      .select("id, employee_code, cd_code")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (uErr) throw new Error(`Lỗi đọc tài khoản: ${uErr.message}`);
  if (rErr) throw new Error(`Lỗi đọc vai trò tài khoản: ${rErr.message}`);
  if (rDefErr) throw new Error(`Lỗi đọc danh mục vai trò: ${rDefErr.message}`);
  if (!userRow) return null;

  const roleCodeById = new Map<string, string>();
  if (Array.isArray(roleDefs)) {
    for (const def of roleDefs) {
      if (typeof def.id === "string" && typeof def.code === "string") {
        roleCodeById.set(def.id, def.code);
      }
    }
  }
  const flatRoleRows = (Array.isArray(roleRows) ? roleRows : []).map((row) => {
    const r = row as {
      user_id?: unknown;
      role_id?: unknown;
      scope_team_id?: unknown;
      roles?: { code?: unknown } | Array<{ code?: unknown }> | null;
    };
    return {
      user_id: r.user_id,
      scope_team_id: r.scope_team_id,
      role_code:
        typeof r.role_id === "string"
          ? roleCodeById.get(r.role_id) ?? undefined
          : undefined,
      roles: r.roles,
    };
  });

  return {
    user: rowToUserAccount({
      userRow: userRow as Record<string, unknown>,
      roleRows: flatRoleRows,
      employeeId: (empRow?.id as string | undefined) ?? null,
    }),
    employeeCode: (empRow?.employee_code as string | undefined) ?? null,
    cdCode: (empRow?.cd_code as string | undefined) ?? null,
  };
}

export async function createSingleUserAccount(
  actor: SessionUser,
  input: CreateSingleUserInput
): Promise<{
  user: SafeUserAccount;
  temporaryPassword: string;
  cdCode: string | null;
  employeeCode: string | null;
}> {
  if (!canManageUserAccounts(actor)) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin hoặc Caddie Master mới có quyền tạo tài khoản."
    );
  }

  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Định dạng email không hợp lệ.");
  }
  const fullName = input.fullName.trim();
  if (fullName.length < 2) {
    throw new Error("Họ và tên tài khoản phải có ít nhất 2 ký tự.");
  }
  const uniqueRoles = Array.from(new Set(input.roles));
  if (uniqueRoles.length === 0) {
    throw new Error("Phải chọn ít nhất 1 vai trò cho tài khoản.");
  }
  for (const rc of uniqueRoles) {
    if (!canAssignRole(actor, rc)) {
      throw new Error(
        `FORBIDDEN: Bạn không có quyền gán vai trò "${rc}".`
      );
    }
  }

  const scopedTeamIds = uniqueRoles.includes("caddy_supervisor")
    ? Array.from(new Set((input.scopedTeamIds ?? []).map((id) => id.trim()).filter(Boolean)))
    : [];
  const normalizedEmployeeId = input.employeeId?.trim() || null;
  const mustChangePassword = input.mustChangePassword ?? true;
  const isActive = input.isActive ?? true;
  const password = resolveInitialPassword(input.passwordMode, input.manualPassword);

  if (isPostgresConfigured()) {
    const pgClient = getPostgresQueryClient();
    const escapedEmail = email.replace(/[\\%_]/g, "\\$&");
    const { data: dupEmail } = await pgClient
      .from("users")
      .select("id")
      .ilike!("email", escapedEmail)
      .maybeSingle();
    if (dupEmail) {
      throw new Error(`CONFLICT: Email "${email}" đã tồn tại trên hệ thống.`);
    }

    if (scopedTeamIds.length > 0) {
      const { data: teamRows, error: teamErr } = await pgClient
        .from("teams")
        .select("id")
        .in("id", scopedTeamIds);
      if (teamErr) throw new Error(`Lỗi kiểm tra tổ phụ trách: ${teamErr.message}`);
      const validIds = new Set((teamRows ?? []).map((t) => String(t.id)));
      for (const tid of scopedTeamIds) {
        if (!validIds.has(tid)) {
          throw new Error(`Không tìm thấy tổ phụ trách: ${tid}`);
        }
      }
    }

    let linkedEmp: {
      id: string;
      employee_code: string | null;
      cd_code: string | null;
      user_id: string | null;
    } | null = null;
    if (normalizedEmployeeId) {
      const { data: empRow, error: empErr } = await pgClient
        .from("employees")
        .select("id, employee_code, cd_code, user_id")
        .eq("id", normalizedEmployeeId)
        .maybeSingle();
      if (empErr) throw new Error(`Lỗi kiểm tra nhân sự: ${empErr.message}`);
      if (!empRow) throw new Error("NOT_FOUND: Không tìm thấy hồ sơ nhân sự cần liên kết.");
      if (empRow.user_id) {
        throw new Error("CONFLICT: Hồ sơ nhân sự này đã liên kết với một tài khoản khác.");
      }
      linkedEmp = empRow as {
        id: string;
        employee_code: string | null;
        cd_code: string | null;
        user_id: string | null;
      };
    }

    const { data: roleRows, error: roleListErr } = await pgClient
      .from("roles")
      .select("id, code");
    if (roleListErr) throw new Error(`Lỗi đọc danh mục vai trò: ${roleListErr.message}`);
    const roleIdByCode = new Map<string, string>();
    for (const r of roleRows ?? []) {
      if (typeof r.code === "string" && typeof r.id === "string") {
        roleIdByCode.set(r.code, r.id);
      }
    }

    const newUserId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const nowIso = new Date().toISOString();

    const { error: uInsertErr } = await pgClient.from("users").insert({
      id: newUserId,
      email,
      full_name: fullName,
      password_hash: passwordHash,
      session_version: 1,
      is_active: isActive,
      must_change_password: mustChangePassword,
      password_reset_by: actor.id,
      password_reset_at: nowIso,
      updated_at: nowIso,
    });
    if (uInsertErr) {
      if (uInsertErr.code === "23505" || /duplicate|unique/i.test(uInsertErr.message)) {
        throw new Error(`CONFLICT: Email "${email}" đã tồn tại trên hệ thống.`);
      }
      throw new Error(`Lỗi tạo tài khoản public.users: ${uInsertErr.message}`);
    }

    try {
      const roleInserts: Array<{
        user_id: string;
        role_id: string;
        scope_team_id: string | null;
        assigned_by: string;
      }> = [];
      for (const rc of uniqueRoles) {
        const roleId = roleIdByCode.get(rc);
        if (!roleId) {
          throw new Error(`Không tìm thấy mã vai trò "${rc}" trong cơ sở dữ liệu.`);
        }
        if (rc === "caddy_supervisor" && scopedTeamIds.length > 0) {
          for (const teamId of scopedTeamIds) {
            roleInserts.push({
              user_id: newUserId,
              role_id: roleId,
              scope_team_id: teamId,
              assigned_by: actor.id,
            });
          }
        } else {
          roleInserts.push({
            user_id: newUserId,
            role_id: roleId,
            scope_team_id: null,
            assigned_by: actor.id,
          });
        }
      }
      const { error: urErr } = await pgClient.from("user_roles").insert(roleInserts);
      if (urErr) {
        throw new Error(`Lỗi gán vai trò: ${urErr.message}`);
      }

      if (linkedEmp) {
        const { data: updatedEmp, error: linkErr } = await pgClient
          .from("employees")
          .update({ user_id: newUserId })
          .eq("id", linkedEmp.id)
          .is("user_id", null)
          .select("id");
        if (linkErr) {
          throw new Error(`Lỗi liên kết hồ sơ nhân sự: ${linkErr.message}`);
        }
        if (!updatedEmp || updatedEmp.length === 0) {
          throw new Error(
            "CONFLICT: Hồ sơ nhân sự này vừa được liên kết với một tài khoản khác."
          );
        }
      }
    } catch (stepErr) {
      const { error: delErr } = await pgClient
        .from("users")
        .delete()
        .eq("id", newUserId);
      if (delErr) {
        console.error(
          `[account-admin] CRITICAL rollback failed for postgres user ${newUserId}:`,
          delErr.message
        );
      }
      throw stepErr;
    }

    try {
      await getDataRepository().appendAuditLog({
        actor,
        action: "ADMIN_CREATE_USER",
        entityType: "user",
        entityId: newUserId,
        oldData: null,
        newData: {
          email,
          fullName,
          roles: uniqueRoles,
          scopedTeamIds,
          employeeId: linkedEmp?.id ?? null,
          isActive,
          mustChangePassword,
        },
        reason: input.reason?.trim() || "Tạo tài khoản mới tại /admin/users",
      });
    } catch (auditErr) {
      console.warn("[account-admin] Audit log failed after create user:", auditErr);
    }

    const fetched = await fetchSupabaseUserWithRoles(pgClient, newUserId);
    const safeUser: SafeUserAccount = fetched?.user ?? {
      id: newUserId,
      email,
      fullName,
      roles: uniqueRoles,
      scopedTeamIds,
      employeeId: linkedEmp?.id ?? null,
      isActive,
      lastLoginAt: null,
      mustChangePassword,
      createdAt: nowIso,
    };

    return {
      user: safeUser,
      temporaryPassword: password,
      cdCode: linkedEmp?.cd_code ?? null,
      employeeCode: linkedEmp?.employee_code ?? null,
    };
  }

  if (isSupabaseConfigured()) {
    const admin = requireServiceRoleClient();

    const escapedEmail = email.replace(/[\\%_]/g, "\\$&");
    const { data: dupEmail } = await admin
      .from("users")
      .select("id")
      .ilike("email", escapedEmail)
      .maybeSingle();
    if (dupEmail) {
      throw new Error(`CONFLICT: Email "${email}" đã tồn tại trên hệ thống.`);
    }

    if (scopedTeamIds.length > 0) {
      const { data: teamRows, error: teamErr } = await admin
        .from("teams")
        .select("id")
        .in("id", scopedTeamIds);
      if (teamErr) throw new Error(`Lỗi kiểm tra tổ phụ trách: ${teamErr.message}`);
      const validIds = new Set((teamRows ?? []).map((t) => String(t.id)));
      for (const tid of scopedTeamIds) {
        if (!validIds.has(tid)) {
          throw new Error(`Không tìm thấy tổ phụ trách: ${tid}`);
        }
      }
    }

    let linkedEmp: {
      id: string;
      employee_code: string | null;
      cd_code: string | null;
      user_id: string | null;
    } | null = null;
    if (normalizedEmployeeId) {
      const { data: empRow, error: empErr } = await admin
        .from("employees")
        .select("id, employee_code, cd_code, user_id")
        .eq("id", normalizedEmployeeId)
        .maybeSingle();
      if (empErr) throw new Error(`Lỗi kiểm tra nhân sự: ${empErr.message}`);
      if (!empRow) throw new Error("NOT_FOUND: Không tìm thấy hồ sơ nhân sự cần liên kết.");
      if (empRow.user_id) {
        throw new Error("CONFLICT: Hồ sơ nhân sự này đã liên kết với một tài khoản khác.");
      }
      linkedEmp = empRow;
    }

    const { data: roleRows, error: roleListErr } = await admin
      .from("roles")
      .select("id, code");
    if (roleListErr) throw new Error(`Lỗi đọc danh mục vai trò: ${roleListErr.message}`);
    const roleIdByCode = new Map<string, string>();
    for (const r of roleRows ?? []) {
      if (typeof r.code === "string" && typeof r.id === "string") {
        roleIdByCode.set(r.code, r.id);
      }
    }

    const { data: createdAuth, error: createAuthErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
        ...(isActive ? {} : { ban_duration: "876000h" }),
      });
    if (createAuthErr || !createdAuth?.user) {
      const msg = createAuthErr?.message || "Lỗi không xác định";
      if (/already|registered|exists/i.test(msg)) {
        throw new Error(`CONFLICT: Email "${email}" đã tồn tại trong Supabase Auth.`);
      }
      throw new Error(`Không tạo được tài khoản Auth: ${msg}`);
    }

    const newUserId = createdAuth.user.id;
    try {
      const nowIso = new Date().toISOString();
      const { error: uInsertErr } = await admin.from("users").upsert(
        {
          id: newUserId,
          email,
          full_name: fullName,
          is_active: isActive,
          must_change_password: mustChangePassword,
          password_reset_by: actor.id,
          password_reset_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "id" }
      );
      if (uInsertErr) {
        throw new Error(`Lỗi ghi public.users: ${uInsertErr.message}`);
      }

      const roleInserts: Array<{
        user_id: string;
        role_id: string;
        scope_team_id: string | null;
        assigned_by: string;
      }> = [];
      for (const rc of uniqueRoles) {
        const roleId = roleIdByCode.get(rc);
        if (!roleId) {
          throw new Error(`Không tìm thấy mã vai trò "${rc}" trong cơ sở dữ liệu.`);
        }
        if (rc === "caddy_supervisor" && scopedTeamIds.length > 0) {
          for (const teamId of scopedTeamIds) {
            roleInserts.push({
              user_id: newUserId,
              role_id: roleId,
              scope_team_id: teamId,
              assigned_by: actor.id,
            });
          }
        } else {
          roleInserts.push({
            user_id: newUserId,
            role_id: roleId,
            scope_team_id: null,
            assigned_by: actor.id,
          });
        }
      }
      const { error: urErr } = await admin.from("user_roles").insert(roleInserts);
      if (urErr) {
        throw new Error(`Lỗi gán vai trò: ${urErr.message}`);
      }

      if (linkedEmp) {
        const { data: updatedEmp, error: linkErr } = await admin
          .from("employees")
          .update({ user_id: newUserId })
          .eq("id", linkedEmp.id)
          .is("user_id", null)
          .select("id");
        if (linkErr) {
          throw new Error(`Lỗi liên kết hồ sơ nhân sự: ${linkErr.message}`);
        }
        if (!updatedEmp || updatedEmp.length === 0) {
          throw new Error(
            "CONFLICT: Hồ sơ nhân sự này vừa được liên kết với một tài khoản khác."
          );
        }
      }
    } catch (stepErr) {
      // Rollback auth user để không để lại tài khoản mồ côi
      const { error: delErr } = await admin.auth.admin.deleteUser(newUserId);
      if (delErr) {
        console.error(
          `[account-admin] CRITICAL rollback failed for auth user ${newUserId}:`,
          delErr.message
        );
      }
      throw stepErr;
    }

    try {
      await getDataRepository().appendAuditLog({
        actor,
        action: "ADMIN_CREATE_USER",
        entityType: "user",
        entityId: newUserId,
        oldData: null,
        newData: {
          email,
          fullName,
          roles: uniqueRoles,
          scopedTeamIds,
          employeeId: linkedEmp?.id ?? null,
          isActive,
          mustChangePassword,
        },
        reason: input.reason?.trim() || "Tạo tài khoản mới tại /admin/users",
      });
    } catch (auditErr) {
      console.warn("[account-admin] Audit log failed after create user:", auditErr);
    }

    const fetched = await fetchSupabaseUserWithRoles(
      admin as unknown as SupabaseLikeClient,
      newUserId
    );
    const safeUser: SafeUserAccount = fetched?.user ?? {
      id: newUserId,
      email,
      fullName,
      roles: uniqueRoles,
      scopedTeamIds,
      employeeId: linkedEmp?.id ?? null,
      isActive,
      lastLoginAt: null,
      mustChangePassword,
      createdAt: new Date().toISOString(),
    };

    return {
      user: safeUser,
      temporaryPassword: password,
      cdCode: linkedEmp?.cd_code ?? null,
      employeeCode: linkedEmp?.employee_code ?? null,
    };
  }

  // Sandbox mode
  const db = loadSandboxDb();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error(`CONFLICT: Email "${email}" đã tồn tại trên hệ thống.`);
  }
  if (scopedTeamIds.length > 0) {
    const validTeamIds = new Set(db.teams.map((t) => t.id));
    for (const tid of scopedTeamIds) {
      if (!validTeamIds.has(tid)) {
        throw new Error(`Không tìm thấy tổ phụ trách: ${tid}`);
      }
    }
  }

  let linkedEmp = null as (typeof db.employees)[number] | null;
  if (normalizedEmployeeId) {
    const found = db.employees.find((e) => e.id === normalizedEmployeeId);
    if (!found) throw new Error("NOT_FOUND: Không tìm thấy hồ sơ nhân sự cần liên kết.");
    if (found.userId) {
      throw new Error("CONFLICT: Hồ sơ nhân sự này đã liên kết với một tài khoản khác.");
    }
    linkedEmp = found;
  }

  const newUserId = `usr-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();
  const newUser: UserAccount = {
    id: newUserId,
    email,
    fullName,
    roles: uniqueRoles,
    scopedTeamIds,
    employeeId: linkedEmp?.id ?? null,
    isActive,
    lastLoginAt: null,
    mustChangePassword,
    passwordChangedAt: null,
    passwordResetBy: actor.id,
    passwordResetAt: nowIso,
    createdAt: nowIso,
    passwordPlainDemo: password,
  };

  db.users.unshift(newUser);
  if (linkedEmp) {
    linkedEmp.userId = newUserId;
  }
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "ADMIN_CREATE_USER",
    entityType: "user",
    entityId: newUserId,
    oldData: null,
    newData: {
      email,
      fullName,
      roles: uniqueRoles,
      scopedTeamIds,
      employeeId: linkedEmp?.id ?? null,
      isActive,
      mustChangePassword,
    },
    reason: input.reason?.trim() || "Tạo tài khoản mới tại /admin/users",
  });

  return {
    user: stripPassword(newUser),
    temporaryPassword: password,
    cdCode: linkedEmp?.cdCode ?? null,
    employeeCode: linkedEmp?.employeeCode ?? null,
  };
}

export async function resetUserPasswordForAdmin(
  actor: SessionUser,
  targetUserId: string,
  input: ResetPasswordInput
): Promise<CredentialHandoverRow> {
  if (!canManageUserAccounts(actor)) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin hoặc Caddie Master mới có quyền reset mật khẩu."
    );
  }
  if (targetUserId === actor.id) {
    throw new Error(
      "FORBIDDEN: Không thể tự reset mật khẩu tài khoản của chính mình tại đây. Vui lòng sử dụng trang Đổi mật khẩu."
    );
  }
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new Error("Vui lòng nhập lý do reset mật khẩu (tối thiểu 3 ký tự).");
  }

  const mustChangePassword = input.mustChangePassword ?? true;
  const newPassword = resolveInitialPassword(input.passwordMode, input.newPassword);
  const nowIso = new Date().toISOString();

  if (isPostgresConfigured()) {
    const pgClient = getPostgresQueryClient();
    const targetInfo = await fetchSupabaseUserWithRoles(pgClient, targetUserId);
    if (!targetInfo) {
      throw new Error("Không tìm thấy tài khoản.");
    }
    if (!canManageTargetAccount(actor, targetInfo.user.roles)) {
      throw new Error(
        "FORBIDDEN: Chỉ System Admin mới có quyền reset mật khẩu tài khoản System Admin."
      );
    }

    const passwordHash = await hashPassword(newPassword);
    let updatedSv = false;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { data: svRow, error: svErr } = await pgClient
        .from("users")
        .select("session_version")
        .eq("id", targetUserId)
        .maybeSingle();
      if (svErr) {
        throw new Error(`Lỗi đọc trạng thái phiên tài khoản: ${svErr.message}`);
      }
      if (!svRow) {
        throw new Error("Không tìm thấy tài khoản.");
      }
      const rawSv = Number(svRow.session_version ?? 1);
      const currentSv = Number.isInteger(rawSv) && rawSv >= 1 ? rawSv : 1;
      const nextSv = currentSv + 1;

      const { data: updatedRows, error: userErr } = await pgClient
        .from("users")
        .update({
          password_hash: passwordHash,
          session_version: nextSv,
          must_change_password: mustChangePassword,
          password_reset_by: actor.id,
          password_reset_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", targetUserId)
        .eq("session_version", currentSv)
        .select("id, session_version");
      if (userErr) {
        throw new Error(`Không thể reset mật khẩu trên PostgreSQL: ${userErr.message}`);
      }
      if (Array.isArray(updatedRows) && updatedRows.length > 0) {
        updatedSv = true;
        break;
      }
    }
    if (!updatedSv) {
      throw new Error(
        "CONFLICT: Phiên tài khoản đang được cập nhật đồng thời. Vui lòng thử lại."
      );
    }

    try {
      await getDataRepository().appendAuditLog({
        actor,
        action: "ADMIN_RESET_PASSWORD",
        entityType: "user",
        entityId: targetUserId,
        oldData: null,
        newData: { mustChangePassword, passwordResetAt: nowIso },
        reason,
      });
    } catch (auditErr) {
      console.warn("[account-admin] Audit log failed after reset password:", auditErr);
    }

    return {
      userId: targetUserId,
      email: targetInfo.user.email,
      fullName: targetInfo.user.fullName,
      cdCode: targetInfo.cdCode,
      employeeCode: targetInfo.employeeCode,
      temporaryPassword: newPassword,
      mustChangePassword,
    };
  }

  if (isSupabaseConfigured()) {
    const admin = requireServiceRoleClient();
    const targetInfo = await fetchSupabaseUserWithRoles(
      admin as unknown as SupabaseLikeClient,
      targetUserId
    );
    if (!targetInfo) {
      throw new Error("Không tìm thấy tài khoản.");
    }
    if (!canManageTargetAccount(actor, targetInfo.user.roles)) {
      throw new Error(
        "FORBIDDEN: Chỉ System Admin mới có quyền reset mật khẩu tài khoản System Admin."
      );
    }

    const { error: authErr } = await admin.auth.admin.updateUserById(
      targetUserId,
      { password: newPassword }
    );
    if (authErr) {
      throw new Error(`Không thể reset mật khẩu trên Supabase Auth: ${authErr.message}`);
    }

    const { error: userErr } = await admin
      .from("users")
      .update({
        must_change_password: mustChangePassword,
        password_reset_by: actor.id,
        password_reset_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", targetUserId);
    if (userErr) {
      throw new Error(`Đã đổi mật khẩu Auth nhưng lỗi cập nhật trạng thái: ${userErr.message}`);
    }

    try {
      await getDataRepository().appendAuditLog({
        actor,
        action: "ADMIN_RESET_PASSWORD",
        entityType: "user",
        entityId: targetUserId,
        oldData: null,
        newData: { mustChangePassword, passwordResetAt: nowIso },
        reason,
      });
    } catch (auditErr) {
      console.warn("[account-admin] Audit log failed after reset password:", auditErr);
    }

    return {
      userId: targetUserId,
      email: targetInfo.user.email,
      fullName: targetInfo.user.fullName,
      cdCode: targetInfo.cdCode,
      employeeCode: targetInfo.employeeCode,
      temporaryPassword: newPassword,
      mustChangePassword,
    };
  }

  // Sandbox mode
  const db = loadSandboxDb();
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) {
    throw new Error("Không tìm thấy tài khoản.");
  }
  if (!canManageTargetAccount(actor, target.roles)) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin mới có quyền reset mật khẩu tài khoản System Admin."
    );
  }

  target.passwordPlainDemo = newPassword;
  target.mustChangePassword = mustChangePassword;
  target.passwordResetBy = actor.id;
  target.passwordResetAt = nowIso;
  saveSandboxDb(db);

  const emp = target.employeeId
    ? db.employees.find((e) => e.id === target.employeeId)
    : null;

  appendAuditLog({
    actor,
    action: "ADMIN_RESET_PASSWORD",
    entityType: "user",
    entityId: target.id,
    oldData: null,
    newData: { mustChangePassword, passwordResetAt: nowIso },
    reason,
  });

  return {
    userId: target.id,
    email: target.email,
    fullName: target.fullName,
    cdCode: emp?.cdCode ?? null,
    employeeCode: emp?.employeeCode ?? null,
    temporaryPassword: newPassword,
    mustChangePassword,
  };
}

export async function updateUserProfileForAdmin(
  actor: SessionUser,
  targetUserId: string,
  input: UpdateUserProfileInput
): Promise<SafeUserAccount> {
  if (!canManageUserAccounts(actor)) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin hoặc Caddie Master mới có quyền sửa thông tin tài khoản."
    );
  }

  const trimmedName =
    input.fullName !== undefined ? input.fullName.trim() : undefined;
  if (trimmedName !== undefined && trimmedName.length < 2) {
    throw new Error("Họ và tên phải có ít nhất 2 ký tự.");
  }
  const hasEmployeeChange = input.employeeId !== undefined;
  const normalizedNextEmpId = hasEmployeeChange
    ? input.employeeId?.trim() || null
    : undefined;

  if (isPostgresConfigured()) {
    const pgClient = getPostgresQueryClient();
    const targetInfo = await fetchSupabaseUserWithRoles(pgClient, targetUserId);
    if (!targetInfo) throw new Error("Không tìm thấy tài khoản.");
    if (!canManageTargetAccount(actor, targetInfo.user.roles)) {
      throw new Error(
        "FORBIDDEN: Chỉ System Admin mới có quyền sửa thông tin tài khoản System Admin."
      );
    }

    const oldEmpId = targetInfo.user.employeeId;
    const willChangeEmp =
      hasEmployeeChange && normalizedNextEmpId !== oldEmpId;
    if (willChangeEmp && normalizedNextEmpId) {
      const { data: nextEmp, error: empErr } = await pgClient
        .from("employees")
        .select("id, user_id")
        .eq("id", normalizedNextEmpId)
        .maybeSingle();
      if (empErr) throw new Error(`Lỗi kiểm tra nhân sự: ${empErr.message}`);
      if (!nextEmp) throw new Error("NOT_FOUND: Không tìm thấy hồ sơ nhân sự.");
      if (nextEmp.user_id && nextEmp.user_id !== targetUserId) {
        throw new Error(
          "CONFLICT: Hồ sơ nhân sự này đã liên kết với một tài khoản khác."
        );
      }
    }

    const oldData = {
      fullName: targetInfo.user.fullName,
      employeeId: oldEmpId,
    };

    if (trimmedName !== undefined && trimmedName !== targetInfo.user.fullName) {
      const { error: uErr } = await pgClient
        .from("users")
        .update({ full_name: trimmedName, updated_at: new Date().toISOString() })
        .eq("id", targetUserId);
      if (uErr) throw new Error(`Lỗi cập nhật họ tên: ${uErr.message}`);
    }

    if (willChangeEmp) {
      if (oldEmpId) {
        const { error: unlinkErr } = await pgClient
          .from("employees")
          .update({ user_id: null })
          .eq("id", oldEmpId)
          .eq("user_id", targetUserId);
        if (unlinkErr) {
          throw new Error(`Lỗi gỡ liên kết nhân sự cũ: ${unlinkErr.message}`);
        }
      }
      if (normalizedNextEmpId) {
        const { data: linkedRows, error: linkErr } = await pgClient
          .from("employees")
          .update({ user_id: targetUserId })
          .eq("id", normalizedNextEmpId)
          .is("user_id", null)
          .select("id");
        if (linkErr || !linkedRows || linkedRows.length === 0) {
          if (oldEmpId) {
            const { data: restoredRows, error: restoreErr } = await pgClient
              .from("employees")
              .update({ user_id: targetUserId })
              .eq("id", oldEmpId)
              .is("user_id", null)
              .select("id");
            if (restoreErr || !restoredRows || restoredRows.length === 0) {
              console.error(
                `[account-admin] CRITICAL failed to restore employee link ${oldEmpId} -> ${targetUserId}:`,
                restoreErr?.message ?? "row not restored"
              );
              throw new Error(
                "Lỗi liên kết nhân sự mới và không thể tự động khôi phục liên kết nhân sự cũ. Vui lòng kiểm tra lại hồ sơ nhân sự."
              );
            }
          }
          if (linkErr) throw new Error(`Lỗi liên kết nhân sự: ${linkErr.message}`);
          throw new Error(
            "CONFLICT: Hồ sơ nhân sự này vừa được liên kết với một tài khoản khác."
          );
        }
      }
    }

    const refreshed = await fetchSupabaseUserWithRoles(pgClient, targetUserId);
    const updatedUser: SafeUserAccount = refreshed?.user ?? {
      ...targetInfo.user,
      ...(trimmedName !== undefined ? { fullName: trimmedName } : {}),
      ...(willChangeEmp ? { employeeId: normalizedNextEmpId ?? null } : {}),
    };

    try {
      await getDataRepository().appendAuditLog({
        actor,
        action: "ADMIN_UPDATE_USER_PROFILE",
        entityType: "user",
        entityId: targetUserId,
        oldData,
        newData: {
          fullName: updatedUser.fullName,
          employeeId: updatedUser.employeeId,
        },
        reason: input.reason?.trim() || "Cập nhật thông tin tài khoản tại /admin/users",
      });
    } catch (auditErr) {
      console.warn("[account-admin] Audit log failed after profile update:", auditErr);
    }

    return updatedUser;
  }

  if (isSupabaseConfigured()) {
    const admin = requireServiceRoleClient();
    const targetInfo = await fetchSupabaseUserWithRoles(
      admin as unknown as SupabaseLikeClient,
      targetUserId
    );
    if (!targetInfo) throw new Error("Không tìm thấy tài khoản.");
    if (!canManageTargetAccount(actor, targetInfo.user.roles)) {
      throw new Error(
        "FORBIDDEN: Chỉ System Admin mới có quyền sửa thông tin tài khoản System Admin."
      );
    }

    // Validate employeeId TRƯỚC khi ghi bất kỳ thay đổi nào để tránh partial commit
    const oldEmpId = targetInfo.user.employeeId;
    const willChangeEmp =
      hasEmployeeChange && normalizedNextEmpId !== oldEmpId;
    if (willChangeEmp && normalizedNextEmpId) {
      const { data: nextEmp, error: empErr } = await admin
        .from("employees")
        .select("id, user_id")
        .eq("id", normalizedNextEmpId)
        .maybeSingle();
      if (empErr) throw new Error(`Lỗi kiểm tra nhân sự: ${empErr.message}`);
      if (!nextEmp) throw new Error("NOT_FOUND: Không tìm thấy hồ sơ nhân sự.");
      if (nextEmp.user_id && nextEmp.user_id !== targetUserId) {
        throw new Error(
          "CONFLICT: Hồ sơ nhân sự này đã liên kết với một tài khoản khác."
        );
      }
    }

    const oldData = {
      fullName: targetInfo.user.fullName,
      employeeId: oldEmpId,
    };

    if (trimmedName !== undefined && trimmedName !== targetInfo.user.fullName) {
      const { error: uErr } = await admin
        .from("users")
        .update({ full_name: trimmedName, updated_at: new Date().toISOString() })
        .eq("id", targetUserId);
      if (uErr) throw new Error(`Lỗi cập nhật họ tên: ${uErr.message}`);

      const { error: authMetaErr } = await admin.auth.admin.updateUserById(
        targetUserId,
        { user_metadata: { full_name: trimmedName } }
      );
      if (authMetaErr) {
        console.warn(
          "[account-admin] Failed to sync full_name to Auth metadata:",
          authMetaErr.message
        );
      }
    }

    if (willChangeEmp) {
      if (oldEmpId) {
        const { error: unlinkErr } = await admin
          .from("employees")
          .update({ user_id: null })
          .eq("id", oldEmpId)
          .eq("user_id", targetUserId);
        if (unlinkErr) {
          throw new Error(`Lỗi gỡ liên kết nhân sự cũ: ${unlinkErr.message}`);
        }
      }
      if (normalizedNextEmpId) {
        const { data: linkedRows, error: linkErr } = await admin
          .from("employees")
          .update({ user_id: targetUserId })
          .eq("id", normalizedNextEmpId)
          .is("user_id", null)
          .select("id");
        if (linkErr || !linkedRows || linkedRows.length === 0) {
          // Khôi phục liên kết cũ nếu thất bại
          if (oldEmpId) {
            await admin
              .from("employees")
              .update({ user_id: targetUserId })
              .eq("id", oldEmpId)
              .is("user_id", null);
          }
          if (linkErr) throw new Error(`Lỗi liên kết nhân sự: ${linkErr.message}`);
          throw new Error(
            "CONFLICT: Hồ sơ nhân sự này vừa được liên kết với một tài khoản khác."
          );
        }
      }
    }

    const refreshed = await fetchSupabaseUserWithRoles(
      admin as unknown as SupabaseLikeClient,
      targetUserId
    );
    const updatedUser: SafeUserAccount = refreshed?.user ?? {
      ...targetInfo.user,
      ...(trimmedName !== undefined ? { fullName: trimmedName } : {}),
      ...(willChangeEmp ? { employeeId: normalizedNextEmpId ?? null } : {}),
    };

    try {
      await getDataRepository().appendAuditLog({
        actor,
        action: "ADMIN_UPDATE_USER_PROFILE",
        entityType: "user",
        entityId: targetUserId,
        oldData,
        newData: {
          fullName: updatedUser.fullName,
          employeeId: updatedUser.employeeId,
        },
        reason: input.reason?.trim() || "Cập nhật thông tin tài khoản tại /admin/users",
      });
    } catch (auditErr) {
      console.warn("[account-admin] Audit log failed after profile update:", auditErr);
    }

    return updatedUser;
  }

  // Sandbox mode
  const db = loadSandboxDb();
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) throw new Error("Không tìm thấy tài khoản.");
  if (!canManageTargetAccount(actor, target.roles)) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin mới có quyền sửa thông tin tài khoản System Admin."
    );
  }

  const oldData = {
    fullName: target.fullName,
    employeeId: target.employeeId,
  };

  if (trimmedName !== undefined) {
    target.fullName = trimmedName;
  }

  if (hasEmployeeChange) {
    const nextEmpId = normalizedNextEmpId ?? null;
    if (nextEmpId !== target.employeeId) {
      if (nextEmpId) {
        const nextEmp = db.employees.find((e) => e.id === nextEmpId);
        if (!nextEmp) throw new Error("NOT_FOUND: Không tìm thấy hồ sơ nhân sự.");
        if (nextEmp.userId && nextEmp.userId !== target.id) {
          throw new Error("CONFLICT: Hồ sơ nhân sự này đã liên kết với một tài khoản khác.");
        }
        if (target.employeeId) {
          const oldEmp = db.employees.find((e) => e.id === target.employeeId);
          if (oldEmp && oldEmp.userId === target.id) oldEmp.userId = null;
        }
        nextEmp.userId = target.id;
        target.employeeId = nextEmp.id;
      } else {
        if (target.employeeId) {
          const oldEmp = db.employees.find((e) => e.id === target.employeeId);
          if (oldEmp && oldEmp.userId === target.id) oldEmp.userId = null;
        }
        target.employeeId = null;
      }
    }
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "ADMIN_UPDATE_USER_PROFILE",
    entityType: "user",
    entityId: target.id,
    oldData,
    newData: { fullName: target.fullName, employeeId: target.employeeId },
    reason: input.reason?.trim() || "Cập nhật thông tin tài khoản tại /admin/users",
  });

  return stripPassword(target);
}

export async function runBulkAccountAction(
  actor: SessionUser,
  input: BulkAccountActionInput
): Promise<BulkAccountActionResult> {
  if (!canManageUserAccounts(actor)) {
    throw new Error(
      "FORBIDDEN: Chỉ System Admin hoặc Caddie Master mới có quyền thực hiện thao tác tài khoản hàng loạt."
    );
  }
  const uniqueIds = Array.from(
    new Set(input.userIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    throw new Error("Chưa chọn tài khoản nào.");
  }
  if (uniqueIds.length > 200) {
    throw new Error("Mỗi lần thao tác hàng loạt tối đa 200 tài khoản.");
  }
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new Error("Vui lòng nhập lý do thao tác (tối thiểu 3 ký tự).");
  }

  const result: BulkAccountActionResult = {
    action: input.action,
    succeeded: [],
    skipped: [],
    failed: [],
    ...(input.action === "reset_password" ? { credentials: [] } : {}),
  };

  const repo = getDataRepository();
  const currentUsers = await repo.listUsersForAdmin(actor);
  const currentById = new Map(currentUsers.map((u) => [u.id, u]));

  for (const userId of uniqueIds) {
    try {
      const existing = currentById.get(userId);
      if (input.action === "lock" || input.action === "unlock") {
        const nextActive = input.action === "unlock";
        if (!nextActive && userId === actor.id) {
          result.skipped.push({
            userId,
            reason: "Không thể tự khóa tài khoản đang đăng nhập.",
          });
          continue;
        }
        if (existing && existing.isActive === nextActive) {
          result.skipped.push({
            userId,
            reason: nextActive ? "Tài khoản đang hoạt động." : "Tài khoản đã bị khóa từ trước.",
          });
          continue;
        }
        await repo.updateUserAccountForAdmin(
          actor,
          userId,
          { isActive: nextActive },
          reason
        );
        result.succeeded.push(userId);
      } else {
        if (userId === actor.id) {
          result.skipped.push({
            userId,
            reason:
              "Bỏ qua tài khoản của chính bạn. Vui lòng dùng nút 'Đổi mật khẩu' để tự đổi.",
          });
          continue;
        }
        const cred = await resetUserPasswordForAdmin(actor, userId, {
          passwordMode: "random",
          mustChangePassword: input.mustChangePassword ?? true,
          reason,
        });
        result.succeeded.push(userId);
        result.credentials?.push(cred);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Thất bại";
      if (
        msg.startsWith("FORBIDDEN") ||
        msg.includes("tự khóa") ||
        msg.includes("cuối cùng")
      ) {
        result.skipped.push({
          userId,
          reason: msg.replace(/^FORBIDDEN:\s*/, ""),
        });
      } else {
        result.failed.push({ userId, error: msg });
      }
    }
  }

  try {
    await repo.appendAuditLog({
      actor,
      action: "ADMIN_BULK_ACCOUNT_ACTION",
      entityType: "user",
      entityId: "bulk",
      oldData: null,
      newData: {
        bulkAction: input.action,
        totalRequested: uniqueIds.length,
        succeededCount: result.succeeded.length,
        skippedCount: result.skipped.length,
        failedCount: result.failed.length,
        succeededIds: result.succeeded,
        skipped: result.skipped,
        failed: result.failed,
      },
      reason,
    });
  } catch (auditErr) {
    console.warn("[account-admin] Bulk audit log failed:", auditErr);
  }

  return result;
}
