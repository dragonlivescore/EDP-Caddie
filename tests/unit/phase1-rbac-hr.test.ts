import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  getEmployeeDetailForUser,
  getOrgMetadata,
  getRawEmployeesSnapshotForValidation,
  listAuditLogsForUser,
  listEmployeesForUser,
  listPublicCaddies,
  resetSandboxDatabase,
  updateEmployeeForUser,
} from "@/lib/data/repository";
import {
  buildEmployeeExportWorkbook,
  buildEmployeeTemplateWorkbook,
  EXCEL_TEMPLATE_HEADERS,
  parseAndValidateEmployeeExcel,
} from "@/lib/excel/employees-excel";
import {
  canAccessAdminPortal,
  canEditEmployee,
  canViewTalent9Box,
  canViewTotalScore,
  hasPermission,
} from "@/lib/rbac/permissions";
import type { SessionUser } from "@/types/domain";

const ADMIN_USER: SessionUser = {
  id: "usr-admin",
  email: "admin@edpcaddie.vn",
  fullName: "System Admin",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  employeeId: null,
  mode: "sandbox",
};

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Caddie Master",
  roles: ["caddy_manager"],
  primaryRole: "caddy_manager",
  scopedTeamIds: [],
  employeeId: "emp-cm-1",
  mode: "sandbox",
};

const LEADER_T1_USER: SessionUser = {
  id: "usr-tl-1",
  email: "totruong1@edpcaddie.vn",
  fullName: "Tổ trưởng Tổ 1",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: ["team-t1"],
  employeeId: "emp-tl-1",
  mode: "sandbox",
};

const TRAINER_USER: SessionUser = {
  id: "usr-trainer",
  email: "trainer@edpcaddie.vn",
  fullName: "Caddie Trainer",
  roles: ["caddy_trainer"],
  primaryRole: "caddy_trainer",
  scopedTeamIds: [],
  employeeId: "emp-tr-1",
  mode: "sandbox",
};

const ASSISTANT_USER: SessionUser = {
  id: "usr-assistant",
  email: "assistant@edpcaddie.vn",
  fullName: "Caddie Assistant",
  roles: ["caddy_assistant"],
  primaryRole: "caddy_assistant",
  scopedTeamIds: [],
  employeeId: "emp-as-1",
  mode: "sandbox",
};

const HR_USER: SessionUser = {
  id: "usr-hr",
  email: "hr@edpcaddie.vn",
  fullName: "HR",
  roles: ["hr"],
  primaryRole: "hr",
  scopedTeamIds: [],
  employeeId: null,
  mode: "sandbox",
};

const CADDY_001_USER: SessionUser = {
  id: "usr-caddy-1",
  email: "caddy001@edpcaddie.vn",
  fullName: "Caddy 001",
  roles: ["caddy_employee"],
  primaryRole: "caddy_employee",
  scopedTeamIds: [],
  employeeId: "emp-cd-001",
  mode: "sandbox",
};

