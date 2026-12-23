import { afterEach, describe, expect, it } from "vitest";
import {
  bulkAssignEmployeesToCycleForUser,
  listCyclesForUser,
} from "@/lib/assessments/repository";
import {
  createEmployeeForUser,
  getAdminDashboardStats,
  getOrgMetadata,
  listEmployeesForUser,
  recordPenaltyForUser,
  resetSandboxDatabase,
  updateEmployeeForUser,
} from "@/lib/data/repository";
import {
  isEdpDashboardWidgetsEnabled,
  isEdpModulesEnabled,
} from "@/lib/feature-flags";
import {
  canAccessAdminPortal,
  canCreateEmployee,
  canEditEmployee,
  canEditPii,
  canVoidOpsRecord,
  canWriteOpsForEmployee,
  hasPermission,
  requiresCdCodeForPosition,
  shouldDisplayCaddieStars,
} from "@/lib/rbac/permissions";
import { getCurrentFeePeriod } from "@/lib/utils";
import type { SessionUser } from "@/types/domain";

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  employeeId: "emp-gom-1",
  mode: "sandbox",
};

const SECRETARY_USER: SessionUser = {
  id: "usr-secretary",
  email: "thuky@edpcaddie.vn",
  fullName: "Phạm Thị Phương (Thư ký Bộ phận)",
  roles: ["department_secretary"],
  primaryRole: "department_secretary",
  scopedTeamIds: [],
  employeeId: null,
  mode: "sandbox",
};

const ORIGINAL_EDP_FLAG = process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES;
const ORIGINAL_DASHBOARD_EDP_FLAG =
  process.env.NEXT_PUBLIC_SHOW_EDP_ON_DASHBOARD;

