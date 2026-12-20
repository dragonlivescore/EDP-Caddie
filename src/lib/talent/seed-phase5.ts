import { sortCdCodeAsc } from "@/lib/utils";
import { bandsToBoxCode, scoreToTalentBand } from "./constants";
import type {
  AssessmentAssignment,
  AssessmentCycle,
  Employee,
  NineBoxAuditLog,
  NineBoxPlacement,
  PotentialAssessment,
  PotentialCriterionCode,
  SuccessionPlan,
} from "@/types/domain";

export interface Phase5SeedBundle {
  potentialAssessments: PotentialAssessment[];
  nineBoxPlacements: NineBoxPlacement[];
  nineBoxAuditLogs: NineBoxAuditLog[];
  successionPlans: SuccessionPlan[];
}

export function createInitialPhase5Data(params: {
  employees: Employee[];
  cycles: AssessmentCycle[];
  assignments: AssessmentAssignment[];
}): Phase5SeedBundle {
  const now = "2026-12-02T04:00:00.000Z";
  const latestCycle =
    params.cycles.find((c) => c.status === "published" || c.status === "locked") ??
    params.cycles[0] ??
    null;

  const potentialAssessments: PotentialAssessment[] = [];
  const nineBoxPlacements: NineBoxPlacement[] = [];
  const nineBoxAuditLogs: NineBoxAuditLog[] = [];

  const targetCaddies = params.employees
    .filter(
      (e) =>
        e.employmentStatus !== "resigned" &&
        Boolean(e.cdCode) &&
        e.positionId !== "pos-gom" &&
        e.positionId !== "pos-master"
    )
    .sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode))
    .slice(0, 24);

  targetCaddies.forEach((emp, idx) => {
    const asg = latestCycle
      ? params.assignments.find(
          (a) => a.cycleId === latestCycle.id && a.employeeId === emp.id
        )
      : null;

    const perfScore =
      asg?.finalTotalScore ??
      asg?.calibratedTotalScore ??
      asg?.managerTotalScore ??
      emp.publicSkillRating ??
      (idx % 3 === 0 ? 4.2 : idx % 3 === 1 ? 3.4 : 2.5);

    const potBase =
      emp.caddieGrade === "A" ? 4.3 : emp.caddieGrade === "B" ? 3.5 : 2.9;
    const potDelta = idx % 4 === 0 ? 0.4 : idx % 4 === 3 ? -0.4 : 0;
    const potScore = Number(
      Math.max(1.5, Math.min(5, potBase + potDelta)).toFixed(2)
    );
    const level = Math.max(1, Math.min(5, Math.round(potScore))) as
      | 1
      | 2
      | 3
      | 4
      | 5;

    const criteriaScores: Record<PotentialCriterionCode, 1 | 2 | 3 | 4 | 5> = {
      POT1: level,
      POT2: level,
      POT3: level,
      POT4: level,
      POT5: level,
      POT6: level,
      POT7: level,
      POT8: level,
    };

    const perfBand = scoreToTalentBand(perfScore);
    const potBand = scoreToTalentBand(potScore);
    const boxCode = bandsToBoxCode(perfBand, potBand);

    potentialAssessments.push({
      id: `pot-${emp.id}`,
      employeeId: emp.id,
      cycleId: latestCycle?.id ?? null,
      criteriaScores,
      potentialScore: potScore,
      potentialBand: potBand,
      notes: "Đánh giá tiềm năng khởi tạo Phase 5",
      assessedBy: "usr-master",
      assessedByName: "Nguyễn Hoài Nam (CD Master)",
      createdAt: now,
      updatedAt: now,
    });

    nineBoxPlacements.push({
      id: `nb-${emp.id}`,
      employeeId: emp.id,
      cycleId: latestCycle?.id ?? null,
      performanceBand: perfBand,
      potentialBand: potBand,
      boxCode,
      performanceScore: Number(perfScore.toFixed(2)),
      potentialScore: potScore,
      isManualOverride: false,
      overrideReason: null,
      updatedBy: "usr-master",
      updatedByName: "Nguyễn Hoài Nam (CD Master)",
      createdAt: now,
      updatedAt: now,
    });
  });

  // B3: Kế hoạch kế nhiệm (trần tại Caddie Master; cố ý để Tổ 4 trống 0 ứng viên để hiển thị cảnh báo)
  const successionPlans: SuccessionPlan[] = [
    {
      id: "succ-cm-tl1",
      targetPositionCode: "CADDIE_MASTER",
      targetTeamId: null,
      candidateEmployeeId: "emp-tl-1",
      readiness: "ready_1_2_years",
      status: "approved",
      notes: "Kinh nghiệm điều hành Tổ 1 ổn định, điểm đánh giá cao.",
      nominatedBy: "usr-master",
      nominatedByName: "Nguyễn Hoài Nam (CD Master)",
      approvedBy: "usr-gom",
      approvedByName: "Trần Thị Miên (GOM)",
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "succ-t1-cd01",
      targetPositionCode: "TEAM_LEADER",
      targetTeamId: "team-t1",
      candidateEmployeeId: "emp-cd-01",
      readiness: "ready_now",
      status: "approved",
      notes: "CD Hạng A đầu tàu Tổ 1, hoàn thành IDP đọc line & VIP.",
      nominatedBy: "usr-master",
      nominatedByName: "Nguyễn Hoài Nam (CD Master)",
      approvedBy: "usr-gom",
      approvedByName: "Trần Thị Miên (GOM)",
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "succ-t2-cd02",
      targetPositionCode: "TEAM_LEADER",
      targetTeamId: "team-t2",
      candidateEmployeeId: "emp-cd-02",
      readiness: "ready_1_2_years",
      status: "nominated",
      notes: "Đề cử quy hoạch kế nhiệm Tổ trưởng Tổ 2.",
      nominatedBy: "usr-master",
      nominatedByName: "Nguyễn Hoài Nam (CD Master)",
      approvedBy: null,
      approvedByName: null,
      approvedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "succ-t3-tr1",
      targetPositionCode: "TEAM_LEADER",
      targetTeamId: "team-t3",
      candidateEmployeeId: "emp-tr-1",
      readiness: "developing",
      status: "nominated",
      notes: "Trainer nhiều kinh nghiệm hướng dẫn đội ngũ Tổ 3.",
      nominatedBy: "usr-master",
      nominatedByName: "Nguyễn Hoài Nam (CD Master)",
      approvedBy: null,
      approvedByName: null,
      approvedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    potentialAssessments,
    nineBoxPlacements,
    nineBoxAuditLogs,
    successionPlans,
  };
}