describe("Phase 1 — 200-Caddie Seed, 7-Role RBAC [Q8], History & Excel", () => {
  it("seeds exactly 200 caddies evenly distributed across Tổ 1–4 with Full-time/Part-time & Grades A/B/C", () => {
    resetSandboxDatabase(ADMIN_USER);

    const allCaddies = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    expect(allCaddies).toHaveLength(200);

    for (const code of ["T1", "T2", "T3", "T4"]) {
      const count = allCaddies.filter((c) => c.teamCode === code).length;
      expect(count).toBe(50);
    }

    expect(allCaddies.some((c) => c.contractType === "full_time")).toBe(true);
    expect(allCaddies.some((c) => c.contractType === "part_time")).toBe(true);
    expect(allCaddies.some((c) => c.caddieGrade === "A")).toBe(true);
    expect(allCaddies.some((c) => c.caddieGrade === "B")).toBe(true);
    expect(allCaddies.some((c) => c.caddieGrade === "C")).toBe(true);
  });

  it("enforces Public View separation: sorted by Bib, zero PII, probation caddies have null stars", () => {
    const pub = listPublicCaddies();
    expect(pub.length).toBeGreaterThanOrEqual(195);
    expect(pub[0].bibNumber).toBe("001");
    expect(pub[1].bibNumber).toBe("002");

    // Ensure zero PII keys leak onto PublicCaddieCard
    const sample = pub[0] as unknown as Record<string, unknown>;
    expect(sample.phone).toBeUndefined();
    expect(sample.dateOfBirth).toBeUndefined();
    expect(sample.adminNotes).toBeUndefined();
    expect(sample.edpTotalScore).toBeUndefined();

    // Probation caddies (CD193..CD200) must have null stars (not 0)
    const cd200 = pub.find((c) => c.bibNumber === "200");
    expect(cd200?.publicSkillStars).toBeNull();
  });

  it("strictly enforces confirmed [Q8] total-score & 9-Box isolation across all 7 roles", () => {
    const masterList = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    const t1List = listEmployeesForUser(LEADER_T1_USER, { onlyCaddies: true });
    const trainerList = listEmployeesForUser(TRAINER_USER, { onlyCaddies: true });
    const assistantList = listEmployeesForUser(ASSISTANT_USER, { onlyCaddies: true });
    const caddyList = listEmployeesForUser(CADDY_001_USER, { onlyCaddies: true });

    // Caddie Master: sees all 200, sees total score, sees 9-Box
    expect(masterList).toHaveLength(200);
    expect(masterList.find((c) => c.id === "emp-cd-001")?.edpTotalScore).not.toBeNull();
    expect(canViewTalent9Box(MASTER_USER)).toBe(true);

    // Tổ trưởng Tổ 1: sees ONLY Tổ 1 (50 caddies), sees total score of Tổ 1, blocked from Tổ 2 & 9-Box
    expect(t1List).toHaveLength(50);
    expect(t1List.every((c) => c.teamCode === "T1")).toBe(true);
    expect(t1List.find((c) => c.id === "emp-cd-001")?.edpTotalScore).not.toBeNull();
    expect(getEmployeeDetailForUser(LEADER_T1_USER, "emp-cd-002")).toBeNull(); // Tổ 2 blocked!
    expect(canViewTalent9Box(LEADER_T1_USER)).toBe(false);
    // SoD: Tổ trưởng cannot edit own HR record
    expect(canEditEmployee(LEADER_T1_USER, { id: "emp-tl-1", teamId: "team-t1" })).toBe(false);

    // Caddie Trainer: NEVER sees total score or PII or 9-Box ([Q8])
    expect(trainerList.every((c) => c.edpTotalScore === null && !c.canViewTotalScore)).toBe(true);
    expect(trainerList.every((c) => c.privateDetails === null)).toBe(true);
    expect(canViewTotalScore(TRAINER_USER, { id: "emp-cd-001", teamId: "team-t1" })).toBe(false);
    expect(canViewTalent9Box(TRAINER_USER)).toBe(false);

    // Caddie Assistant: NEVER sees total score or PII or 9-Box ([Q8])
    expect(assistantList.every((c) => c.edpTotalScore === null && !c.canViewTotalScore)).toBe(true);
    expect(assistantList.every((c) => c.privateDetails === null)).toBe(true);
    expect(canViewTotalScore(ASSISTANT_USER, { id: "emp-cd-001", teamId: "team-t1" })).toBe(false);
    expect(canViewTalent9Box(ASSISTANT_USER)).toBe(false);

    // Caddy Employee: blocked from Admin portal, sees ONLY self, adminNotes stripped
    expect(canAccessAdminPortal(CADDY_001_USER)).toBe(false);
    expect(caddyList).toHaveLength(1);
    expect(caddyList[0].id).toBe("emp-cd-001");
    expect(getEmployeeDetailForUser(CADDY_001_USER, "emp-cd-002")).toBeNull();
    const selfDetail = getEmployeeDetailForUser(CADDY_001_USER, "emp-cd-001");
    expect(selfDetail?.employee.privateDetails?.phone).toBeTruthy();
    expect(selfDetail?.employee.privateDetails?.adminNotes).toBeUndefined();

    // HR: sees PII of all 200, cannot access 9-Box or Audit Log by default
    const hrDetail = getEmployeeDetailForUser(HR_USER, "emp-cd-001");
    expect(hrDetail?.employee.privateDetails?.adminNotes).toBeTruthy();
    expect(canViewTalent9Box(HR_USER)).toBe(false);
    expect(hasPermission(HR_USER, "audit_logs:read")).toBe(false);
  });

  it("appends immutable employee_history and audit_logs on team/grade updates without overwriting history", () => {
    const before = getEmployeeDetailForUser(MASTER_USER, "emp-cd-001");
    const beforeHistCount = before?.history.length ?? 0;

    updateEmployeeForUser(
      MASTER_USER,
      "emp-cd-001",
      { teamId: "team-t2", caddieGrade: "A", positionId: "pos-caddie-a" },
      "Điều chuyển tăng cường Tổ 2 và nâng hạng A"
    );

    const after = getEmployeeDetailForUser(MASTER_USER, "emp-cd-001");
    expect(after?.employee.teamCode).toBe("T2");
    expect(after?.employee.caddieGrade).toBe("A");
    expect(after?.employee.directManagerId).toBe("emp-tl-2");
    expect((after?.history.length ?? 0)).toBeGreaterThanOrEqual(beforeHistCount + 2);
    expect(after?.history.some((h) => h.eventType === "team_change")).toBe(true);
    expect(after?.history.some((h) => h.eventType === "grade_change")).toBe(true);

    const logs = listAuditLogsForUser(ADMIN_USER, { action: "UPDATE_EMPLOYEE" });
    expect(logs.some((l) => l.entityId === "emp-cd-001")).toBe(true);

    // Restore clean seed after mutation test
    resetSandboxDatabase(ADMIN_USER);
  });

  it("validates Excel Import template, catches duplicate code/bib and invalid fields, and scopes Excel export", () => {
    const templateBuf = buildEmployeeTemplateWorkbook();
    const { teams, positions } = getOrgMetadata();
    const existing = getRawEmployeesSnapshotForValidation();

    // Official template itself should validate cleanly with 3 valid inserts
    const templatePreview = parseAndValidateEmployeeExcel(
      templateBuf,
      existing,
      teams,
      positions
    );
    expect(templatePreview.errorCount).toBe(0);
    expect(templatePreview.validInsertCount).toBe(3);

    // Construct a workbook with deliberate errors
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      [...EXCEL_TEMPLATE_HEADERS],
      // Valid new caddie
      ["CD250", "250", "Nguyễn Thị Hoa", "2025-05-01", "T1", "Full-time", "B", "CADDIE_B", "active", "Tiếng Việt, Tiếng Anh", "Vui vẻ", "Nữ", "1998-02-02", "0909250250"],
      // Duplicate code in file
      ["CD250", "251", "Trùng Mã Trong File", "2025-05-01", "T2", "Part-time", "C", "CADDIE_C", "active", "Tiếng Việt", "Điềm đạm", "Nữ", "", ""],
      // Duplicate Bib colliding with existing #001
      ["CD252", "001", "Trùng Số Áo Hệ Thống", "2025-05-01", "T3", "Full-time", "A", "CADDIE_A", "active", "Tiếng Việt", "", "Nam", "", ""],
      // Invalid Team + Invalid Date + Invalid Grade
      ["CD253", "253", "Dòng Lỗi Định Dạng", "not-a-date", "T9", "Full-time", "Z", "", "active", "", "", "", "", ""],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, "Test");
    const badBuf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const preview = parseAndValidateEmployeeExcel(badBuf, existing, teams, positions);
    expect(preview.validInsertCount).toBe(1);
    expect(preview.errorCount).toBe(3);
    expect(preview.rows[1].errors.some((e) => e.includes("Trùng Mã NV"))).toBe(true);
    expect(preview.rows[2].errors.some((e) => e.includes("Số áo"))).toBe(true);
    expect(preview.rows[3].errors.length).toBeGreaterThanOrEqual(3);

    // Verify RBAC scoping on Excel Export headers
    const trainerExport = buildEmployeeExportWorkbook(
      listEmployeesForUser(TRAINER_USER, { onlyCaddies: true }),
      { includePii: false, includeTotalScore: false }
    );
    const parsedTrainer = XLSX.read(trainerExport, { type: "buffer" });
    const trainerHeaders = XLSX.utils.sheet_to_json<string[]>(
      parsedTrainer.Sheets[parsedTrainer.SheetNames[0]],
      { header: 1 }
    )[0];
    expect(trainerHeaders).not.toContain("Điểm tổng EDP");
    expect(trainerHeaders).not.toContain("Số điện thoại");
  });
});
