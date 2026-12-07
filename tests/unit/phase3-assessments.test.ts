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
  updateAssignmentMilestonesForUser,
  updateCycleStatusForUser,
} from "@/lib/assessments/repository";
import {
  calculateAssessmentScores,
  calculateDiscrepancy,
  getApplicableGroups,
  scoreToQuarterStars,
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

describe("v3.1 Phase 3 — Khung năng lực A/B/C/E, 4 nấc sao, Quyền CD Master = GOM & Đánh giá CD Mới", () => {
  it("calculates weighted scores (Method 1: A 40%, B 35%, C 25%; +E 20% for Support/Trainer), excludes N/A, and maps quarter stars", () => {
    const fw = createDefaultFrameworkV1();
    expect(getApplicableGroups(fw, "caddie_squad").map((g) => g.code)).toEqual([
      "A",
      "B",
      "C",
    ]);
    expect(getApplicableGroups(fw, "assistant_squad").map((g) => g.code)).toEqual([
      "A",
      "B",
      "C",
      "E",
    ]);

    const allCriteria = fw.groups.flatMap((g) => g.criteria);

    // Group A = 40%, mark A1 = 5, A2 = N/A, rest of A = 3 (6 items); Groups B/C/E = 4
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

    // Regular CD: Nhóm E tự động ẩn -> tổng trọng số 100% (A 40 + B 35 + C 25)
    const cdSummary = calculateAssessmentScores(fw, responses, {
      employeeTeamType: "caddie_squad",
    });
    expect(cdSummary.groups).toHaveLength(3);
    const grpA = cdSummary.groups.find((g) => g.groupCode === "A")!;
    // Group A has 8 criteria; 1 is N/A, so denominator is 7: (5 + 6*3)/7 = 23/7 = 3.29
    expect(grpA.naCriteriaCount).toBe(1);
    expect(grpA.scoredCriteriaCount).toBe(7);
    expect(grpA.score).toBe(3.29);
    // Total = 3.29 * 0.40 + 4.00 * 0.60 = 1.316 + 2.4 = 3.72
    expect(cdSummary.totalScore).toBe(3.72);

    // Assistant/Trainer: bao gồm Nhóm E (+20%), chia chuẩn hóa trên 120%
    const asSummary = calculateAssessmentScores(fw, responses, {
      employeeTeamType: "assistant_squad",
    });
    expect(asSummary.groups).toHaveLength(4);
    // (3.29 * 40 + 4 * 35 + 4 * 25 + 4 * 20) / 120 = 451.6 / 120 = 3.76
    expect(asSummary.totalScore).toBe(3.76);

    // 4-step star mapping
    expect(scoreToQuarterStars(4.12)).toBe(4);
    expect(scoreToQuarterStars(4.13)).toBe(4.25);
    expect(scoreToQuarterStars(4.4)).toBe(4.5);
    expect(scoreToQuarterStars(4.65)).toBe(4.75);
    expect(scoreToQuarterStars(null)).toBeNull();
  });

  it("requires comment >= 20 chars and >= 1 evidence for scores 1, 2, or 5", () => {
    const fw = createDefaultFrameworkV1();
    const coreCriteria = getApplicableGroups(fw, "caddie_squad").flatMap(
      (g) => g.criteria
    );
    const baseResponses = coreCriteria.map((c) => ({
      criteriaId: c.id,
      score: (c.code === "A1" ? 5 : 3) as 1 | 2 | 3 | 4 | 5,
      isNa: false,
      comment: c.code === "A1" ? "Ngắn quá" : "",
    }));

    const failResult = validateEvaluationSubmission(fw, baseResponses, [], {
      employeeTeamType: "caddie_squad",
    });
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
    const passResult = validateEvaluationSubmission(
      fw,
      fixedResponses,
      [{ criteriaId: "crit-a1" }],
      { employeeTeamType: "caddie_squad" }
    );
    expect(passResult.valid).toBe(true);
    expect(calculateDiscrepancy(4.5, 3.6).isLargeDiscrepancy).toBe(true);
  });

  it("enforces v3.1 RBAC: A/B/C/E framework, no assignment for CD Master/GOM, and full score/star visibility for Trainer & Assistant", () => {
    resetSandboxDatabase(ADMIN_USER);

    const fws = listFrameworksForUser(CD_01_USER);
    expect(fws[0].groups).toHaveLength(4);
    expect(
      fws[0].groups.reduce((acc, g) => acc + g.criteria.length, 0)
    ).toBe(31);

    const cycles = listCyclesForUser(MASTER_USER);
    const periodicCycle = cycles.find((c) => c.cycleType === "periodic")!;
    const onboardingCycle = cycles.find(
      (c) => c.cycleType === "new_caddie_onboarding"
    )!;
    expect(periodicCycle).toBeDefined();
    expect(onboardingCycle).toBeDefined();

    // Tổ trưởng Tổ 1 chỉ thấy nhân sự Tổ 1
    const t1List = listAssignmentsForCycle(LEADER_T1_USER, periodicCycle.id);
    expect(t1List.length).toBeGreaterThan(0);
    expect(t1List.every((a) => a.teamId === "team-t1")).toBe(true);

    // Trainer & Assistant ĐƯỢC xem điểm tổng + sao của tất cả caddie khác (vẫn chặn xem trước điểm quản lý của chính mình theo SoD)
    const trList = listAssignmentsForCycle(TRAINER_USER, periodicCycle.id);
    const asList = listAssignmentsForCycle(ASSISTANT_USER, periodicCycle.id);
    expect(
      trList
        .filter((a) => a.employeeId !== TRAINER_USER.employeeId)
        .every((a) => a.canViewTotalScore === true)
    ).toBe(true);
    expect(
      asList
        .filter((a) => a.employeeId !== ASSISTANT_USER.employeeId)
        .every((a) => a.canViewTotalScore === true)
    ).toBe(true);
    expect(
      trList.find((a) => a.employeeId === TRAINER_USER.employeeId)?.canViewTotalScore
    ).toBe(false);

    // Sao chỉ gắn cho CD/Assistant/Trainer, không gắn cho Tổ trưởng
    const tlAsg = listAssignmentsForCycle(MASTER_USER, periodicCycle.id).find(
      (a) => a.employeeId === "emp-tl-1"
    )!;
    expect(tlAsg.showStarBadge).toBe(false);
    const asAsg = listAssignmentsForCycle(MASTER_USER, periodicCycle.id).find(
      (a) => a.employeeId === "emp-as-1"
    )!;
    expect(asAsg.showStarBadge).toBe(true);

    // CD Master & GOM KHÔNG có phiếu đánh giá cá nhân
    const masterList = listAssignmentsForCycle(MASTER_USER, periodicCycle.id);
    expect(masterList.find((a) => a.employeeId === "emp-cm-1")).toBeUndefined();
    expect(masterList.find((a) => a.employeeId === "emp-gom-1")).toBeUndefined();

    // CD 01 không thấy chi tiết phiếu người khác
    const cd02Asg = masterList.find((a) => a.cdCode === "02")!;
    expect(() => getAssignmentDetailForUser(CD_01_USER, cd02Asg.id)).toThrow(
      "FORBIDDEN"
    );

    // Tổ trưởng không thể tự chấm cho chính mình (SoD)
    expect(() =>
      saveAssignmentEvaluationForUser(LEADER_T1_USER, tlAsg.id, {
        responderType: "manager",
        submit: false,
        responses: [],
      })
    ).toThrow("FORBIDDEN_SELF_EVAL");
  });

  it("runs complete 11-step lifecycle where CD Master has full authority equal to GOM", () => {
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
    const cdCoreCriteria = getApplicableGroups(fw, "caddie_squad").flatMap(
      (g) => g.criteria
    );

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
      responses: cdCoreCriteria.map((c) => ({
        criteriaId: c.id,
        score: 4,
        isNa: false,
        comment: "Thực hiện đầy đủ quy trình chuẩn.",
      })),
    });
    expect(selfSaved.assignment.status).toBe("self_submitted");
    expect(selfSaved.assignment.selfTotalScore).toBe(4);
    expect(selfSaved.permissions.canSeeManagerScores).toBe(false);

    // 3. Tổ trưởng Tổ 1 chấm chính thức cho CD 01
    updateCycleStatusForUser(MASTER_USER, newCycle.id, "manager_review");
    const mgrSaved = saveAssignmentEvaluationForUser(LEADER_T1_USER, cd01Asg.id, {
      responderType: "manager",
      submit: true,
      responses: cdCoreCriteria.map((c) => ({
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

    // 6. Bước 8: CD Master toàn quyền phê duyệt & công bố ngang GOM (Tổ trưởng bị chặn)
    updateCycleStatusForUser(MASTER_USER, newCycle.id, "pending_gom_approval");
    expect(() =>
      updateCycleStatusForUser(LEADER_T1_USER, newCycle.id, "published")
    ).toThrow("FORBIDDEN");

    const publishedCycle = updateCycleStatusForUser(
      MASTER_USER,
      newCycle.id,
      "published"
    );
    expect(publishedCycle.status).toBe("published");

    // Kiểm tra đồng bộ điểm & lịch sử công tác bất biến
    const empDetailAfterPublish = getEmployeeDetailForUser(MASTER_USER, "emp-cd-01")!;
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

    // 8. Bước 11: Khóa kỳ & kiểm tra cả GOM lẫn CD Master đều mở khóa được (Tổ trưởng bị chặn)
    const lockedCycle = updateCycleStatusForUser(MASTER_USER, newCycle.id, "locked");
    expect(lockedCycle.status).toBe("locked");

    expect(() =>
      unlockCycleForUser(LEADER_T1_USER, newCycle.id, {
        reason: "Tổ trưởng không có quyền mở khóa kỳ đã khóa.",
      })
    ).toThrow("FORBIDDEN");

    const unlocked = unlockCycleForUser(MASTER_USER, newCycle.id, {
      reason: "CD Master phê duyệt mở khóa để cập nhật bổ sung trường hợp đặc biệt Tổ 1.",
      targetStatus: "published",
    });
    expect(unlocked.status).toBe("published");
    expect(unlocked.unlockLogs.length).toBe(1);

    const logs = listAuditLogsForUser(GOM_USER);
    expect(logs.some((l) => l.action === "UNLOCK_ASSESSMENT_CYCLE")).toBe(true);

    resetSandboxDatabase(ADMIN_USER);
  });

  it("supports New Caddie Onboarding cycles created by Trainer+ with progressive milestone unlocking", () => {
    resetSandboxDatabase(ADMIN_USER);

    // Assistant không được tạo kỳ CD Mới (dành cho Trainer trở lên)
    expect(() =>
      createCycleForUser(ASSISTANT_USER, {
        code: "EDP-NEW-BLOCKED",
        name: "Blocked",
        cycleType: "new_caddie_onboarding",
        periodType: "quarterly",
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      })
    ).toThrow("FORBIDDEN");

    // Trainer tạo được kỳ Đánh giá CD Mới
    const onboarding = createCycleForUser(TRAINER_USER, {
      code: "EDP-NEW-BATCH-2",
      name: "Đánh giá CD Mới Đợt 2",
      cycleType: "new_caddie_onboarding",
      periodType: "quarterly",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      initialStatus: "manager_review",
      employeeIds: ["emp-cd-199", "emp-cd-200"],
    });
    expect(onboarding.cycleType).toBe("new_caddie_onboarding");
    expect(onboarding.totalAssignments).toBe(2);

    const asgs = listAssignmentsForCycle(TRAINER_USER, onboarding.id);
    const targetAsg = asgs[0];
    expect(targetAsg.unlockedMilestones).toEqual(["M1_ORIENTATION"]);

    // Trainer mở khóa Chặng 2 (M2_GOLF_BASICS)
    const afterUnlock = updateAssignmentMilestonesForUser(
      TRAINER_USER,
      targetAsg.id,
      {
        unlockedMilestones: ["M1_ORIENTATION", "M2_GOLF_BASICS"],
        note: "Hoàn thành bài kiểm tra Luật Golf & Sơ đồ 18 hố",
      }
    );
    expect(afterUnlock.assignment.unlockedMilestones).toEqual([
      "M1_ORIENTATION",
      "M2_GOLF_BASICS",
    ]);

    // Điểm chỉ tính trên các tiêu chí thuộc chặng đã mở khóa (M1 + M2)
    const unlockedCriteria = getApplicableGroups(
      afterUnlock.framework,
      afterUnlock.assignment.teamType
    )
      .flatMap((g) => g.criteria)
      .filter(
        (c) =>
          !c.trainingMilestone ||
          afterUnlock.assignment.unlockedMilestones.includes(c.trainingMilestone)
      );

    const evaluated = saveAssignmentEvaluationForUser(TRAINER_USER, targetAsg.id, {
      responderType: "manager",
      submit: true,
      responses: unlockedCriteria.map((c) => ({
        criteriaId: c.id,
        score: 4,
        isNa: false,
        comment: "Đạt yêu cầu giai đoạn đào tạo M1-M2.",
      })),
    });
    expect(evaluated.assignment.status).toBe("manager_submitted");
    expect(evaluated.assignment.managerTotalScore).toBe(4);

    resetSandboxDatabase(ADMIN_USER);
  });
});
