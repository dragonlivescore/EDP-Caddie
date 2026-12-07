import { describe, expect, it } from "vitest";
import {
  acknowledgeOrAppealAssignmentForUser,
  calibrateAssignmentForUser,
  createCycleForUser,
  getAssignmentDetailForUser,
  getCalibrationOverviewForUser,
  listAssignmentsForCycle,
  listCyclesForUser,
  listFrameworksForUser,
  requestAssignmentRevisionForUser,
  saveAssignmentEvaluationForUser,
  unlockCycleForUser,
  updateCycleStatusForUser,
} from "@/lib/assessments/repository";
import {
  calculateAssessmentScores,
  calculateDiscrepancy,
  validateEvaluationSubmission,
} from "@/lib/assessments/scoring";
import { createDefaultFrameworkV1 } from "@/lib/assessments/seed-phase3";
import {
  getEmployeeDetailForUser,
  listAuditLogsForUser,
  resetSandboxDatabase,
} from "@/lib/data/repository";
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

describe("v3.0 Phase 3 — Khung năng lực, Tính điểm N/A, SoD, Calibration & Quy trình 11 bước", () => {
  it("calculates weighted group & total scores while excluding N/A (never 0)", () => {
    const fw = createDefaultFrameworkV1();
    const allCriteria = fw.groups.flatMap((g) => g.criteria);

    // Group A = 30%, mark A1 = 5, A2 = N/A, rest of A = 3, Groups B-E = 4
    const responses = allCriteria.map((c) => {
      if (c.code === "A1") {
        return { criteriaId: c.id, score: 5 as const, isNa: false, comment: "" };
      }
      if (c.code === "A2") {
        return { criteriaId: c.id, score: null, isNa: true, comment: "" };
      }
      if (c.groupId === "grp-a") {
        return { criteriaId: c.id, score: 3 as const, isNa: false, comment: "" };
      }
      return { criteriaId: c.id, score: 4 as const, isNa: false, comment: "" };
    });

    const summary = calculateAssessmentScores(fw, responses);
    const grpA = summary.groups.find((g) => g.groupCode === "A")!;
    // Group A has 8 criteria; 1 is N/A, so denominator is 7: (5 + 6*3)/7 = 23/7 = 3.29
    expect(grpA.naCriteriaCount).toBe(1);
    expect(grpA.scoredCriteriaCount).toBe(7);
    expect(grpA.score).toBe(3.29);
    // Total = 3.29 * 0.30 + 4.00 * 0.70 = 0.987 + 2.8 = 3.79
    expect(summary.totalScore).toBe(3.79);
  });

  it("requires comment >= 20 chars and >= 1 evidence for scores 1, 2, or 5", () => {
    const fw = createDefaultFrameworkV1();
    const allCriteria = fw.groups.flatMap((g) => g.criteria);
    const baseResponses = allCriteria.map((c) => ({
      criteriaId: c.id,
      score: (c.code === "A1" ? 5 : 3) as 1 | 2 | 3 | 4 | 5,
      isNa: false,
      comment: c.code === "A1" ? "Ngắn quá" : "",
    }));

    const failResult = validateEvaluationSubmission(fw, baseResponses, []);
    expect(failResult.valid).toBe(false);
    expect(failResult.errors.some((e) => e.code === "A1")).toBe(true);

    const fixedResponses = baseResponses.map((r) =>
      r.criteriaId === "crit-a1"
        ? {
            ...r,
            comment:
              "Phục vụ đoàn khách VIP rất xuất sắc suốt 18 hố không sai sót.",
          }
        : r
    );
    const passResult = validateEvaluationSubmission(fw, fixedResponses, [
      { criteriaId: "crit-a1" },
    ]);
    expect(passResult.valid).toBe(true);
    expect(calculateDiscrepancy(4.5, 3.6).isLargeDiscrepancy).toBe(true);
  });

  it("enforces RBAC, team isolation, masked scores for Trainer/Assistant, and GOM-only evaluation of CD Master", () => {
    resetSandboxDatabase(ADMIN_USER);

    const fws = listFrameworksForUser(CD_01_USER);
    expect(fws[0].groups).toHaveLength(5);
    expect(
      fws[0].groups.reduce((acc, g) => acc + g.criteria.length, 0)
    ).toBe(35);

    const cycles = listCyclesForUser(MASTER_USER);
    const cycleId = cycles[0].id;

    // Tổ trưởng Tổ 1 chỉ thấy nhân sự Tổ 1
    const t1List = listAssignmentsForCycle(LEADER_T1_USER, cycleId);
    expect(t1List.length).toBeGreaterThan(0);
    expect(t1List.every((a) => a.teamId === "team-t1")).toBe(true);

    // Trainer & Assistant bị ẩn điểm tổng
    const trList = listAssignmentsForCycle(TRAINER_USER, cycleId);
    const asList = listAssignmentsForCycle(ASSISTANT_USER, cycleId);
    expect(trList.every((a) => a.canViewTotalScore === false && a.managerTotalScore === null)).toBe(true);
    expect(asList.every((a) => a.canViewTotalScore === false && a.managerTotalScore === null)).toBe(true);

    // CD 01 không thấy điểm quản lý trước khi công bố
    const cd02Asg = listAssignmentsForCycle(MASTER_USER, cycleId).find(
      (a) => a.cdCode === "02"
    )!;
    expect(() => getAssignmentDetailForUser(CD_01_USER, cd02Asg.id)).toThrow(
      "FORBIDDEN"
    );

    // Tổ trưởng không thể tự chấm cho chính mình (SoD)
    const tl1SelfAsg = listAssignmentsForCycle(MASTER_USER, cycleId).find(
      (a) => a.employeeId === "emp-tl-1"
    )!;
    expect(() =>
      saveAssignmentEvaluationForUser(LEADER_T1_USER, tl1SelfAsg.id, {
        responderType: "manager",
        submit: false,
        responses: [],
      })
    ).toThrow("FORBIDDEN_SELF_EVAL");

    // CD Master không thể tự chấm cho chính mình; chỉ GOM Trần Thị Miên chấm CD Master
    const cmAsg = listAssignmentsForCycle(MASTER_USER, cycleId).find(
      (a) => a.employeeId === "emp-cm-1"
    )!;
    expect(cmAsg.evaluatorRoleType).toBe("gom");
    expect(() =>
      saveAssignmentEvaluationForUser(MASTER_USER, cmAsg.id, {
        responderType: "manager",
        submit: false,
        responses: [],
      })
    ).toThrow("FORBIDDEN_SELF_EVAL");
  });

  it("runs complete 11-step lifecycle: Ops auto-link -> Self -> Manager -> Revision -> Calibration -> GOM Publish -> CD Acknowledge -> Lock -> GOM Unlock", () => {
    resetSandboxDatabase(ADMIN_USER);

    const newCycle = createCycleForUser(MASTER_USER, {
      code: "EDP-TEST-2026",
      name: "Kỳ Đánh giá Kiểm thử 11 Bước",
      periodType: "semi_annual",
      startDate: "2026-07-01",
      endDate: "2026-12-31",
      initialStatus: "self_review",
    });
    expect(newCycle.totalAssignments).toBeGreaterThanOrEqual(200);

    const fw = listFrameworksForUser(MASTER_USER).find(
      (f) => f.id === newCycle.frameworkId
    )!;
    const allCriteria = fw.groups.flatMap((g) => g.criteria);

    const cd01Asg = listAssignmentsForCycle(MASTER_USER, newCycle.id).find(
      (a) => a.cdCode === "01"
    )!;

    // 1. Live Ops auto-link trong chi tiết phiếu
    const initialDetail = getAssignmentDetailForUser(MASTER_USER, cd01Asg.id);
    expect(initialDetail.opsSnapshot.fromDate).toBe("2026-07-01");
    expect(initialDetail.opsSnapshot.toDate).toBe("2026-12-31");

    // 2. CD 01 thực hiện Tự đánh giá & nộp
    const selfSaved = saveAssignmentEvaluationForUser(CD_01_USER, cd01Asg.id, {
      responderType: "self",
      submit: true,
      responses: allCriteria.map((c) => ({
        criteriaId: c.id,
        score: 4,
        isNa: false,
        comment: "Thực hiện đầy đủ quy trình chuẩn.",
      })),
    });
    expect(selfSaved.assignment.status).toBe("self_submitted");
    expect(selfSaved.assignment.selfTotalScore).toBe(4);
    // CD 01 chưa thấy manager scores khi chưa publish
    expect(selfSaved.permissions.canSeeManagerScores).toBe(false);

    // 3. Tổ trưởng Tổ 1 chấm chính thức cho CD 01
    updateCycleStatusForUser(MASTER_USER, newCycle.id, "manager_review");
    const mgrSaved = saveAssignmentEvaluationForUser(LEADER_T1_USER, cd01Asg.id, {
      responderType: "manager",
      submit: true,
      responses: allCriteria.map((c) => ({
        criteriaId: c.id,
        score: c.code === "A1" ? 5 : 3,
        isNa: false,
        comment:
          c.code === "A1"
            ? "Đọc sân và chọn gậy cho khách rất chuẩn xác trong toàn bộ kỳ."
            : "Đạt yêu cầu chung.",
      })),
      evidence: [
        {
          criteriaId: "crit-a1",
          evidenceType: "observation",
          title: "Khen ngợi từ đoàn khách giải mùa thu",
        },
      ],
    });
    expect(mgrSaved.assignment.status).toBe("manager_submitted");
    expect(mgrSaved.assignment.managerTotalScore).toBeGreaterThan(3);

    // 4. Bước 6: CD Master yêu cầu bổ sung căn cứ
    const rev = requestAssignmentRevisionForUser(
      MASTER_USER,
      cd01Asg.id,
      "Đề nghị Tổ trưởng bổ sung nhận xét chi tiết cho Nhóm C."
    );
    expect(rev.assignment.status).toBe("revision_requested");

    // 5. Bước 7: Calibration
    updateCycleStatusForUser(MASTER_USER, newCycle.id, "calibration");
    const calOverview = getCalibrationOverviewForUser(MASTER_USER, newCycle.id);
    expect(calOverview.teams.length).toBeGreaterThanOrEqual(4);

    const calibrated = calibrateAssignmentForUser(MASTER_USER, cd01Asg.id, {
      calibratedScore: 3.85,
      rationale: "Thống nhất mặt bằng điểm Tổ 1 và đối chiếu dữ liệu chuyên cần.",
    });
    expect(calibrated.assignment.status).toBe("calibrated");
    expect(calibrated.assignment.calibratedTotalScore).toBe(3.85);

    // 6. Bước 8: CD Master không được tự phê duyệt công bố — chỉ GOM
    updateCycleStatusForUser(MASTER_USER, newCycle.id, "pending_gom_approval");
    expect(() =>
      updateCycleStatusForUser(MASTER_USER, newCycle.id, "published")
    ).toThrow("FORBIDDEN_GOM_ONLY");

    const publishedCycle = updateCycleStatusForUser(
      GOM_USER,
      newCycle.id,
      "published"
    );
    expect(publishedCycle.status).toBe("published");

    // Kiểm tra đồng bộ điểm & lịch sử công tác bất biến
    const empDetailAfterPublish = getEmployeeDetailForUser(MASTER_USER, "emp-cd-01")!;
    expect(empDetailAfterPublish).not.toBeNull();
    expect(empDetailAfterPublish.employee.edpTotalScore).toBe(3.85);
    expect(
      empDetailAfterPublish.history.some(
        (h) => h.eventType === "assessment_completed" && h.title.includes(newCycle.name)
      )
    ).toBe(true);

    // 7. Bước 9: CD 01 xem kết quả công bố và xác nhận
    const cdViewPublished = getAssignmentDetailForUser(CD_01_USER, cd01Asg.id);
    expect(cdViewPublished.permissions.canSeeManagerScores).toBe(true);
    expect(cdViewPublished.permissions.canAcknowledgeOrAppeal).toBe(true);
    const acked = acknowledgeOrAppealAssignmentForUser(CD_01_USER, cd01Asg.id, {
      action: "acknowledge",
    });
    expect(acked.assignment.status).toBe("acknowledged");

    // 8. Bước 11: Khóa kỳ & kiểm tra chặn chỉnh sửa, sau đó chỉ GOM được mở khóa
    const lockedCycle = updateCycleStatusForUser(GOM_USER, newCycle.id, "locked");
    expect(lockedCycle.status).toBe("locked");

    expect(() =>
      calibrateAssignmentForUser(MASTER_USER, cd01Asg.id, {
        calibratedScore: 4.0,
        rationale: "Thử sửa sau khi đã khóa kỳ đánh giá.",
      })
    ).toThrow();

    expect(() =>
      unlockCycleForUser(MASTER_USER, newCycle.id, {
        reason: "CD Master không có quyền mở khóa kỳ đã khóa.",
      })
    ).toThrow("FORBIDDEN_GOM_ONLY");

    const unlocked = unlockCycleForUser(GOM_USER, newCycle.id, {
      reason: "GOM phê duyệt mở khóa để cập nhật bổ sung trường hợp đặc biệt Tổ 1.",
      targetStatus: "published",
    });
    expect(unlocked.status).toBe("published");
    expect(unlocked.unlockLogs.length).toBe(1);

    const logs = listAuditLogsForUser(GOM_USER);
    expect(logs.some((l) => l.action === "UNLOCK_ASSESSMENT_CYCLE")).toBe(true);
  });
});
