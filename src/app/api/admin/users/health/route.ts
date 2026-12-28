import { NextResponse } from "next/server";
import { z } from "zod";
import { isBcryptHash } from "@/lib/auth/password-hash";
import { requireActiveApiSession } from "@/lib/auth/session";
import {
  createSingleUserAccount,
  type CredentialHandoverRow,
} from "@/lib/data/account-admin-service";
import { getDataRepository } from "@/lib/data/provider";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { canManageUserAccounts } from "@/lib/rbac/permissions";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const HealthActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("lock_all_resigned"),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("create_for_employees"),
    employeeIds: z.array(z.string().trim().min(1)).min(1).max(100),
    mustChangePassword: z.boolean().optional(),
  }),
]);

async function listAllAuthUsersPaginated(
  admin: NonNullable<ReturnType<typeof createSupabaseAdminClient>>
): Promise<Array<{ id: string; email: string }>> {
  const all: Array<{ id: string; email: string }> = [];
  let page = 1;
  const perPage = 1000;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Lỗi đọc auth.users: ${error.message}`);
    const batch = data?.users ?? [];
    for (const u of batch) {
      all.push({ id: u.id, email: String(u.email ?? "") });
    }
    if (batch.length < perPage) break;
    page += 1;
    if (page > 20) break; // Safety cap (20,000 users)
  }
  return all;
}

export async function GET() {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;

  if (!canManageUserAccounts(auth.session)) {
    return NextResponse.json(
      { error: "Chỉ System Admin hoặc Caddie Master mới có quyền kiểm tra đồng bộ tài khoản." },
      { status: 403 }
    );
  }

  try {
    const repo = getDataRepository();
    const [users, employees, { teams }] = await Promise.all([
      repo.listUsersForAdmin(auth.session),
      repo.getRawEmployeesSnapshotForValidation(),
      repo.getOrgMetadata(),
    ]);

    const userById = new Map(users.map((u) => [u.id, u]));
    const teamById = new Map(teams.map((t) => [t.id, t]));

    const employeesWithoutAccount = employees
      .filter((e) => !e.userId && e.employmentStatus !== "resigned")
      .map((e) => ({
        id: e.id,
        employeeCode: e.employeeCode,
        cdCode: e.cdCode,
        fullName: e.fullName,
        teamCode: e.teamId ? teamById.get(e.teamId)?.code ?? null : null,
        employmentStatus: e.employmentStatus,
      }));

    const seenResignedUserIds = new Set<string>();
    const resignedWithActiveAccount = employees
      .filter((e) => e.employmentStatus === "resigned" && e.userId)
      .map((e) => {
        const linked = userById.get(e.userId!);
        if (!linked || !linked.isActive || seenResignedUserIds.has(linked.id)) {
          return null;
        }
        seenResignedUserIds.add(linked.id);
        return {
          employeeId: e.id,
          employeeCode: e.employeeCode,
          cdCode: e.cdCode,
          fullName: e.fullName,
          userId: linked.id,
          email: linked.email,
          roles: linked.roles,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const neverLoggedInCount = users.filter((u) => !u.lastLoginAt).length;
    const pendingPasswordChangeCount = users.filter(
      (u) => Boolean(u.mustChangePassword)
    ).length;

    let inAuthOnly: Array<{ id: string; email: string }> = [];
    let inPublicOnly: Array<{ id: string; email: string }> = [];
    let authSyncChecked = false;
    let authSyncWarning: string | null = null;

    if (isPostgresConfigured()) {
      const pgClient = getPostgresQueryClient();
      const { data: pgUsers, error: pgErr } = await pgClient
        .from("users")
        .select("id, email, password_hash");
      if (pgErr) {
        throw new Error(`Lỗi kiểm tra tài khoản PostgreSQL: ${pgErr.message}`);
      }
      const rows = Array.isArray(pgUsers) ? pgUsers : [];
      const missingHash = rows
        .filter((u) => !isBcryptHash(u.password_hash as string | null | undefined))
        .map((u) => ({
          id: String(u.id ?? ""),
          email: String(u.email ?? ""),
        }));

      const emailCounts = new Map<string, number>();
      for (const u of rows) {
        const lowerEmail = String(u.email ?? "").trim().toLowerCase();
        if (!lowerEmail) continue;
        emailCounts.set(lowerEmail, (emailCounts.get(lowerEmail) ?? 0) + 1);
      }
      const dupEmails = Array.from(emailCounts.entries())
        .filter(([, count]) => count > 1)
        .map(([email]) => email);

      const warnings: string[] = [];
      if (missingHash.length > 0) {
        warnings.push(
          `Phát hiện ${missingHash.length} tài khoản thiếu hoặc sai định dạng password_hash bcrypt.`
        );
      }
      if (dupEmails.length > 0) {
        warnings.push(
          `Phát hiện ${dupEmails.length} email trùng lặp không phân biệt hoa thường: ${dupEmails.join(", ")}.`
        );
      }

      inAuthOnly = [];
      inPublicOnly = missingHash;
      authSyncChecked = true;
      authSyncWarning = warnings.length > 0 ? warnings.join(" ") : null;
    } else if (isSupabaseConfigured()) {
      const admin = createSupabaseAdminClient();
      if (admin) {
        const authUsers = await listAllAuthUsersPaginated(admin);
        const authById = new Map(authUsers.map((u) => [u.id, u]));
        inAuthOnly = authUsers.filter((au) => !userById.has(au.id));
        inPublicOnly = users
          .filter((pu) => !authById.has(pu.id))
          .map((pu) => ({ id: pu.id, email: pu.email }));
        authSyncChecked = true;
      } else {
        authSyncWarning =
          "Chưa cấu hình SUPABASE_SERVICE_ROLE_KEY nên chưa đối chiếu được auth.users.";
      }
    }

    return NextResponse.json(
      {
        data: {
          employeesWithoutAccount,
          resignedWithActiveAccount,
          neverLoggedInCount,
          pendingPasswordChangeCount,
          authSyncAnomalies: {
            checked: authSyncChecked,
            warning: authSyncWarning,
            inAuthOnly,
            inPublicOnly,
          },
        },
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi kiểm tra đồng bộ.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;

  if (!canManageUserAccounts(auth.session)) {
    return NextResponse.json(
      { error: "Chỉ System Admin hoặc Caddie Master mới có quyền thực hiện thao tác đồng bộ tài khoản." },
      { status: 403 }
    );
  }

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
    }
    const parsed = HealthActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const repo = getDataRepository();
    const [users, employees] = await Promise.all([
      repo.listUsersForAdmin(auth.session),
      repo.getRawEmployeesSnapshotForValidation(),
    ]);

    if (parsed.data.action === "lock_all_resigned") {
      const userById = new Map(users.map((u) => [u.id, u]));
      const targets = employees
        .filter((e) => e.employmentStatus === "resigned" && e.userId)
        .map((e) => userById.get(e.userId!))
        .filter((u): u is NonNullable<typeof u> => Boolean(u && u.isActive));

      const uniqueTargets = Array.from(
        new Map(targets.map((u) => [u.id, u])).values()
      );
      const locked: string[] = [];
      const skipped: Array<{ userId: string; email: string; reason: string }> = [];
      const failed: Array<{ userId: string; email: string; error: string }> = [];
      const reason =
        parsed.data.reason ||
        "Khóa tự động tài khoản nhân sự đã nghỉ việc tại Kiểm tra đồng bộ";

      for (const target of uniqueTargets) {
        try {
          await repo.updateUserAccountForAdmin(
            auth.session,
            target.id,
            { isActive: false },
            reason
          );
          locked.push(target.id);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Không thể khóa";
          if (
            msg.startsWith("FORBIDDEN") ||
            msg.includes("tự khóa") ||
            msg.includes("cuối cùng")
          ) {
            skipped.push({
              userId: target.id,
              email: target.email,
              reason: msg.replace(/^FORBIDDEN:\s*/, ""),
            });
          } else {
            failed.push({ userId: target.id, email: target.email, error: msg });
          }
        }
      }

      try {
        await repo.appendAuditLog({
          actor: auth.session,
          action: "ADMIN_LOCK_RESIGNED_ACCOUNTS",
          entityType: "user",
          entityId: "health",
          oldData: null,
          newData: {
            lockedCount: locked.length,
            skippedCount: skipped.length,
            failedCount: failed.length,
            lockedIds: locked,
          },
          reason,
        });
      } catch (auditErr) {
        console.warn("[users/health] Audit log failed:", auditErr);
      }

      return NextResponse.json({
        ok: true,
        summary: { lockedCount: locked.length, skipped, failed },
      });
    }

    // create_for_employees
    const mustChangePassword = parsed.data.mustChangePassword ?? true;
    const empById = new Map(employees.map((e) => [e.id, e]));
    const takenEmails = new Set(users.map((u) => u.email.trim().toLowerCase()));
    if (!isPostgresConfigured() && isSupabaseConfigured()) {
      const admin = createSupabaseAdminClient();
      if (admin) {
        try {
          const authUsers = await listAllAuthUsersPaginated(admin);
          for (const au of authUsers) {
            if (au.email) takenEmails.add(au.email.trim().toLowerCase());
          }
        } catch {
          // Tiếp tục với public.users nếu listUsers lỗi tạm thời
        }
      }
    }
    const credentials: CredentialHandoverRow[] = [];
    const skipped: Array<{ employeeId: string; reason: string }> = [];

    for (const [idx, empId] of Array.from(new Set(parsed.data.employeeIds)).entries()) {
      const emp = empById.get(empId);
      if (!emp) {
        skipped.push({ employeeId: empId, reason: "Không tìm thấy hồ sơ nhân sự." });
        continue;
      }
      if (emp.userId) {
        skipped.push({ employeeId: empId, reason: "Nhân sự đã có tài khoản." });
        continue;
      }
      if (emp.employmentStatus === "resigned") {
        skipped.push({ employeeId: empId, reason: "Nhân sự đã nghỉ việc." });
        continue;
      }

      const cleanCd = emp.cdCode
        ? emp.cdCode.toLowerCase().replace(/[^a-z0-9]/g, "")
        : "";
      const cleanCode = emp.employeeCode.toLowerCase().replace(/[^a-z0-9]/g, "");
      const rawLocal = cleanCd
        ? `cd${cleanCd}`
        : cleanCode
          ? `nv.${cleanCode}`
          : `nv.${idx + 1}`;
      let email = `${rawLocal}@dgl.vn`;
      let suffix = 1;
      while (takenEmails.has(email)) {
        email = `${rawLocal}.${suffix}@dgl.vn`;
        suffix += 1;
      }

      try {
        const created = await createSingleUserAccount(auth.session, {
          email,
          fullName: emp.fullName,
          roles: ["caddy_employee"],
          employeeId: emp.id,
          passwordMode: "random",
          mustChangePassword,
          isActive: true,
          reason: "Tạo nhanh tài khoản từ tab Kiểm tra đồng bộ",
        });
        takenEmails.add(email);
        credentials.push({
          userId: created.user.id,
          email: created.user.email,
          fullName: created.user.fullName,
          cdCode: created.cdCode,
          employeeCode: created.employeeCode,
          temporaryPassword: created.temporaryPassword,
          mustChangePassword,
        });
      } catch (err) {
        skipped.push({
          employeeId: empId,
          reason:
            err instanceof Error
              ? err.message.replace(/^(FORBIDDEN|CONFLICT|NOT_FOUND):\s*/, "")
              : "Lỗi tạo tài khoản",
        });
      }
    }

    try {
      await repo.appendAuditLog({
        actor: auth.session,
        action: "ADMIN_CREATE_USER",
        entityType: "user",
        entityId: "health-batch",
        oldData: null,
        newData: {
          createdCount: credentials.length,
          skippedCount: skipped.length,
          createdUserIds: credentials.map((c) => c.userId),
        },
        reason: `Tạo nhanh ${credentials.length} tài khoản cho nhân sự chưa có tài khoản`,
      });
    } catch (auditErr) {
      console.warn("[users/health] Batch audit log failed:", auditErr);
    }

    return NextResponse.json(
      {
        ok: true,
        summary: { createdCount: credentials.length, skipped },
        credentials,
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Thao tác đồng bộ thất bại.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