describe("Phase 1 — Feature Flag, Fee Period 26–25, Thư ký Bộ phận & Dashboard Birthdays", () => {
  afterEach(() => {
    if (ORIGINAL_EDP_FLAG === undefined) {
      delete process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES;
    } else {
      process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES = ORIGINAL_EDP_FLAG;
    }
    if (ORIGINAL_DASHBOARD_EDP_FLAG === undefined) {
      delete process.env.NEXT_PUBLIC_SHOW_EDP_ON_DASHBOARD;
    } else {
      process.env.NEXT_PUBLIC_SHOW_EDP_ON_DASHBOARD =
        ORIGINAL_DASHBOARD_EDP_FLAG;
    }
  });

  it("enables EDP modules by default while keeping Dashboard EDP widgets hidden unless opted in", () => {
    delete process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES;
    delete process.env.NEXT_PUBLIC_SHOW_EDP_ON_DASHBOARD;
    expect(isEdpModulesEnabled()).toBe(true);
    expect(isEdpDashboardWidgetsEnabled()).toBe(false);

    process.env.NEXT_PUBLIC_SHOW_EDP_ON_DASHBOARD = "true";
    expect(isEdpDashboardWidgetsEnabled()).toBe(true);

    process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES = "false";
    expect(isEdpModulesEnabled()).toBe(false);
    expect(isEdpDashboardWidgetsEnabled()).toBe(false);

    process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES = " TRUE ";
    expect(isEdpModulesEnabled()).toBe(true);
    expect(isEdpDashboardWidgetsEnabled()).toBe(true);
  });

  it("computes the 26–25 fee period accurately across boundary dates, year wrap, and leap years", () => {
    const dec22 = getCurrentFeePeriod(new Date(2026, 11, 22));
    expect(dec22.periodKey).toBe("2026-12");
    expect(dec22.startDate).toBe("2026-11-26");
    expect(dec22.endDate).toBe("2026-12-25");
    expect(dec22.rangeLabel).toBe("26/11/2026 – 25/12/2026");

    const dec25 = getCurrentFeePeriod(new Date(2026, 11, 25));
    expect(dec25.periodKey).toBe("2026-12");
    expect(dec25.startDate).toBe("2026-11-26");
    expect(dec25.endDate).toBe("2026-12-25");

    const dec26 = getCurrentFeePeriod(new Date(2026, 11, 26));
    expect(dec26.periodKey).toBe("2027-01");
    expect(dec26.startDate).toBe("2026-12-26");
    expect(dec26.endDate).toBe("2027-01-25");
    expect(dec26.rangeLabel).toBe("26/12/2026 – 25/01/2027");

    const jan10 = getCurrentFeePeriod(new Date(2026, 0, 10));
    expect(jan10.periodKey).toBe("2026-01");
    expect(jan10.startDate).toBe("2025-12-26");
    expect(jan10.endDate).toBe("2026-01-25");
    expect(jan10.rangeLabel).toBe("26/12/2025 – 25/01/2026");

    const leapFeb29 = getCurrentFeePeriod(new Date(2028, 1, 29));
    expect(leapFeb29.periodKey).toBe("2028-03");
    expect(leapFeb29.startDate).toBe("2028-02-26");
    expect(leapFeb29.endDate).toBe("2028-03-25");
    expect(leapFeb29.rangeLabel).toBe("26/02/2028 – 25/03/2028");
  });

  it("enforces strict read-and-export-only permissions for department_secretary", () => {
    resetSandboxDatabase(GOM_USER);
    const allByGom = listEmployeesForUser(GOM_USER);
    const allBySecretary = listEmployeesForUser(SECRETARY_USER);
    const sampleEmp = allByGom.find((e) => Boolean(e.cdCode))!;

    expect(canAccessAdminPortal(SECRETARY_USER)).toBe(true);
    expect(hasPermission(SECRETARY_USER, "employees:read")).toBe(true);
    expect(hasPermission(SECRETARY_USER, "employee_pii:read")).toBe(true);
    expect(hasPermission(SECRETARY_USER, "ops_records:read")).toBe(true);
    expect(hasPermission(SECRETARY_USER, "employee_history:read")).toBe(true);
    expect(hasPermission(SECRETARY_USER, "assessment_total_score:read")).toBe(true);

    expect(canEditEmployee(SECRETARY_USER, sampleEmp)).toBe(false);
    expect(canCreateEmployee(SECRETARY_USER)).toBe(false);
    expect(canEditPii(SECRETARY_USER)).toBe(false);
    expect(hasPermission(SECRETARY_USER, "employees:import_export")).toBe(false);
    expect(canWriteOpsForEmployee(SECRETARY_USER, sampleEmp)).toBe(false);
    expect(
      canVoidOpsRecord(
        SECRETARY_USER,
        { employeeId: sampleEmp.id, recordedBy: GOM_USER.id },
        sampleEmp
      )
    ).toBe(false);
    expect(hasPermission(SECRETARY_USER, "users:manage")).toBe(false);

    expect(allBySecretary.length).toBe(allByGom.length);
    expect(() =>
      updateEmployeeForUser(SECRETARY_USER, sampleEmp.id, { fullName: "Test" })
    ).toThrow(/không có quyền/i);
    expect(() =>
      recordPenaltyForUser(SECRETARY_USER, {
        employeeId: sampleEmp.id,
        incidentDate: "2026-12-22",
        violationContent: "Thử nghiệm quyền ghi",
        penaltyDays: 1,
      })
    ).toThrow(/không có quyền/i);
  });

  it("keeps CD code for SECRETARY position, disables stars, and skips assessment assignment", () => {
    resetSandboxDatabase(GOM_USER);
    expect(requiresCdCodeForPosition("SECRETARY")).toBe(true);
    expect(shouldDisplayCaddieStars("SECRETARY")).toBe(false);

    const { teams, positions } = getOrgMetadata();
    const secretaryPos = positions.find((p) => p.code === "SECRETARY");
    expect(secretaryPos).toBeDefined();

    const teamT3 = teams.find((t) => t.code === "T3")!;
    const secretaryEmp = createEmployeeForUser(GOM_USER, {
      employeeCode: "GF000126",
      cdCode: "935",
      fullName: "Phạm Thị Phương",
      hireDate: "2022-05-01",
      teamId: teamT3.id,
      positionId: secretaryPos!.id,
      contractType: "full_time",
      caddieGrade: null,
      employmentStatus: "active",
    });

    const openCycle = listCyclesForUser(GOM_USER).find((c) => c.status !== "locked");
    expect(openCycle).toBeDefined();
    const res = bulkAssignEmployeesToCycleForUser(GOM_USER, openCycle!.id, [
      secretaryEmp.id,
    ]);
    expect(res.added).toBe(0);
    expect(res.skipped).toBe(1);
  });

  it("returns valid birthdaysThisMonth metadata in getAdminDashboardStats", () => {
    resetSandboxDatabase(GOM_USER);
    const stats = getAdminDashboardStats(GOM_USER);
    expect(stats.birthdaysThisMonth).toBeDefined();
    expect(stats.birthdaysThisMonth.monthNumber).toBeGreaterThanOrEqual(1);
    expect(stats.birthdaysThisMonth.monthNumber).toBeLessThanOrEqual(12);
    expect(
      stats.birthdaysThisMonth.totalWithDob +
        stats.birthdaysThisMonth.missingDobCount
    ).toBe(stats.totalVisibleEmployees);
    for (const item of stats.birthdaysThisMonth.items) {
      expect(item.month).toBe(stats.birthdaysThisMonth.monthNumber);
      expect(item.day).toBeGreaterThanOrEqual(1);
      expect(item.day).toBeLessThanOrEqual(31);
    }
  });
});
