import { beforeEach, describe, expect, it } from "vitest";
import {
  getAdminDashboardStats,
  listEmployeesForUser,
  listUsersForAdmin,
  resetSandboxDatabase,
  updateUserAccountForAdmin,
} from "@/lib/data/repository";
import {
  canAssignRole,
  canManageSupportTeam,
  resolveUserPrimaryTeamId,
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

const LEADER_T2_COVERING_ALL_3: SessionUser = {
  id: "usr-tl-2",
  email: "totruong2@edpcaddie.vn",
  fullName: "Nguyễn Ngọc Duy",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: ["team-t1", "team-t2", "team-t3"],
  primaryTeamId: "team-t2",
  employeeId: "emp-tl-2",
  mode: "sandbox",
};

const LEADER_T2_ONLY: SessionUser = {
  id: "usr-tl-2",
  email: "totruong2@edpcaddie.vn",
  fullName: "Nguyễn Ngọc Duy",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: ["team-t2"],
  primaryTeamId: "team-t2",
  employeeId: "emp-tl-2",
  mode: "sandbox",
};

describe("Supervisor primary team badge & Support Team (caddy_assistant) appointment", () => {
  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  it("resolves primary team Tổ 2 instead of Tổ 1 when T2 supervisor covers all 3 teams", () => {
    const stats = getAdminDashboardStats(LEADER_T2_COVERING_ALL_3);
    const activeTeams = stats.byTeam.filter((t) => t.total > 0);
    expect(activeTeams[0]?.code).toBe("T1");

    const primaryTeamId = resolveUserPrimaryTeamId(LEADER_T2_COVERING_ALL_3);
    expect(primaryTeamId).toBe("team-t2");

    const primaryTeam = stats.byTeam.find((t) => t.teamId === primaryTeamId);
    expect(primaryTeam?.code).toBe("T2");
    expect(primaryTeam?.name).toBe("Tổ 2");
  });

  it("allows Tổ trưởng to list only scoped team users and appoint/revoke caddy_assistant", () => {
    expect(canManageSupportTeam(LEADER_T2_ONLY)).toBe(true);
    expect(canAssignRole(LEADER_T2_ONLY, "caddy_assistant")).toBe(true);
    expect(canAssignRole(LEADER_T2_ONLY, "caddy_trainer")).toBe(false);
    expect(canAssignRole(LEADER_T2_ONLY, "caddy_supervisor")).toBe(false);
    expect(canAssignRole(LEADER_T2_ONLY, "caddy_master")).toBe(false);
    expect(canAssignRole(LEADER_T2_ONLY, "system_admin")).toBe(false);

    const visibleUsers = listUsersForAdmin(LEADER_T2_ONLY);
    expect(visibleUsers.length).toBeGreaterThan(0);

    const allT2Employees = listEmployeesForUser(LEADER_T2_ONLY);
    const t2EmployeeIds = new Set(allT2Employees.map((e) => e.id));
    for (const u of visibleUsers) {
      expect(u.employeeId).toBeTruthy();
      expect(t2EmployeeIds.has(u.employeeId!)).toBe(true);
    }

    // Pick a regular caddie in T2
    const targetCaddieUser = visibleUsers.find(
      (u) =>
        u.id !== LEADER_T2_ONLY.id &&
        u.roles.length === 1 &&
        u.roles[0] === "caddy_employee"
    );
    expect(targetCaddieUser).toBeDefined();

    // Appoint to Team Hỗ trợ (caddy_assistant)
    const promoted = updateUserAccountForAdmin(
      LEADER_T2_ONLY,
      targetCaddieUser!.id,
      { roles: ["caddy_employee", "caddy_assistant"] },
      "Tổ trưởng bổ nhiệm Team Hỗ trợ"
    );
    expect(promoted.roles).toContain("caddy_assistant");
    expect(promoted.roles).toContain("caddy_employee");

    // Revoke Team Hỗ trợ
    const demoted = updateUserAccountForAdmin(
      LEADER_T2_ONLY,
      targetCaddieUser!.id,
      { roles: ["caddy_employee"] },
      "Tổ trưởng gỡ quyền Team Hỗ trợ"
    );
    expect(demoted.roles).not.toContain("caddy_assistant");
    expect(demoted.roles).toEqual(["caddy_employee"]);
  });

  it("blocks Tổ trưởng from assigning other roles, locking accounts, changing teams, or editing out-of-scope users", () => {
    const allUsers = listUsersForAdmin(ADMIN_USER);
    const visibleUsers = listUsersForAdmin(LEADER_T2_ONLY);
    const targetCaddieT2 = visibleUsers.find(
      (u) =>
        u.id !== LEADER_T2_ONLY.id &&
        u.roles.length === 1 &&
        u.roles[0] === "caddy_employee"
    )!;

    // Cannot assign caddy_trainer
    expect(() =>
      updateUserAccountForAdmin(LEADER_T2_ONLY, targetCaddieT2.id, {
        roles: ["caddy_employee", "caddy_trainer"],
      })
    ).toThrow(/FORBIDDEN/);

    // Cannot lock/unlock
    expect(() =>
      updateUserAccountForAdmin(LEADER_T2_ONLY, targetCaddieT2.id, {
        isActive: false,
      })
    ).toThrow(/FORBIDDEN/);

    // Cannot change scopedTeamIds
    expect(() =>
      updateUserAccountForAdmin(LEADER_T2_ONLY, targetCaddieT2.id, {
        roles: ["caddy_employee", "caddy_assistant"],
        scopedTeamIds: ["team-t2"],
      })
    ).toThrow(/FORBIDDEN/);

    // Cannot modify self
    expect(() =>
      updateUserAccountForAdmin(LEADER_T2_ONLY, LEADER_T2_ONLY.id, {
        roles: ["caddy_supervisor", "caddy_assistant"],
      })
    ).toThrow(/FORBIDDEN/);

    // Cannot modify user outside scoped teams (e.g., GOM or T1 caddie)
    const gomUser = allUsers.find((u) => u.roles.includes("gom"))!;
    expect(() =>
      updateUserAccountForAdmin(LEADER_T2_ONLY, gomUser.id, {
        roles: ["gom", "caddy_assistant"],
      })
    ).toThrow(/FORBIDDEN/);

    const visibleIds = new Set(visibleUsers.map((u) => u.id));
    const outOfScopeCaddie = allUsers.find(
      (u) =>
        !visibleIds.has(u.id) &&
        u.roles.length === 1 &&
        u.roles[0] === "caddy_employee"
    );
    if (outOfScopeCaddie) {
      expect(() =>
        updateUserAccountForAdmin(LEADER_T2_ONLY, outOfScopeCaddie.id, {
          roles: ["caddy_employee", "caddy_assistant"],
        })
      ).toThrow(/FORBIDDEN/);
    }
  });
});
