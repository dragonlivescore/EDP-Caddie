import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  addAoaWorksheet,
  loadExcelJsWorkbook,
  workbookToBuffer,
  worksheetToMatrix,
} from "@/lib/excel/exceljs-helpers";
import {
  addPenaltySupplementForUser,
  authenticateSandboxUser,
  createEmployeeForUser,
  getEmployeeDetailForUser,
  getOpsStatisticsForUser,
  getOrgMetadata,
  getRawEmployeesSnapshotForValidation,
  listAuditLogsForUser,
  listEmployeesForUser,
  listPublicCaddies,
  recordAttendanceMarkForUser,
  recordPenaltyForUser,
  resetSandboxDatabase,
  updateEmployeeForUser,
  voidOpsRecordForUser,
} from "@/lib/data/repository";
import {
  buildEmployeeExportWorkbook,
  buildEmployeeTemplateWorkbook,
  EXCEL_TEMPLATE_HEADERS,
  parseAndValidateEmployeeExcel,
} from "@/lib/excel/employees-excel";
import { buildOpsStatisticsWorkbook } from "@/lib/excel/ops-excel";
import {
  canAccessAdminPortal,
  canEditEmployee,
  canViewTalent9Box,
  canViewTotalScore,
  hasPermission,
  shouldDisplayCaddieStars,
} from "@/lib/rbac/permissions";
import { normalizeCdCode, sortCdCodeAsc } from "@/lib/utils";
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

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Nguyễn Hoài Nam (Caddie Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
  scopedTeamIds: [],
  employeeId: "emp-cm-1",
  mode: "sandbox",
};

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

const CD_01_USER: SessionUser = {
  id: "usr-caddy-1",
  email: "caddy01@edpcaddie.vn",
  fullName: "CD 01",
  roles: ["caddy_employee"],
  primaryRole: "caddy_employee",
  scopedTeamIds: [],
  employeeId: "emp-cd-01",
  mode: "sandbox",
};

