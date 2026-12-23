import { beforeEach, describe, expect, it } from "vitest";
import {
  createSingleUserAccount,
  resetUserPasswordForAdmin,
  runBulkAccountAction,
  updateUserProfileForAdmin,
} from "@/lib/data/account-admin-service";
import {
  authenticateSandboxUser,
  listAuditLogsForUser,
  listEmployeesForUser,
  listUsersForAdmin,
  resetSandboxDatabase,
} from "@/lib/data/repository";
import type { SessionUser } from "@/types/domain";

const ADMIN_USER: SessionUser = {
  id: "usr-admin",
  email: "admin@edpcaddie.vn",
  fullName: "Hoàng Phi Hùng",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: null,
  mode: "sandbox",
};

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Nguyễn Hoài Nam (Caddie Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: "emp-cm-1",
  mode: "sandbox",
};

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: "emp-gom-1",
  mode: "sandbox",
};

describe("Phase 10 Part 2: Create User, Zero-Visibility Reset & Bulk Actions", () => {
  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  it("creates single accounts for admin & master, blocks GOM and blocks master assigning system_admin", async () => {
    const unlinked = listEmployeesForUser(ADMIN_USER).find((e) => !e.userId)!;
    const created = await createSingleUserAccount(MASTER_USER, {
      email: "new.cd.test@edpcaddie.vn",
      fullName: "Nguyễn Văn Test",
      roles: ["caddy_employee"],
      employeeId: unlinked?.id ?? null,
      passwordMode: "random",
      mustChangePassword: true,
    });
    expect(created.user.email).toBe("new.cd.test@edpcaddie.vn");
    expect(created.temporaryPassword.length).toBeGreaterThanOrEqual(8);
    expect(authenticateSandboxUser(created.user.email, created.temporaryPassword)?.mustChangePassword).toBe(true);

    // Zero-visibility: listUsersForAdmin & AuditLog must not contain temporaryPassword
    const users = listUsersForAdmin(ADMIN_USER);
    expect(JSON.stringify(users)).not.toContain(created.temporaryPassword);
    const logs = listAuditLogsForUser(ADMIN_USER, { action: "ADMIN_CREATE_USER" });
    expect(JSON.stringify(logs[0])).not.toContain(created.temporaryPassword);

    // GOM blocked
    await expect(
      createSingleUserAccount(GOM_USER, {
        email: "gom.create@edpcaddie.vn",
        fullName: "Blocked User",
        roles: ["caddy_employee"],
        passwordMode: "random",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // CD Master cannot create system_admin
    await expect(
      createSingleUserAccount(MASTER_USER, {
        email: "sneaky.admin@edpcaddie.vn",
        fullName: "Sneaky Admin",
        roles: ["system_admin"],
        passwordMode: "random",
      })
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("resets password without exposing old password and enforces system_admin protection", async () => {
    const users = listUsersForAdmin(ADMIN_USER);
    const target = users.find((u) => u.roles.includes("caddy_employee") && !u.roles.includes("system_admin"))!;

    const handover = await resetUserPasswordForAdmin(MASTER_USER, target.id, {
      passwordMode: "random",
      mustChangePassword: true,
      reason: "CD quên mật khẩu tại quầy điều hành",
    });

    expect(authenticateSandboxUser(target.email, "Demo@123")).toBeNull();
    const reauthed = authenticateSandboxUser(target.email, handover.temporaryPassword);
    expect(reauthed?.mustChangePassword).toBe(true);

    const logs = listAuditLogsForUser(ADMIN_USER, { action: "ADMIN_RESET_PASSWORD" });
    expect(JSON.stringify(logs[0])).not.toContain(handover.temporaryPassword);

    // Master cannot reset system_admin
    await expect(
      resetUserPasswordForAdmin(MASTER_USER, ADMIN_USER.id, {
        passwordMode: "random",
        reason: "Thử reset admin",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // GOM cannot reset any account
    await expect(
      resetUserPasswordForAdmin(GOM_USER, target.id, {
        passwordMode: "random",
        reason: "GOM thử reset",
      })
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("updates user profile safely and runs bulk lock/unlock/reset with guardrails", async () => {
    const users = listUsersForAdmin(ADMIN_USER);
    const regular = users.filter(
      (u) => !u.roles.includes("system_admin") && u.isActive
    );
    const targetA = regular[0]!;
    const targetB = regular[1]!;

    const renamed = await updateUserProfileForAdmin(MASTER_USER, targetA.id, {
      fullName: "Tên Đã Cập Nhật",
      reason: "Chuẩn hóa họ tên",
    });
    expect(renamed.fullName).toBe("Tên Đã Cập Nhật");

    // Bulk lock includes ADMIN_USER -> must skip self
    const lockRes = await runBulkAccountAction(ADMIN_USER, {
      action: "lock",
      userIds: [ADMIN_USER.id, targetA.id, targetB.id],
      reason: "Kiểm tra khóa hàng loạt",
    });
    expect(lockRes.succeeded).toContain(targetA.id);
    expect(lockRes.succeeded).toContain(targetB.id);
    expect(lockRes.skipped.some((s) => s.userId === ADMIN_USER.id)).toBe(true);

    // Bulk reset returns one-time credentials (skipping self ADMIN_USER)
    const resetRes = await runBulkAccountAction(ADMIN_USER, {
      action: "reset_password",
      userIds: [ADMIN_USER.id, targetA.id, targetB.id],
      reason: "Cấp lại mật khẩu đầu quý",
      mustChangePassword: true,
    });
    expect(resetRes.skipped.some((s) => s.userId === ADMIN_USER.id)).toBe(true);
    expect(resetRes.credentials?.length).toBe(2);
    for (const c of resetRes.credentials ?? []) {
      expect(c.temporaryPassword.length).toBeGreaterThanOrEqual(8);
    }
  });
});
