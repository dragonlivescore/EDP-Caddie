import { describe, expect, it } from "vitest";
import {
  batchSaveMonthlyEvaluationsForUser,
  carryForwardMonthlyScoresForUser,
  createCycleForUser,
  ensureMonthlyCycleForUser,
  getAssignmentDetailForUser,
  listAssignmentsForCycle,
  listMyAssessmentsForUser,
  saveAssignmentEvaluationForUser,
  updateCycleStatusForUser,
} from "@/lib/assessments/repository";
import {
  buildMonthlyAssessmentTemplateWorkbook,
  parseMonthlyAssessmentExcel,
} from "@/lib/excel/monthly-assessment-excel";
import * as XLSX from "xlsx";
import {
  getCurrentMonthlyPeriodKey,
  getMonthlyAssessmentPeriod,
  shiftMonthlyPeriodKey,
} from "@/lib/assessments/monthly-period";
import {
  calculateAssessmentScores,
  getApplicableGroups,
  scoreToQuarterStars,
  validateEvaluationSubmission,
} from "@/lib/assessments/scoring";
import {
  createDefaultFrameworkV1,
  createMonthlyFrameworkV1,
} from "@/lib/assessments/seed-phase3";
import { getActionableSelfAssessments } from "@/lib/assessments/self-assessment-helpers";
import {
  getEmployeeDetailForUser,
  resetSandboxDatabase,
} from "@/lib/data/repository";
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
  fullName: "Nguyễn Hoài Nam (Caddie Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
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