describe("v3.0 Phase 1 & Phase 2 — Mã số CD, GOM/CD Master RBAC, Phạt/Nghỉ/Đổi ca & Excel", () => {
  it("normalizes and sorts Mã số CD accurately (03, 78, 212)", () => {
    expect(normalizeCdCode("3")).toBe("03");
    expect(normalizeCdCode("03")).toBe("03");
    expect(normalizeCdCode("003")).toBe("03");
    expect(normalizeCdCode("CD03")).toBe("03");
    expect(normalizeCdCode("78")).toBe("78");
    expect(normalizeCdCode("078")).toBe("78");
    expect(normalizeCdCode("212")).toBe("212");
    expect(normalizeCdCode("")).toBeNull();

    const sorted = ["212", "10", "03", "78", "01", "100"].sort(sortCdCodeAsc);
    expect(sorted).toEqual(["01", "03", "10", "78", "100", "212"]);
  });

  it("seeds GOM Trần Thị Miên, Caddie Master Nguyễn Hoài Nam, 200 CD & Career Path ceiling at Caddie Master", () => {
    resetSandboxDatabase(ADMIN_USER);

    const gomDetail = getEmployeeDetailForUser(GOM_USER, "emp-gom-1");
    expect(gomDetail?.employee.fullName).toBe("Trần Thị Miên");

    const masterDetail = getEmployeeDetailForUser(GOM_USER, "emp-cm-1");
    expect(masterDetail?.employee.fullName).toBe("Nguyễn Hoài Nam");
    expect(masterDetail?.employee.directManagerId).toBe("emp-gom-1");
    expect(
      masterDetail?.reportingLines.some((rl) => rl.relationshipType === "gom")
    ).toBe(true);

    const { positions, careerPathPositions } = getOrgMetadata();
    expect(positions.some((p) => p.code === "GOM")).toBe(true);
    // Trần Career Path & Cán bộ nguồn chỉ đến Caddie Master, không có GOM
    expect(careerPathPositions.some((p) => p.code === "GOM")).toBe(false);
    expect(careerPathPositions[careerPathPositions.length - 1]?.code).toBe(
      "CADDIE_MASTER"
    );

    const allCaddies = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    // 200 CD (01..200) + 4 Tổ trưởng (201..204) + 3 Trainer (205..207) + 3 Assistant (208..210)
    expect(allCaddies).toHaveLength(210);
    expect(allCaddies[0].cdCode).toBe("01");
    expect(allCaddies[2].cdCode).toBe("03");
    expect(allCaddies[77].cdCode).toBe("78");
    expect(allCaddies[199].cdCode).toBe("200");
    expect(allCaddies[200].cdCode).toBe("201");
    expect(allCaddies[209].cdCode).toBe("210");

    // GOM & CD Master không có số CD; toàn bộ nhân sự bên dưới đều có số CD
    expect(gomDetail?.employee.cdCode).toBeNull();
    expect(masterDetail?.employee.cdCode).toBeNull();
    for (const id of [
      "emp-tl-1",
      "emp-tl-2",
      "emp-tl-3",
      "emp-tl-4",
      "emp-tr-1",
      "emp-tr-2",
      "emp-tr-3",
      "emp-as-1",
      "emp-as-2",
      "emp-as-3",
    ]) {
      expect(allCaddies.some((c) => c.id === id && Boolean(c.cdCode))).toBe(true);
    }

    for (const code of ["T1", "T2", "T3", "T4"]) {
      const teamWithCd = allCaddies.filter((c) => c.teamCode === code);
      expect(teamWithCd).toHaveLength(51); // 50 CD + 1 Tổ trưởng
      expect(
        teamWithCd.filter((c) =>
          ["CADDIE_A", "CADDIE_B", "CADDIE_C"].includes(c.positionCode)
        )
      ).toHaveLength(50);
    }
  });

  it("supports login by Mã số CD (01 / 1 / CD01) as well as email", () => {
    resetSandboxDatabase(ADMIN_USER);

    const byCdPadded = authenticateSandboxUser("01", "Demo@123");
    expect(byCdPadded?.id).toBe("usr-caddy-1");

    const byCdSingleDigit = authenticateSandboxUser("3", "Demo@123");
    expect(byCdSingleDigit?.id).toBe("usr-caddy-3");

    const byLeaderCd = authenticateSandboxUser("201", "Demo@123");
    expect(byLeaderCd?.id).toBe("usr-tl-1");

    const byTrainerCd = authenticateSandboxUser("205", "Demo@123");
    expect(byTrainerCd?.id).toBe("usr-trainer");

    const byAssistantCd = authenticateSandboxUser("208", "Demo@123");
    expect(byAssistantCd?.id).toBe("usr-assistant");

    const byGomEmail = authenticateSandboxUser("gom@edpcaddie.vn", "Demo@123");
    expect(byGomEmail?.id).toBe("usr-gom");
  });

  it("enforces 7-role RBAC (merged HR into CD Master & Tổ trưởng, GOM at top, Q8 score & PII guards)", () => {
    resetSandboxDatabase(ADMIN_USER);

    const gomList = listEmployeesForUser(GOM_USER, { onlyCaddies: true });
    const masterList = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    const t1List = listEmployeesForUser(LEADER_T1_USER, { onlyCaddies: true });
    const trainerList = listEmployeesForUser(TRAINER_USER, { onlyCaddies: true });
    const assistantList = listEmployeesForUser(ASSISTANT_USER, { onlyCaddies: true });
    const cdList = listEmployeesForUser(CD_01_USER, { onlyCaddies: true });

    // GOM & CD Master: full 210 nhân sự có Mã số CD (200 CD + 4 Tổ trưởng + 3 Trainer + 3 Assistant)
    expect(gomList).toHaveLength(210);
    expect(masterList).toHaveLength(210);
    expect(canViewTalent9Box(GOM_USER)).toBe(true);
    expect(canViewTalent9Box(MASTER_USER)).toBe(true);
    expect(hasPermission(GOM_USER, "employee_pii:read")).toBe(true);
    expect(hasPermission(MASTER_USER, "employee_pii:write")).toBe(true);
    expect(hasPermission(GOM_USER, "audit_logs:read")).toBe(true);
    expect(hasPermission(MASTER_USER, "audit_logs:read")).toBe(true);

    // Tổ trưởng Tổ 1: strictly Tổ 1 (50 CD + 1 Tổ trưởng), sees total score of Tổ 1, blocked Tổ 2, PII & 9-Box
    expect(t1List).toHaveLength(51);
    expect(t1List.every((c) => c.teamCode === "T1")).toBe(true);
    expect(t1List.find((c) => c.id === "emp-cd-01")?.edpTotalScore).not.toBeNull();
    expect(getEmployeeDetailForUser(LEADER_T1_USER, "emp-cd-02")).toBeNull();
    expect(canViewTalent9Box(LEADER_T1_USER)).toBe(false);
    expect(canEditEmployee(LEADER_T1_USER, { id: "emp-tl-1", teamId: "team-t1" })).toBe(false);

    // Trainer & Assistant: xem được điểm tổng (trừ Tổ trưởng), nhưng VẪN bị chặn PII của người khác & 9-Box
    expect(
      trainerList
        .filter((c) => c.id !== TRAINER_USER.employeeId)
        .every((c) => c.privateDetails === null)
    ).toBe(true);
    expect(
      assistantList
        .filter((c) => c.id !== ASSISTANT_USER.employeeId)
        .every((c) => c.privateDetails === null)
    ).toBe(true);
    expect(canViewTotalScore(TRAINER_USER, { id: "emp-cd-01", teamId: "team-t1" })).toBe(true);
    expect(canViewTotalScore(ASSISTANT_USER, { id: "emp-cd-01", teamId: "team-t1" })).toBe(true);
    expect(canViewTalent9Box(TRAINER_USER)).toBe(false);
    expect(canViewTalent9Box(ASSISTANT_USER)).toBe(false);

    // CD Master toàn quyền ngang GOM (bao gồm users:manage & approve_final)
    expect(hasPermission(MASTER_USER, "users:manage")).toBe(true);
    expect(hasPermission(MASTER_USER, "assessments:approve_final")).toBe(true);
    expect(hasPermission(MASTER_USER, "assessments:unlock")).toBe(true);

    // Sao chỉ hiển thị với CD (A/B/C), Assistant & Trainer; không hiển thị trên Tổ trưởng/Master/GOM
    expect(shouldDisplayCaddieStars("CADDIE_A")).toBe(true);
    expect(shouldDisplayCaddieStars("CADDIE_ASSISTANT")).toBe(true);
    expect(shouldDisplayCaddieStars("CADDIE_TRAINER")).toBe(true);
    expect(shouldDisplayCaddieStars("TEAM_LEADER")).toBe(false);
    expect(shouldDisplayCaddieStars("CADDIE_MASTER")).toBe(false);
    expect(shouldDisplayCaddieStars("GOM")).toBe(false);

    // CD Employee: self-only, adminNotes stripped, blocked from /admin
    expect(canAccessAdminPortal(CD_01_USER)).toBe(false);
    expect(cdList).toHaveLength(1);
    expect(cdList[0].cdCode).toBe("01");
    expect(getEmployeeDetailForUser(CD_01_USER, "emp-cd-02")).toBeNull();
    const selfDetail = getEmployeeDetailForUser(CD_01_USER, "emp-cd-01");
    expect(selfDetail?.employee.privateDetails?.phone).toBeTruthy();
    expect(selfDetail?.employee.privateDetails?.adminNotes).toBeUndefined();
  });

  it("allows safely reusing Mã số CD after previous CD resigns without mixing history", () => {
    resetSandboxDatabase(ADMIN_USER);

    // Mark CD 05 as resigned
    updateEmployeeForUser(
      MASTER_USER,
      "emp-cd-05",
      { employmentStatus: "resigned" },
      "Nghỉ việc theo nguyện vọng"
    );

    // Assign Mã số CD 05 to a brand new CD
    const { positions } = getOrgMetadata();
    const posC = positions.find((p) => p.code === "CADDIE_C")!;
    const created = createEmployeeForUser(MASTER_USER, {
      cdCode: "5", // auto-normalizes to "05"
      employeeCode: "CD05_NEW",
      fullName: "Nguyễn Thị Mới Tinh",
      hireDate: "2026-12-06",
      teamId: "team-t1",
      positionId: posC.id,
      contractType: "full_time",
      caddieGrade: "C",
      employmentStatus: "probation",
    });

    expect(created.cdCode).toBe("05");
    expect(created.id).not.toBe("emp-cd-05");

    // Old CD's history stays strictly on emp-cd-05
    const oldDetail = getEmployeeDetailForUser(MASTER_USER, "emp-cd-05");
    expect(oldDetail?.employee.employmentStatus).toBe("resigned");
    expect(oldDetail?.history.some((h) => h.eventType === "status_change")).toBe(true);

    resetSandboxDatabase(ADMIN_USER);
  });

  it("records penalties (incident date, violation content, penalty days), direct leave/shift-swap marks (no approval), swap support separation, custom date range & soft void", async () => {
    resetSandboxDatabase(ADMIN_USER);

    // Tổ trưởng Tổ 1 records penalty for CD 01 (Tổ 1) -> allowed
    const pen = recordPenaltyForUser(LEADER_T1_USER, {
      employeeId: "emp-cd-01",
      incidentDate: "2026-12-06",
      violationContent: "Quên kiểm tra gậy putter sau vòng golf",
      penaltyDays: 2,
      notes: "Nhắc nhở tại tổ",
    });
    expect(pen.penaltyDays).toBe(2);
    expect(pen.employeeCdCode).toBe("01");

    // Tổ trưởng Tổ 1 tries to mark CD 02 (Tổ 2) -> FORBIDDEN
    expect(() =>
      recordAttendanceMarkForUser(LEADER_T1_USER, {
        employeeId: "emp-cd-02",
        markType: "leave",
        markDate: "2026-12-06",
      })
    ).toThrow(/không có quyền/i);

    // Trainer tries to record penalty -> FORBIDDEN (read-only)
    expect(() =>
      recordPenaltyForUser(TRAINER_USER, {
        employeeId: "emp-cd-01",
        incidentDate: "2026-12-06",
        violationContent: "Test trainer blocked",
        penaltyDays: 1,
      })
    ).toThrow(/không có quyền/i);

    // Assistant marks shift swap for CD 02 (Tổ 2) with CD 06 as swap partner -> allowed across all teams!
    const swap = recordAttendanceMarkForUser(ASSISTANT_USER, {
      employeeId: "emp-cd-02",
      markType: "shift_swap",
      markDate: "2026-12-06",
      swapPartnerEmployeeId: "emp-cd-06",
      note: "Đổi ca sáng sang chiều",
    });
    expect(swap.swapPartnerCdCode).toBe("06");

    // Verify stats for custom date range (2026-12-06 only)
    const dayStats = getOpsStatisticsForUser(GOM_USER, {
      fromDate: "2026-12-06",
      toDate: "2026-12-06",
    });
    const cd01Day = dayStats.byCaddie.find((c) => c.cdCode === "01")!;
    const cd02Day = dayStats.byCaddie.find((c) => c.cdCode === "02")!;
    const cd06Day = dayStats.byCaddie.find((c) => c.cdCode === "06")!;

    expect(cd01Day.penaltyCount).toBe(1);
    expect(cd01Day.totalPenaltyDays).toBe(2);
    // CD 02 gets +1 shiftSwapCount, CD 06 gets 0 shiftSwapCount and +1 swapSupportCount!
    expect(cd02Day.shiftSwapCount).toBe(1);
    expect(cd06Day.shiftSwapCount).toBe(0);
    expect(cd06Day.swapSupportCount).toBe(1);

    // Monthly filter (November 2026) excludes December 6 records
    const novStats = getOpsStatisticsForUser(GOM_USER, { month: "2026-11" });
    expect(novStats.penalties.every((p) => p.incidentDate.startsWith("2026-11"))).toBe(true);
    expect(novStats.attendanceMarks.every((m) => m.markDate.startsWith("2026-11"))).toBe(true);

    // Soft void the penalty and verify exclusion from totals + Audit Log created
    voidOpsRecordForUser(MASTER_USER, {
      kind: "penalty",
      recordId: pen.id,
      reason: "Ghi nhầm ngày vi phạm",
    });
    const afterVoidStats = getOpsStatisticsForUser(GOM_USER, {
      fromDate: "2026-12-06",
      toDate: "2026-12-06",
    });
    expect(afterVoidStats.byCaddie.find((c) => c.cdCode === "01")?.penaltyCount).toBe(0);
    expect(
      listAuditLogsForUser(GOM_USER, { action: "VOID_PENALTY" }).some(
        (l) => l.entityId === pen.id
      )
    ).toBe(true);

    // Export 3-sheet Ops Excel report
    const decStats = getOpsStatisticsForUser(MASTER_USER, { month: "2026-12" });
    const opsXlsx = await buildOpsStatisticsWorkbook(decStats);
    const parsedOps = await loadExcelJsWorkbook(opsXlsx);
    expect(parsedOps.worksheets.map((ws) => ws.name)).toEqual([
      "TongHop_TheoCD",
      "ChiTiet_Phat",
      "ChiTiet_Nghi_DoiCa",
    ]);

    // Phạt với chế độ "Khác" (nhập thủ công) & Bổ sung xử lý phạt (có lý do >= 10 ký tự)
    const customPen = recordPenaltyForUser(MASTER_USER, {
      employeeId: "emp-cd-01",
      incidentDate: "2026-12-06",
      violationContent: "Không mặc đúng áo mưa quy định khi sân có gió lớn",
      penaltyMode: "custom",
      penaltyDays: 0,
      customHandling: "Nhắc nhở trực tiếp và đào tạo lại SOP thời tiết xấu",
    });
    expect(customPen.penaltyMode).toBe("custom");
    expect(customPen.customHandling).toContain("đào tạo lại SOP");
    expect(customPen.effectivePenaltyDays).toBe(0);

    expect(() =>
      addPenaltySupplementForUser(MASTER_USER, customPen.id, {
        supplementMode: "days",
        additionalPenaltyDays: 1,
        reason: "Ngắn",
      })
    ).toThrow(/tối thiểu 10 ký tự/i);

    const supplemented = addPenaltySupplementForUser(MASTER_USER, customPen.id, {
      supplementMode: "days",
      additionalPenaltyDays: 1.5,
      reason: "Tái phạm cùng lỗi tác phong trang phục trong buổi chiều cùng ngày.",
    });
    expect(supplemented.effectivePenaltyDays).toBe(1.5);
    expect(supplemented.supplements).toHaveLength(1);

    resetSandboxDatabase(ADMIN_USER);
  });

  it("validates Excel template with Mã số CD first, catches active duplicates, and scopes export", async () => {
    resetSandboxDatabase(ADMIN_USER);
    const templateBuf = await buildEmployeeTemplateWorkbook();
    const { teams, positions } = getOrgMetadata();
    const existing = getRawEmployeesSnapshotForValidation();

    const templatePreview = await parseAndValidateEmployeeExcel(
      templateBuf,
      existing,
      teams,
      positions
    );
    expect(templatePreview.errorCount).toBe(0);
    expect(templatePreview.validInsertCount).toBe(3);
    expect(templatePreview.rows[2].cdCode).toBe("213");

    // Workbook with deliberate errors (duplicate Mã số CD in file & collision with CD 03)
    const wb = new ExcelJS.Workbook();
    addAoaWorksheet(wb, "Test", [
      [...EXCEL_TEMPLATE_HEADERS],
      ["250", "Nguyễn Thị Hoa", "CD250", "2025-05-01", "T1", "Full-time", "B", "CADDIE_B", "active", "Tiếng Việt", "Vui vẻ", "Nữ", "1998-02-02", "0909250250"],
      ["250", "Trùng Mã CD Trong File", "CD251", "2025-05-01", "T2", "Part-time", "C", "CADDIE_C", "active", "Tiếng Việt", "", "Nữ", "", ""],
      ["3", "Trùng CD 03 Đang Làm", "CD999", "2025-05-01", "T3", "Full-time", "A", "CADDIE_A", "active", "Tiếng Việt", "", "Nam", "", ""],
      ["253", "Dòng Lỗi Định Dạng", "CD253", "not-a-date", "T9", "Full-time", "Z", "", "active", "", "", "", "", ""],
    ]);
    const badBuf = await workbookToBuffer(wb);

    const preview = await parseAndValidateEmployeeExcel(badBuf, existing, teams, positions);
    expect(preview.validInsertCount).toBe(1);
    expect(preview.errorCount).toBe(3);
    expect(preview.rows[1].errors.some((e) => e.includes("Trùng Mã số CD"))).toBe(true);
    expect(preview.rows[2].errors.some((e) => e.includes('Mã số CD "03"'))).toBe(true);
    expect(preview.rows[3].errors.length).toBeGreaterThanOrEqual(3);

    // Export helper masks PII & Total Score when options explicitly set to false
    const trainerExport = await buildEmployeeExportWorkbook(
      listEmployeesForUser(TRAINER_USER, { onlyCaddies: true }),
      { includePii: false, includeTotalScore: false }
    );
    const parsedTrainer = await loadExcelJsWorkbook(trainerExport);
    const trainerHeaders = worksheetToMatrix(parsedTrainer.worksheets[0]!)[0] as string[];
    expect(trainerHeaders[0]).toBe("Mã số CD");
    expect(trainerHeaders).not.toContain("Điểm tổng EDP");
    expect(trainerHeaders).not.toContain("Số điện thoại");

    // Verify public card projection still keeps zero PII for Phase 7
    const pub = listPublicCaddies();
    expect(pub[0].cdCode).toBe("01");
    expect((pub[0] as unknown as Record<string, unknown>).phone).toBeUndefined();
  });
});
