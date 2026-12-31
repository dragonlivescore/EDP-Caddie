import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { addAoaWorksheet, workbookToBuffer } from "@/lib/excel/exceljs-helpers";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import {
  createCycleForUser,
  getAssignmentDetailForUser,
  listAssignmentsForCycle,
  saveAssignmentEvaluationForUser,
  updateAssignmentMilestonesForUser,
} from "@/lib/assessments/repository";
import {
  bulkSyncHireDatesForUser,
  getEmployeeDetailForUser,
  getRawEmployeesSnapshotForValidation,
  listAuditLogsForUser,
  listEmployeesForUser,
  recordAttendanceMarkForUser,
  resetSandboxDatabase,
  submitProfileChangeRequestForUser,
  updateUserAccountForAdmin,
} from "@/lib/data/repository";
import { parseAndValidateHireDateExcel } from "@/lib/excel/employees-excel";
import {
  listNotificationsForUser,
  syncDynamicNotificationsForUser,
} from "@/lib/notifications/repository";
import {
  canAccessAdminPortal,
  canManageIdpForEmployee,
  canWriteOpsForEmployee,
  hasPermission,
  isInPrimaryTeamScope,
  isInUserTeamScope,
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

const LEADER_T1_ACTING_T2: SessionUser = {
  id: "usr-tl-1",
  email: "totruong1@edpcaddie.vn",
  fullName: "Tổ trưởng Tổ 1",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: ["team-t1", "team-t2"],
  primaryTeamId: "team-t1",
  employeeId: "emp-tl-1",
  mode: "sandbox",
};

const LEADER_T2: SessionUser = {
  id: "usr-tl-2",
  email: "totruong2@edpcaddie.vn",
  fullName: "Tổ trưởng Tổ 2",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: ["team-t2"],
  primaryTeamId: "team-t2",
  employeeId: "emp-tl-2",
  mode: "sandbox",
};

const CADDIE_T2: SessionUser = {
  id: "usr-caddy-2",
  email: "caddy02@edpcaddie.vn",
  fullName: "Caddie 02",
  roles: ["caddy_employee"],
  primaryRole: "caddy_employee",
  scopedTeamIds: [],
  primaryTeamId: "team-t2",
  employeeId: "emp-cd-002",
  mode: "sandbox",
};

describe("RBAC multi-role, primary-team restrictions & hire-date Excel sync", () => {
  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  it("enforces acting supervisor matrix: T1 covering T2 can handle ops/view assessments but cannot score T2 or receive T2 notifications", () => {
    // Grant acting coverage of T2 to T1 leader via Admin API/repository
    updateUserAccountForAdmin(
      ADMIN_USER,
      LEADER_T1_ACTING_T2.id,
      { roles: ["caddy_supervisor"], scopedTeamIds: ["team-t1", "team-t2"] },
      "Phân công trực ca hộ Tổ 2"
    );

    const t1Employees = listEmployeesForUser(LEADER_T1_ACTING_T2).filter(
      (e) => e.teamId === "team-t1" && e.id !== LEADER_T1_ACTING_T2.employeeId
    );
    const t2Employees = listEmployeesForUser(LEADER_T1_ACTING_T2).filter(
      (e) => e.teamId === "team-t2" && e.id !== LEADER_T2.employeeId
    );
    expect(t1Employees.length).toBeGreaterThan(0);
    expect(t2Employees.length).toBeGreaterThan(0);

    const t1Emp = t1Employees[0];
    const t2Emp = t2Employees[0];

    // 1. Scope helpers
    expect(isInUserTeamScope(LEADER_T1_ACTING_T2, t2Emp)).toBe(true);
    expect(isInPrimaryTeamScope(LEADER_T1_ACTING_T2, t2Emp)).toBe(false);
    expect(isInPrimaryTeamScope(LEADER_T1_ACTING_T2, t1Emp)).toBe(true);

    // 2. Acting ops & IDP coverage allowed on T2
    expect(canWriteOpsForEmployee(LEADER_T1_ACTING_T2, t2Emp)).toBe(true);
    expect(canManageIdpForEmployee(LEADER_T1_ACTING_T2, t2Emp)).toBe(true);
    const mark = recordAttendanceMarkForUser(LEADER_T1_ACTING_T2, {
      employeeId: t2Emp.id,
      markType: "leave",
      markDate: "2026-12-21",
      note: "Tổ trưởng T1 trực hộ đánh dấu nghỉ",
    });
    expect(mark.employeeId).toBe(t2Emp.id);

    // 3. Assessments: T2 is READ-ONLY for T1 acting supervisor, T1 is writable
    const cycle = createCycleForUser(MASTER_USER, {
      code: "TEST-ACTING-Q4",
      name: "Kỳ kiểm thử trực hộ",
      periodType: "quarterly",
      cycleType: "periodic",
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      selfReviewDeadline: "2026-12-20",
      managerReviewDeadline: "2026-12-28",
      teamIds: ["team-t1", "team-t2"],
      initialStatus: "manager_review",
    });
    const assignments = listAssignmentsForCycle(MASTER_USER, cycle.id);
    const t1Assignment = assignments.find((a) => a.employeeId === t1Emp.id)!;
    const t2Assignment = assignments.find((a) => a.employeeId === t2Emp.id)!;
    expect(t1Assignment).toBeDefined();
    expect(t2Assignment).toBeDefined();

    // T1 supervisor can VIEW T2 detail, but edit flags are false
    const t2Detail = getAssignmentDetailForUser(
      LEADER_T1_ACTING_T2,
      t2Assignment.id
    );
    expect(t2Detail.permissions.canSeeManagerScores).toBe(true);
    expect(t2Detail.permissions.canEditManager).toBe(false);
    expect(t2Detail.permissions.canManageMilestones).toBe(false);

    // Saving manager score on T2 throws FORBIDDEN_ACTING_TEAM_EVAL -> HTTP 403
    let caughtErr: unknown = null;
    try {
      saveAssignmentEvaluationForUser(LEADER_T1_ACTING_T2, t2Assignment.id, {
        responderType: "manager",
        submit: false,
        responses: [],
      });
    } catch (err) {
      caughtErr = err;
    }
    expect(caughtErr).toBeInstanceOf(Error);
    expect((caughtErr as Error).message).toBe("FORBIDDEN_ACTING_TEAM_EVAL");
    const httpResp = handleAssessmentApiError(caughtErr);
    expect(httpResp.status).toBe(403);

    // T1 supervisor CAN still score T1 (primary team)
    const t1Detail = getAssignmentDetailForUser(
      LEADER_T1_ACTING_T2,
      t1Assignment.id
    );
    expect(t1Detail.permissions.canEditManager).toBe(true);
    const savedT1 = saveAssignmentEvaluationForUser(
      LEADER_T1_ACTING_T2,
      t1Assignment.id,
      {
        responderType: "manager",
        submit: false,
        responses: [],
      }
    );
    expect(savedT1.assignment.id).toBe(t1Assignment.id);

    // 4. Onboarding milestone update on T2 is also blocked for T1 acting supervisor
    const onboardCycle = createCycleForUser(MASTER_USER, {
      code: "TEST-ONBOARD-T2",
      name: "Onboarding test trực hộ",
      periodType: "quarterly",
      cycleType: "new_caddie_onboarding",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      selfReviewDeadline: "2026-12-20",
      managerReviewDeadline: "2026-12-30",
      employeeIds: [t2Emp.id],
      initialStatus: "manager_review",
    });
    const onboardAssignments = listAssignmentsForCycle(
      MASTER_USER,
      onboardCycle.id
    );
    expect(() =>
      updateAssignmentMilestonesForUser(
        LEADER_T1_ACTING_T2,
        onboardAssignments[0].id,
        { unlockedMilestones: ["M1_ORIENTATION", "M2_GOLF_BASICS"] }
      )
    ).toThrow("FORBIDDEN_ACTING_TEAM_EVAL");

    // 5. Notifications: T2 profile change request notifies T2 leader, Master, GOM — NOT T1 acting leader!
    submitProfileChangeRequestForUser(
      { ...CADDIE_T2, employeeId: t2Emp.id },
      {
        requestedFields: { phone: "0909888777" },
        note: "Kiểm thử thông báo tổ chính",
      }
    );

    const t1Notifs = listNotificationsForUser(LEADER_T1_ACTING_T2).items;
    const t2Notifs = listNotificationsForUser(LEADER_T2).items;
    const masterNotifs = listNotificationsForUser(MASTER_USER).items;
    const gomNotifs = listNotificationsForUser(GOM_USER).items;

    expect(t1Notifs.some((n) => n.entityType === "profile_change_request")).toBe(
      false
    );
    expect(t2Notifs.some((n) => n.entityType === "profile_change_request")).toBe(
      true
    );
    expect(
      masterNotifs.some((n) => n.entityType === "profile_change_request")
    ).toBe(true);
    expect(gomNotifs.some((n) => n.entityType === "profile_change_request")).toBe(
      true
    );

    // Dynamic assessment_due notification on T2-only cycle must not leak to T1 acting leader
    syncDynamicNotificationsForUser(LEADER_T1_ACTING_T2);
    const t1AfterSync = listNotificationsForUser(LEADER_T1_ACTING_T2).items;
    expect(
      t1AfterSync.some(
        (n) =>
          n.type === "assessment_due" &&
          n.entityId === onboardCycle.id
      )
    ).toBe(false);
  });

  it("allows toggling caddy_assistant and caddy_trainer roles on a caddy_employee account and logs reason", () => {
    const baseUser: SessionUser = { ...CADDIE_T2, roles: ["caddy_employee"] };
    expect(canAccessAdminPortal(baseUser)).toBe(false);
    expect(hasPermission(baseUser, "ops_records:write")).toBe(false);

    // Add caddy_assistant
    const withAssistant = updateUserAccountForAdmin(
      ADMIN_USER,
      CADDIE_T2.id,
      { roles: ["caddy_employee", "caddy_assistant"], scopedTeamIds: [] },
      "Vào đội Hỗ trợ tháng 12"
    );
    expect(withAssistant.roles).toEqual(["caddy_employee", "caddy_assistant"]);
    const assistantSession: SessionUser = {
      ...CADDIE_T2,
      roles: withAssistant.roles,
    };
    expect(canAccessAdminPortal(assistantSession)).toBe(true);
    expect(hasPermission(assistantSession, "ops_records:write")).toBe(true);
    expect(hasPermission(assistantSession, "assessments:evaluate")).toBe(false);

    // Add caddy_trainer
    const withTrainer = updateUserAccountForAdmin(
      ADMIN_USER,
      CADDIE_T2.id,
      { roles: ["caddy_employee", "caddy_trainer"], scopedTeamIds: [] },
      "Chuyển sang đội Trainer"
    );
    const trainerSession: SessionUser = {
      ...CADDIE_T2,
      roles: withTrainer.roles,
    };
    expect(canAccessAdminPortal(trainerSession)).toBe(true);
    expect(hasPermission(trainerSession, "assessments:evaluate")).toBe(true);

    // Remove temporary role -> returns to caddy_employee
    const reverted = updateUserAccountForAdmin(
      ADMIN_USER,
      CADDIE_T2.id,
      { roles: ["caddy_employee"], scopedTeamIds: [] },
      "Rời đội Trainer"
    );
    const revertedSession: SessionUser = {
      ...CADDIE_T2,
      roles: reverted.roles,
    };
    expect(canAccessAdminPortal(revertedSession)).toBe(false);
    expect(hasPermission(revertedSession, "ops_records:write")).toBe(false);
    expect(hasPermission(revertedSession, "assessments:evaluate")).toBe(false);

    // Reason persisted in audit logs
    const logs = listAuditLogsForUser(ADMIN_USER, { action: "UPDATE_USER_RBAC" });
    expect(logs.some((l) => l.reason === "Vào đội Hỗ trợ tháng 12")).toBe(true);
    expect(logs.some((l) => l.reason === "Rời đội Trainer")).toBe(true);
  });

  it("scans Excel hire-date column across messy formats and updates only hireDate", async () => {
    const allEmps = getRawEmployeesSnapshotForValidation();
    const withCd = allEmps.filter((e) => e.cdCode && e.employmentStatus !== "resigned");
    const targetByCode = withCd[0];
    const targetByCd = withCd[1];
    const targetByName = withCd[2];

    const wb = new ExcelJS.Workbook();
    const sheetData = [
      ["DANH SÁCH NHÂN SỰ CADDIE HR"],
      ["MSNV", "SỐ CD", "HỌ VÀ TÊN", "Ngày vào làm"],
      [targetByCode.employeeCode, "", "", "15/03/2023"],
      ["", targetByCd.cdCode ?? "", "", "2022-07-01"],
      ["", "", targetByName.fullName, "20/11/2024"],
      ["GF999999", "999", "Không tồn tại", "01/01/2025"],
    ];
    addAoaWorksheet(wb, "NhanSu", sheetData);
    const buffer = await workbookToBuffer(wb);

    const preview = await parseAndValidateHireDateExcel(buffer, allEmps);
    expect(preview.sheetName).toBe("NhanSu");
    expect(preview.headerRowNumber).toBe(2);
    expect(preview.totalRows).toBe(4);
    expect(preview.updateCount).toBe(3);
    expect(preview.notFoundCount).toBe(1);
    expect(preview.errorCount).toBe(0);

    const matchedByCd = preview.rows.find((r) => r.rowNumber === 4);
    expect(matchedByCd?.matchedBy).toBe("cd_code");
    expect(matchedByCd?.hireDateParsed).toBe("2022-07-01");

    const updates = preview.rows
      .filter((r) => r.status === "valid_update")
      .map((r) => ({
        employeeId: r.matchedEmployeeId!,
        hireDate: r.hireDateParsed!,
      }));

    const prevTeam = targetByCode.teamId;
    const prevGrade = targetByCode.caddieGrade;
    const summary = bulkSyncHireDatesForUser(ADMIN_USER, updates, "Test sync");
    expect(summary.updated).toBe(3);

    const refreshed = getEmployeeDetailForUser(ADMIN_USER, targetByCode.id)!;
    expect(refreshed.employee.hireDate).toBe("2023-03-15");
    expect(refreshed.employee.teamId).toBe(prevTeam);
    expect(refreshed.employee.caddieGrade).toBe(prevGrade);
  });
});