describe("Monthly Assessment System (6 groups, 26->25, +5% bonus, 3-step workflow, remove Group 4)", () => {
  it("computes 26->25 monthly assessment periods accurately including year boundary", () => {
    const dec = getMonthlyAssessmentPeriod("2026-12");
    expect(dec.startDate).toBe("2026-11-26");
    expect(dec.endDate).toBe("2026-12-25");
    expect(dec.cycleCode).toBe("EDP-M-2026-12");

    const jan = getMonthlyAssessmentPeriod("2027-01");
    expect(jan.startDate).toBe("2026-12-26");
    expect(jan.endDate).toBe("2027-01-25");
    expect(jan.cycleCode).toBe("EDP-M-2027-01");

    expect(shiftMonthlyPeriodKey("2026-12", 1)).toBe("2027-01");
    expect(shiftMonthlyPeriodKey("2027-01", -1)).toBe("2026-12");

    // 25/12/2026 vẫn thuộc kỳ 2026-12; 26/12/2026 sang kỳ 2027-01
    expect(getCurrentMonthlyPeriodKey(new Date("2026-12-25T10:00:00+07:00"))).toBe(
      "2026-12"
    );
    expect(getCurrentMonthlyPeriodKey(new Date("2026-12-26T10:00:00+07:00"))).toBe(
      "2027-01"
    );
  });

  it("removes Group 4 (E) from periodic & onboarding framework — keeps 3 core groups = 100%", () => {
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
    ]);
    expect(getApplicableGroups(fw, "trainer_squad").map((g) => g.code)).toEqual([
      "A",
      "B",
      "C",
    ]);
    const totalWeight = fw.groups.reduce((acc, g) => acc + g.weightPercent, 0);
    expect(totalWeight).toBe(100);
  });

  it("calculates 6-group monthly score: 5 base groups (100%) + flat +5% (+0.25) bonus capped at 5.00", () => {
    const monthlyFw = createMonthlyFrameworkV1();
    const responses = [
      { criteriaId: "crit-m1-direct", score: 4 as const, isNa: false }, // 30% -> 1.20
      { criteriaId: "crit-m2-direct", score: 4 as const, isNa: false }, // 30% -> 1.20
      { criteriaId: "crit-m3-direct", score: 3 as const, isNa: false }, // 10% -> 0.30
      { criteriaId: "crit-m4-direct", score: 3 as const, isNa: false }, // 10% -> 0.30
      { criteriaId: "crit-m5-direct", score: 4 as const, isNa: false }, // 20% -> 0.80
    ];

    // Không có khen thưởng -> đúng 3.80 (76%)
    const noBonus = calculateAssessmentScores(monthlyFw, responses, {
      cycleType: "monthly",
      bonusAwarded: false,
    });
    expect(noBonus.baseScore).toBe(3.8);
    expect(noBonus.bonusPoints).toBe(0);
    expect(noBonus.totalScore).toBe(3.8);
    expect(noBonus.percentOfFive).toBe(76);
    expect(scoreToQuarterStars(noBonus.totalScore)).toBe(3.75);

    // Có khen thưởng -> ốp thẳng +5% (+0.25) -> 4.05 (81%), KHÔNG chia mẫu số 105%
    const withBonus = calculateAssessmentScores(monthlyFw, responses, {
      cycleType: "monthly",
      bonusAwarded: true,
    });
    expect(withBonus.baseScore).toBe(3.8);
    expect(withBonus.bonusPoints).toBe(0.25);
    expect(withBonus.totalScore).toBe(4.05);
    expect(withBonus.percentOfFive).toBe(81);
    expect(scoreToQuarterStars(withBonus.totalScore)).toBe(4);

    // Chạm trần tối đa 5.00 khi 5 nhóm đạt 5 + khen thưởng
    const perfectResponses = [
      { criteriaId: "crit-m1-direct", score: 5 as const, isNa: false },
      { criteriaId: "crit-m2-direct", score: 5 as const, isNa: false },
      { criteriaId: "crit-m3-direct", score: 5 as const, isNa: false },
      { criteriaId: "crit-m4-direct", score: 5 as const, isNa: false },
      { criteriaId: "crit-m5-direct", score: 5 as const, isNa: false },
    ];
    const capped = calculateAssessmentScores(monthlyFw, perfectResponses, {
      cycleType: "monthly",
      bonusAwarded: true,
    });
    expect(capped.baseScore).toBe(5);
    expect(capped.bonusPoints).toBe(0.25);
    expect(capped.totalScore).toBe(5);
  });

  it("validates monthly submission: optional comment/evidence for 1/2/5, mandatory note when bonus is enabled", () => {
    const monthlyFw = createMonthlyFrameworkV1();
    const responses = [
      { criteriaId: "crit-m1-direct", score: 1 as const, isNa: false, comment: "" },
      { criteriaId: "crit-m2-direct", score: 2 as const, isNa: false, comment: "" },
      { criteriaId: "crit-m3-direct", score: 5 as const, isNa: false, comment: "" },
      { criteriaId: "crit-m4-direct", score: 3 as const, isNa: false, comment: "" },
      { criteriaId: "crit-m5-direct", score: 5 as const, isNa: false, comment: "" },
    ];

    // Mức 1, 2, 5 không cần nhận xét/minh chứng khi đánh giá tháng
    const passNoBonus = validateEvaluationSubmission(monthlyFw, responses, [], {
      cycleType: "monthly",
      bonusAwarded: false,
    });
    expect(passNoBonus.valid).toBe(true);

    // Bật khen thưởng nhưng trống ghi chú -> lỗi bắt buộc
    const failMissingBonusNote = validateEvaluationSubmission(
      monthlyFw,
      responses,
      [],
      {
        cycleType: "monthly",
        bonusAwarded: true,
        bonusNote: "  ",
      }
    );
    expect(failMissingBonusNote.valid).toBe(false);
    expect(failMissingBonusNote.errors[0]?.code).toBe("M6");

    // Bật khen thưởng kèm ghi chú hợp lệ -> pass
    const passWithBonusNote = validateEvaluationSubmission(
      monthlyFw,
      responses,
      [],
      {
        cycleType: "monthly",
        bonusAwarded: true,
        bonusNote: "Khách VIP khen ngợi ngày 15/12",
      }
    );
    expect(passWithBonusNote.valid).toBe(true);
  });

  it("auto-provisions monthly cycle, blocks self-assessment, supports batch grading, and syncs profile stars strictly from latest published monthly cycle", () => {
    resetSandboxDatabase(ADMIN_USER);

    // 1. Tự động khởi tạo kỳ tháng 2026-12 (idempotent)
    const decCycle = ensureMonthlyCycleForUser(LEADER_T1_USER, "2026-12");
    expect(decCycle.cycleType).toBe("monthly");
    expect(decCycle.periodType).toBe("monthly");
    expect(decCycle.periodKey).toBe("2026-12");
    expect(decCycle.startDate).toBe("2026-11-26");
    expect(decCycle.endDate).toBe("2026-12-25");
    expect(decCycle.status).toBe("manager_review");
    // Tổ trưởng Tổ 1 chỉ thấy phạm vi Tổ 1
    expect(decCycle.totalAssignments).toBeGreaterThan(40);
    expect(decCycle.totalAssignments).toBeLessThan(100);

    // Gọi lại lần 2 bởi CD Master không tạo trùng và thấy toàn bộ >= 200 nhân sự
    const decCycleAgain = ensureMonthlyCycleForUser(MASTER_USER, "2026-12");
    expect(decCycleAgain.id).toBe(decCycle.id);
    expect(decCycleAgain.totalAssignments).toBeGreaterThanOrEqual(200);

    // 2. Bỏ tự đánh giá: CD 01 không được tự chấm và không bị nhắc tự đánh giá
    const t1List = listAssignmentsForCycle(LEADER_T1_USER, decCycle.id);
    const cd01Asg = t1List.find((a) => a.cdCode === "01")!;
    const cd02Asg = t1List.find(
      (a) => a.cdCode && a.cdCode !== "01" && a.employeeId !== LEADER_T1_USER.employeeId
    )!;

    const cd01Detail = getAssignmentDetailForUser(CD_01_USER, cd01Asg.id);
    expect(cd01Detail.permissions.canEditSelf).toBe(false);
    expect(() =>
      saveAssignmentEvaluationForUser(CD_01_USER, cd01Asg.id, {
        responderType: "self",
        submit: true,
        responses: [],
      })
    ).toThrow("không áp dụng tự đánh giá");

    const myItems = listMyAssessmentsForUser(CD_01_USER);
    const actionableMonthly = getActionableSelfAssessments(
      myItems.filter((x) => x.cycle.id === decCycle.id)
    );
    expect(actionableMonthly).toHaveLength(0);

    // 3. Kiểm tra chi tiết Ops snapshot trong đúng kỳ 26/11 -> 25/12
    const mgrDetail = getAssignmentDetailForUser(LEADER_T1_USER, cd01Asg.id);
    expect(mgrDetail.opsSnapshot.fromDate).toBe("2026-11-26");
    expect(mgrDetail.opsSnapshot.toDate).toBe("2026-12-25");
    expect(Array.isArray(mgrDetail.opsSnapshot.recentAttendanceMarks)).toBe(true);

    // 4. Bảng chấm nhanh cả Tổ: atomic fail nếu có 1 dòng bật khen thưởng nhưng thiếu ghi chú
    expect(() =>
      batchSaveMonthlyEvaluationsForUser(LEADER_T1_USER, decCycle.id, {
        submit: true,
        items: [
          {
            assignmentId: cd01Asg.id,
            groupScores: { M1: 4, M2: 4, M3: 4, M4: 4, M5: 4 },
            bonusAwarded: false,
          },
          {
            assignmentId: cd02Asg.id,
            groupScores: { M1: 4, M2: 4, M3: 4, M4: 4, M5: 4 },
            bonusAwarded: true,
            bonusNote: "",
          },
        ],
      })
    ).toThrow("bắt buộc nhập ghi chú lý do khen thưởng");

    // Atomic check: cd01 không bị lưu dở khi batch lỗi
    expect(
      listAssignmentsForCycle(LEADER_T1_USER, decCycle.id).find(
        (a) => a.id === cd01Asg.id
      )?.status
    ).toBe("not_started");

    // Batch hợp lệ: CD 01 đạt 4.00 + khen thưởng (+0.25) = 4.25; CD 02 đạt 3.60
    const batchRes = batchSaveMonthlyEvaluationsForUser(
      LEADER_T1_USER,
      decCycle.id,
      {
        submit: true,
        items: [
          {
            assignmentId: cd01Asg.id,
            groupScores: { M1: 4, M2: 4, M3: 4, M4: 4, M5: 4 },
            bonusAwarded: true,
            bonusNote: "Khách VIP khen ngợi xuất sắc",
            generalComment: "Phong độ ổn định",
          },
          {
            assignmentId: cd02Asg.id,
            groupScores: { M1: 4, M2: 3, M3: 4, M4: 3, M5: 4 },
            bonusAwarded: false,
          },
        ],
      }
    );
    expect(batchRes.savedCount).toBe(2);
    const updatedCd01 = batchRes.assignments.find((a) => a.id === cd01Asg.id)!;
    expect(updatedCd01.managerTotalScore).toBe(4.25);
    expect(updatedCd01.bonusAwarded).toBe(true);
    expect(updatedCd01.bonusNote).toBe("Khách VIP khen ngợi xuất sắc");

    // Tổ trưởng Tổ 1 bị chặn chấm nhanh cho nhân sự Tổ 2
    const allDecList = listAssignmentsForCycle(MASTER_USER, decCycle.id);
    const t2Asg = allDecList.find((a) => a.teamId === "team-t2")!;
    expect(() =>
      batchSaveMonthlyEvaluationsForUser(LEADER_T1_USER, decCycle.id, {
        submit: true,
        items: [
          {
            assignmentId: t2Asg.id,
            groupScores: { M1: 4, M2: 4, M3: 4, M4: 4, M5: 4 },
            bonusAwarded: false,
          },
        ],
      })
    ).toThrow("FORBIDDEN");

    // 5. Bước 2: CD Master Công bố kỳ tháng 12 -> cập nhật sao hồ sơ CD 01 = 4.25
    const publishedDec = updateCycleStatusForUser(
      MASTER_USER,
      decCycle.id,
      "published"
    );
    expect(publishedDec.status).toBe("published");
    expect(
      getEmployeeDetailForUser(MASTER_USER, "emp-cd-01")?.employee.edpTotalScore
    ).toBe(4.25);

    // 6. Công bố kỳ Định kỳ 6 tháng KHÔNG ghi đè sao tháng trên hồ sơ CD 01
    const periodicCycle = createCycleForUser(MASTER_USER, {
      code: "EDP-PERIODIC-NO-STAR",
      name: "Đánh giá 6 tháng không ghi đè sao tháng",
      cycleType: "periodic",
      periodType: "semi_annual",
      startDate: "2026-07-01",
      endDate: "2026-12-31",
      initialStatus: "manager_review",
      employeeIds: ["emp-cd-01"],
    });
    const periodicAsg = listAssignmentsForCycle(MASTER_USER, periodicCycle.id)[0]!;
    const periodicDetail = getAssignmentDetailForUser(MASTER_USER, periodicAsg.id);
    const periodicCriteria = periodicDetail.framework.groups.flatMap(
      (g) => g.criteria
    );
    saveAssignmentEvaluationForUser(MASTER_USER, periodicAsg.id, {
      responderType: "manager",
      submit: true,
      responses: periodicCriteria.map((c) => ({
        criteriaId: c.id,
        score: 3,
        isNa: false,
        comment: "Đạt yêu cầu định kỳ 6 tháng.",
      })),
    });
    updateCycleStatusForUser(MASTER_USER, periodicCycle.id, "published");
    // Sao hồ sơ CD 01 vẫn phải là 4.25 từ kỳ tháng 12!
    expect(
      getEmployeeDetailForUser(MASTER_USER, "emp-cd-01")?.employee.edpTotalScore
    ).toBe(4.25);

    // 7. Công bố kỳ tháng CŨ HƠN (2026-11) KHÔNG kéo lùi sao tháng 2026-12!
    const novCycle = ensureMonthlyCycleForUser(MASTER_USER, "2026-11");
    const novCd01 = listAssignmentsForCycle(MASTER_USER, novCycle.id).find(
      (a) => a.cdCode === "01"
    )!;
    batchSaveMonthlyEvaluationsForUser(MASTER_USER, novCycle.id, {
      submit: true,
      items: [
        {
          assignmentId: novCd01.id,
          groupScores: { M1: 2, M2: 2, M3: 2, M4: 2, M5: 2 },
          bonusAwarded: false,
        },
      ],
    });
    updateCycleStatusForUser(MASTER_USER, novCycle.id, "published");
    expect(
      getEmployeeDetailForUser(MASTER_USER, "emp-cd-01")?.employee.edpTotalScore
    ).toBe(4.25);

    // 8. Bước 3: Khóa kỳ tháng 12
    const lockedDec = updateCycleStatusForUser(
      MASTER_USER,
      decCycle.id,
      "locked"
    );
    expect(lockedDec.status).toBe("locked");

    resetSandboxDatabase(ADMIN_USER);
  });

  it("enforces strict RBAC on monthly auto-create, acting-team batch grading, self-eval SoD, and status rollback", () => {
    resetSandboxDatabase(ADMIN_USER);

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

    const ACTING_LEADER_T1: SessionUser = {
      ...LEADER_T1_USER,
      scopedTeamIds: ["team-t1", "team-t2"],
    };

    // Vai trò chỉ đọc (Assistant) KHÔNG được tự mở kỳ tháng chưa tồn tại
    expect(() => ensureMonthlyCycleForUser(ASSISTANT_USER, "2026-10")).toThrow(
      "chưa được mở"
    );

    // Tổ trưởng chỉ được tự mở tháng hiện tại / tháng liền trước, không được spam năm 2099
    expect(() => ensureMonthlyCycleForUser(LEADER_T1_USER, "2099-12")).toThrow(
      "chưa được mở"
    );

    // Mở kỳ tháng hiện tại bằng CD Master
    const currentKey = getCurrentMonthlyPeriodKey();
    const cycle = ensureMonthlyCycleForUser(MASTER_USER, currentKey);

    // Chặn chuyển kỳ tháng sang bước self_review
    expect(() =>
      updateCycleStatusForUser(MASTER_USER, cycle.id, "self_review")
    ).toThrow("không có bước tự đánh giá");

    const allAsgs = listAssignmentsForCycle(MASTER_USER, cycle.id);
    const tl1SelfAsg = allAsgs.find((a) => a.employeeId === LEADER_T1_USER.employeeId)!;
    const t2MemberAsg = allAsgs.find((a) => a.teamId === "team-t2")!;
    const t1MemberAsg = allAsgs.find(
      (a) => a.teamId === "team-t1" && a.employeeId !== LEADER_T1_USER.employeeId
    )!;

    // Tổ trưởng tự gửi phiếu của chính mình trong monthly-batch -> FORBIDDEN_SELF_EVAL
    expect(() =>
      batchSaveMonthlyEvaluationsForUser(LEADER_T1_USER, cycle.id, {
        submit: true,
        items: [
          {
            assignmentId: tl1SelfAsg.id,
            groupScores: { M1: 5, M2: 5, M3: 5, M4: 5, M5: 5 },
            bonusAwarded: false,
          },
        ],
      })
    ).toThrow("FORBIDDEN_SELF_EVAL");

    // Tổ trưởng Tổ 1 đang trực hộ Tổ 2 -> chấm Tổ 2 bị chặn bằng FORBIDDEN_ACTING_TEAM_EVAL
    expect(() =>
      batchSaveMonthlyEvaluationsForUser(ACTING_LEADER_T1, cycle.id, {
        submit: true,
        items: [
          {
            assignmentId: t2MemberAsg.id,
            groupScores: { M1: 4, M2: 4, M3: 4, M4: 4, M5: 4 },
            bonusAwarded: false,
          },
        ],
      })
    ).toThrow("FORBIDDEN_ACTING_TEAM_EVAL");

    // Chấm Tổ 1 -> Công bố -> Quay lại chấm điểm -> finalTotalScore được reset để không kẹt điểm cũ
    batchSaveMonthlyEvaluationsForUser(LEADER_T1_USER, cycle.id, {
      submit: true,
      items: [
        {
          assignmentId: t1MemberAsg.id,
          groupScores: { M1: 4, M2: 4, M3: 4, M4: 4, M5: 4 },
          bonusAwarded: false,
        },
      ],
    });
    updateCycleStatusForUser(MASTER_USER, cycle.id, "published");
    expect(
      listAssignmentsForCycle(MASTER_USER, cycle.id).find(
        (a) => a.id === t1MemberAsg.id
      )?.finalTotalScore
    ).toBe(4);

    updateCycleStatusForUser(MASTER_USER, cycle.id, "manager_review");
    const afterReopen = listAssignmentsForCycle(MASTER_USER, cycle.id).find(
      (a) => a.id === t1MemberAsg.id
    )!;
    expect(afterReopen.finalTotalScore).toBeNull();
    expect(afterReopen.status).toBe("manager_submitted");

    resetSandboxDatabase(ADMIN_USER);
  });

  it("auto-carries forward 5 base group scores from previous month without bonus/comment, and supports manual carry-forward respecting RBAC & existing scores", () => {
    resetSandboxDatabase(ADMIN_USER);

    // 1. Tạo kỳ tháng 2026-12 và chấm cho CD 01 (có khen thưởng + ghi chú) & 1 CD Tổ 2
    const decCycle = ensureMonthlyCycleForUser(MASTER_USER, "2026-12");
    const decAll = listAssignmentsForCycle(MASTER_USER, decCycle.id);
    const decCd01 = decAll.find((a) => a.cdCode === "01")!;
    const decCd05 = decAll.find((a) => a.teamId === "team-t1" && a.cdCode && a.cdCode !== "01")!;
    const decT2 = decAll.find((a) => a.teamId === "team-t2")!;

    batchSaveMonthlyEvaluationsForUser(MASTER_USER, decCycle.id, {
      submit: true,
      items: [
        {
          assignmentId: decCd01.id,
          groupScores: { M1: 5, M2: 4, M3: 4, M4: 3, M5: 5 }, // base = 1.5+1.2+0.4+0.3+1.0 = 4.40
          bonusAwarded: true,
          bonusNote: "Khách VIP khen tháng 12",
          generalComment: "Ghi chú riêng tháng 12",
        },
        {
          assignmentId: decT2.id,
          groupScores: { M1: 3, M2: 4, M3: 3, M4: 3, M5: 4 }, // base = 0.9+1.2+0.3+0.3+0.8 = 3.50
          bonusAwarded: false,
        },
      ],
    });

    // 2. Tự động mở kỳ tháng 2027-01 -> tự động kế thừa điểm 5 nhóm từ 2026-12
    const janCycle = ensureMonthlyCycleForUser(MASTER_USER, "2027-01");
    const janAll = listAssignmentsForCycle(MASTER_USER, janCycle.id);
    const janCd01 = janAll.find((a) => a.cdCode === "01")!;
    const janCd05 = janAll.find((a) => a.id !== janCd01.id && a.cdCode === decCd05.cdCode)!;
    const janT2 = janAll.find((a) => a.employeeId === decT2.employeeId)!;

    // CD 01 kế thừa đúng 5 nhóm (4.40), KHÔNG copy khen thưởng (+5%) và KHÔNG copy ghi chú tháng 12
    expect(janCd01.status).toBe("manager_in_progress");
    expect(janCd01.managerTotalScore).toBe(4.4);
    expect(janCd01.bonusAwarded).toBe(false);
    expect(janCd01.bonusNote).toBeNull();
    expect(janCd01.generalComment).toBeNull();
    expect(janCd01.groupScores?.find((g) => g.groupCode === "M1")?.managerScore).toBe(5);
    expect(janCd01.groupScores?.find((g) => g.groupCode === "M4")?.managerScore).toBe(3);

    // CD Tổ 2 cũng tự động kế thừa 3.50
    expect(janT2.status).toBe("manager_in_progress");
    expect(janT2.managerTotalScore).toBe(3.5);

    // CD 05 tháng 12 chưa chấm -> tháng 01 vẫn not_started
    expect(janCd05.status).toBe("not_started");

    // 3. Quản lý sửa điểm CD 01 ở tháng 01 thành 3.00, sau đó chấm thêm CD 05 & 1 CD Tổ 2 khác ở tháng 12
    batchSaveMonthlyEvaluationsForUser(LEADER_T1_USER, janCycle.id, {
      submit: true,
      items: [
        {
          assignmentId: janCd01.id,
          groupScores: { M1: 3, M2: 3, M3: 3, M4: 3, M5: 3 },
          bonusAwarded: false,
        },
      ],
    });
    const decT2Other = decAll.find(
      (a) => a.teamId === "team-t2" && a.employeeId !== decT2.employeeId
    )!;
    batchSaveMonthlyEvaluationsForUser(MASTER_USER, decCycle.id, {
      submit: true,
      items: [
        {
          assignmentId: decCd05.id,
          groupScores: { M1: 4, M2: 4, M3: 4, M4: 4, M5: 4 },
          bonusAwarded: false,
        },
        {
          assignmentId: decT2Other.id,
          groupScores: { M1: 5, M2: 5, M3: 5, M4: 5, M5: 5 },
          bonusAwarded: false,
        },
      ],
    });

    // 4. Tổ trưởng Tổ 1 bấm "Lấy điểm tháng trước" cho kỳ 2027-01:
    // - Phải kế thừa cho CD 05 (Tổ 1, chưa chấm)
    // - KHÔNG ghi đè CD 01 (đã chấm 3.00 ở tháng 01)
    // - KHÔNG kế thừa cho decT2Other (Tổ 2, ngoài phạm vi Tổ trưởng Tổ 1)
    const cfRes = carryForwardMonthlyScoresForUser(LEADER_T1_USER, janCycle.id);
    expect(cfRes.copiedCount).toBe(1);
    expect(cfRes.sourceCycleCode).toBe("EDP-M-2026-12");

    const janAfterCf = listAssignmentsForCycle(MASTER_USER, janCycle.id);
    expect(janAfterCf.find((a) => a.id === janCd01.id)?.managerTotalScore).toBe(3);
    expect(janAfterCf.find((a) => a.id === janCd05.id)?.managerTotalScore).toBe(4);
    expect(
      janAfterCf.find((a) => a.employeeId === decT2Other.employeeId)?.status
    ).toBe("not_started");

    resetSandboxDatabase(ADMIN_USER);
  });

  it("exports pre-filled monthly Excel template (with CD code, team, FT/PT, 6 groups) and validates/imports bulk Excel accurately", async () => {
    resetSandboxDatabase(ADMIN_USER);

    const decCycle = ensureMonthlyCycleForUser(MASTER_USER, "2026-12");
    const t1Assignments = listAssignmentsForCycle(LEADER_T1_USER, decCycle.id).filter(
      (a) => a.employeeId !== LEADER_T1_USER.employeeId
    );
    expect(t1Assignments.length).toBeGreaterThan(5);

    // 1. Xuất file Excel mẫu điền sẵn danh sách CD Tổ 1
    const templateBuffer = await buildMonthlyAssessmentTemplateWorkbook({
      cycle: decCycle,
      assignments: t1Assignments.slice(0, 5),
    });
    expect(templateBuffer.byteLength).toBeGreaterThan(3000);

    // Đọc lại bằng XLSX để kiểm tra cấu trúc cột & thông tin caddie (Số CD, Tổ, Full-time/Part-time)
    const wb = XLSX.read(templateBuffer, { type: "buffer" });
    expect(wb.SheetNames).toContain("Đánh giá tháng");
    const ws = wb.Sheets["Đánh giá tháng"];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
    const headerRow = rows[2] as string[];
    expect(headerRow.some((h) => String(h).includes("Số CD"))).toBe(true);
    expect(headerRow.some((h) => String(h).includes("Hình thức"))).toBe(true);
    expect(headerRow.some((h) => String(h).includes("Ghi chú"))).toBe(true);

    // File mẫu chưa điền điểm -> parse phải đánh dấu toàn bộ là skipped_empty (0 lỗi)
    const emptyPreview = parseMonthlyAssessmentExcel(templateBuffer, t1Assignments);
    expect(emptyPreview.errorCount).toBe(0);
    expect(emptyPreview.validCount).toBe(0);
    expect(emptyPreview.skippedEmptyCount).toBe(5);

    // 2. Tạo file Excel đã chấm 2 dòng hợp lệ (1 có khen thưởng +5%, 1 không) + 1 dòng trống
    const cdA = t1Assignments[0]!;
    const cdB = t1Assignments[1]!;
    const cdC = t1Assignments[2]!;
    const customWb = XLSX.utils.book_new();
    const customWs = XLSX.utils.aoa_to_sheet([
      [
        "STT",
        "Số CD",
        "Mã NV",
        "Họ và tên",
        "Tổ",
        "Hình thức (FT/PT)",
        "Ý thức, thái độ (30%)",
        "Nghiệp vụ chuyên môn (30%)",
        "Kỹ năng giao tiếp (10%)",
        "Ngoại ngữ (10%)",
        "Kỷ luật (20%)",
        "Khen thưởng (+5%)",
        "Lý do khen thưởng (Bắt buộc nếu Có)",
        "Ghi chú",
      ],
      [1, cdA.cdCode, cdA.employeeCode, cdA.employeeName, cdA.teamName, "Full-time", 4, 4, 4, 4, 4, "Có", "Khách VIP khen ngợi", "Xuất sắc trong tháng"],
      [2, cdB.cdCode, cdB.employeeCode, cdB.employeeName, cdB.teamName, "Part-time", 3, 4, 3, 3, 4, "Không", "", "Ổn định"],
      [3, cdC.cdCode, cdC.employeeCode, cdC.employeeName, cdC.teamName, "Full-time", "", "", "", "", "", "Không", "", ""],
    ]);
    XLSX.utils.book_append_sheet(customWb, customWs, "Đánh giá tháng");
    const validBuf = XLSX.write(customWb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const previewOk = parseMonthlyAssessmentExcel(validBuf, t1Assignments);
    expect(previewOk.errorCount).toBe(0);
    expect(previewOk.validCount).toBe(2);
    expect(previewOk.skippedEmptyCount).toBe(1);
    expect(previewOk.rows[0]?.previewScore).toBe(4.25);
    expect(previewOk.rows[1]?.previewScore).toBe(3.5);

    // Nhập thẳng lên hệ thống đánh giá
    const saved = batchSaveMonthlyEvaluationsForUser(LEADER_T1_USER, decCycle.id, {
      submit: true,
      items: previewOk.validItems,
    });
    expect(saved.savedCount).toBe(2);
    const afterA = saved.assignments.find((a) => a.id === cdA.id)!;
    expect(afterA.managerTotalScore).toBe(4.25);
    expect(afterA.bonusAwarded).toBe(true);
    expect(afterA.bonusNote).toBe("Khách VIP khen ngợi");
    expect(afterA.generalComment).toBe("Xuất sắc trong tháng");
    expect(afterA.status).toBe("manager_submitted");

    // 3. Kiểm tra bắt lỗi Excel: khen thưởng Có nhưng trống lý do + điểm > 5 + trùng CD + lệch cặp CD/Mã NV + cột đảo thứ tự
    const badWb = XLSX.utils.book_new();
    const badWs = XLSX.utils.aoa_to_sheet([
      [
        "Số CD",
        "Mã NV",
        "Tổ",
        "Ý thức, thái độ (30%)",
        "Nghiệp vụ chuyên môn (30%)",
        "Kỹ năng giao tiếp (10%)",
        "Ngoại ngữ (10%)",
        "Kỷ luật (20%)",
        "Lý do khen thưởng",
        "Khen thưởng (+5%)",
        "Ghi chú",
      ],
      [cdA.cdCode, cdA.employeeCode, "Tổ 1", 4, 4, 4, 4, 4, "", "Có (+5%)", "Thiếu lý do"],
      [cdA.cdCode, cdA.employeeCode, "Tổ 1", 6, 4, 4, 4, 4, "", "Không", "Trùng + điểm 6"],
      [cdB.cdCode, cdC.employeeCode, "Tổ 1", 4, 4, 4, 4, 4, "", "Không", "Lệch CD và Mã NV"],
    ]);
    XLSX.utils.book_append_sheet(badWb, badWs, "Đánh giá tháng");
    const badBuf = XLSX.write(badWb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const previewBad = parseMonthlyAssessmentExcel(badBuf, t1Assignments);
    expect(previewBad.errorCount).toBe(3);
    expect(previewBad.validCount).toBe(0);

    // 4. Dòng trống của nhân sự ngoài quyền chấm (!canEditManager) được bỏ qua nhẹ nhàng, không làm kẹt file
    const readonlyRow = { ...cdC, canEditManager: false };
    const skipReadonlyWb = XLSX.utils.book_new();
    const skipReadonlyWs = XLSX.utils.aoa_to_sheet([
      [
        "Số CD",
        "Mã NV",
        "Ý thức, thái độ (30%)",
        "Nghiệp vụ chuyên môn (30%)",
        "Kỹ năng giao tiếp (10%)",
        "Ngoại ngữ (10%)",
        "Kỷ luật (20%)",
        "Khen thưởng (+5%)",
        "Lý do khen thưởng",
      ],
      [cdA.cdCode, cdA.employeeCode, 4, 4, 4, 4, 4, "Có (+5%)", "Khen thưởng khách VIP"],
      [readonlyRow.cdCode, readonlyRow.employeeCode, "", "", "", "", "", "Không", ""],
    ]);
    XLSX.utils.book_append_sheet(skipReadonlyWb, skipReadonlyWs, "Đánh giá tháng");
    const skipBuf = XLSX.write(skipReadonlyWb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const previewSkip = parseMonthlyAssessmentExcel(skipBuf, [cdA, readonlyRow]);
    expect(previewSkip.errorCount).toBe(0);
    expect(previewSkip.validCount).toBe(1);
    expect(previewSkip.skippedEmptyCount).toBe(1);

    // 5. caddy_trainer bị chặn FORBIDDEN khi gọi carryForwardMonthlyScoresForUser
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
    expect(() => carryForwardMonthlyScoresForUser(TRAINER_USER, decCycle.id)).toThrow(
      "FORBIDDEN"
    );

    resetSandboxDatabase(ADMIN_USER);
  });
});
