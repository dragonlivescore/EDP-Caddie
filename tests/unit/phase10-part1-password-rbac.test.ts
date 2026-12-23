import { beforeEach, describe, expect, it } from "vitest";
import {
  generateSecureTemporaryPassword,
  validatePasswordStrength,
} from "@/lib/auth/password-policy";
import {
  authenticateSandboxUser,
  changeSandboxUserPassword,
  listAuditLogsForUser,
  listUsersForAdmin,
  resetSandboxDatabase,
  updateUserAccountForAdmin,
} from "@/lib/data/repository";
import {
  canAssignRole,
  canManageTargetAccount,
  canManageUserAccounts,
  canManageUserRoles,
  hasPermission,
} from "@/lib/rbac/permissions";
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

const CADDIE_USER: SessionUser = {
  id: "usr-cd-01",
  email: "caddie01@edpcaddie.vn",
  fullName: "Caddie 01",
  roles: ["caddy_employee"],
  primaryRole: "caddy_employee",
  scopedTeamIds: [],
  primaryTeamId: "team-t1",
  employeeId: "emp-cd-01",
  mode: "sandbox",
};

describe("Phase 10 Part 1: Password Policy, Split RBAC & Self Change Password", () => {
  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  it("validates password strength rules accurately", () => {
    expect(validatePasswordStrength("Ab1!xyz").ok).toBe(false); // < 8
    expect(validatePasswordStrength("abcdefgh1").ok).toBe(false); // no upper
    expect(validatePasswordStrength("ABCDEFGH1").ok).toBe(false); // no lower
    expect(validatePasswordStrength("Abcdefgh").ok).toBe(false); // no digit
    expect(validatePasswordStrength(" Abcdef1").ok).toBe(false); // leading space
    expect(validatePasswordStrength("Abcdef1\n").ok).toBe(false); // control char
    expect(validatePasswordStrength("Dragon@2026").ok).toBe(true);
  });

  it("generates strong temporary passwords without ambiguous characters", () => {
    for (let i = 0; i < 20; i += 1) {
      const pw = generateSecureTemporaryPassword(12);
      expect(pw.length).toBe(12);
      expect(/[0Oo1lI]/.test(pw)).toBe(false);
      expect(validatePasswordStrength(pw).ok).toBe(true);
    }
  });

  it("splits users:manage (GOM, Master, Admin) vs users:manage_accounts (Master, Admin only)", () => {
    expect(canManageUserRoles(ADMIN_USER)).toBe(true);
    expect(canManageUserRoles(MASTER_USER)).toBe(true);
    expect(canManageUserRoles(GOM_USER)).toBe(true);
    expect(canManageUserRoles(CADDIE_USER)).toBe(false);

    expect(hasPermission(ADMIN_USER, "users:manage_accounts")).toBe(true);
    expect(hasPermission(MASTER_USER, "users:manage_accounts")).toBe(true);
    expect(hasPermission(GOM_USER, "users:manage_accounts")).toBe(false);
    expect(canManageUserAccounts(GOM_USER)).toBe(false);
    expect(canManageUserAccounts(CADDIE_USER)).toBe(false);

    // Role assignment & system_admin target protection
    expect(canAssignRole(ADMIN_USER, "system_admin")).toBe(true);
    expect(canAssignRole(MASTER_USER, "system_admin")).toBe(false);
    expect(canAssignRole(GOM_USER, "system_admin")).toBe(false);
    expect(canAssignRole(GOM_USER, "caddy_master")).toBe(false);
    expect(canAssignRole(MASTER_USER, "caddy_master")).toBe(true);
    expect(canAssignRole(GOM_USER, "caddy_trainer")).toBe(true);

    expect(canManageTargetAccount(ADMIN_USER, ["system_admin"])).toBe(true);
    expect(canManageTargetAccount(MASTER_USER, ["system_admin"])).toBe(false);
    expect(canManageTargetAccount(MASTER_USER, ["caddy_employee"])).toBe(true);
    expect(canManageTargetAccount(GOM_USER, ["caddy_employee"])).toBe(false);
  });

  it("enforces GOM read+role-assign without account lock, and protects system_admin accounts", () => {
    const users = listUsersForAdmin(GOM_USER);
    const cdUser = users.find((u) => u.roles.includes("caddy_employee") && !u.roles.includes("system_admin"))!;
    expect(cdUser).toBeDefined();

    // GOM CAN change non-admin roles
    const updatedRoles = updateUserAccountForAdmin(
      GOM_USER,
      cdUser.id,
      { roles: ["caddy_employee", "caddy_trainer"], scopedTeamIds: [] },
      "GOM bổ sung vai trò Trainer"
    );
    expect(updatedRoles.roles).toContain("caddy_trainer");

    // GOM CANNOT lock/unlock accounts
    expect(() =>
      updateUserAccountForAdmin(GOM_USER, cdUser.id, { isActive: false })
    ).toThrow(/FORBIDDEN/);

    // GOM CANNOT grant system_admin or caddy_master role
    expect(() =>
      updateUserAccountForAdmin(GOM_USER, cdUser.id, {
        roles: ["caddy_employee", "system_admin"],
      })
    ).toThrow(/FORBIDDEN/);
    expect(() =>
      updateUserAccountForAdmin(GOM_USER, cdUser.id, {
        roles: ["caddy_employee", "caddy_master"],
      })
    ).toThrow(/FORBIDDEN/);

    // Caddie Master CAN lock/unlock regular accounts
    const locked = updateUserAccountForAdmin(MASTER_USER, cdUser.id, {
      isActive: false,
    });
    expect(locked.isActive).toBe(false);

    // Caddie Master CANNOT lock or remove role of system_admin
    expect(() =>
      updateUserAccountForAdmin(MASTER_USER, ADMIN_USER.id, { isActive: false })
    ).toThrow(/FORBIDDEN/);
    expect(() =>
      updateUserAccountForAdmin(MASTER_USER, ADMIN_USER.id, {
        roles: ["caddy_employee"],
      })
    ).toThrow(/FORBIDDEN/);

    // System Admin CANNOT self-lock or remove last active system_admin
    expect(() =>
      updateUserAccountForAdmin(ADMIN_USER, ADMIN_USER.id, { isActive: false })
    ).toThrow(/tự khóa/i);
    expect(() =>
      updateUserAccountForAdmin(ADMIN_USER, ADMIN_USER.id, {
        roles: ["caddy_employee"],
      })
    ).toThrow(/cuối cùng/i);
  });

  it("changes sandbox user password, clears mustChangePassword, and never logs password", () => {
    const users = listUsersForAdmin(ADMIN_USER);
    const cdUser = users.find((u) => u.roles.includes("caddy_employee") && u.isActive)!;

    expect(() =>
      changeSandboxUserPassword(cdUser.id, "Wrong@999", "NewPass@2026")
    ).toThrow(/không chính xác/i);

    expect(() =>
      changeSandboxUserPassword(cdUser.id, "Demo@123", "Demo@123")
    ).toThrow(/phải khác/i);

    changeSandboxUserPassword(cdUser.id, "Demo@123", "NewPass@2026");

    // Old password fails, new password succeeds
    expect(authenticateSandboxUser(cdUser.email, "Demo@123")).toBeNull();
    const reauthed = authenticateSandboxUser(cdUser.email, "NewPass@2026");
    expect(reauthed).not.toBeNull();
    expect(reauthed?.mustChangePassword).toBe(false);

    // Audit log recorded WITHOUT plaintext password
    const logs = listAuditLogsForUser(ADMIN_USER, { action: "CHANGE_PASSWORD" });
    expect(logs.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(logs[0]);
    expect(serialized).not.toContain("NewPass@2026");
    expect(serialized).not.toContain("Demo@123");
  });
});
