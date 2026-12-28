import crypto from "node:crypto";
import {
  bandsToBoxCode,
  boxCodeToBands,
  CAREER_PATH_LADDER,
  POTENTIAL_CRITERIA,
  scoreToTalentBand,
} from "./constants";
import type {
  CaddieProfileReportData,
  ExecutiveReportData,
  NineBoxOverviewResult,
  SuccessionOverviewResult,
} from "./interface";
import {
  appendAuditLog,
  getEmployeeDetailForUser,
  getOpsStatisticsForUser,
  loadSandboxDb,
  saveSandboxDb,
} from "@/lib/data/repository";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import { listIdpHubForUser, listTrainingSessionsForUser } from "@/lib/idp/repository";
import {
  canReadOpsForEmployee,
  canViewEmployee,
  canViewTalent9Box,
  canViewTotalScore,
} from "@/lib/rbac/permissions";
import {
  compareIsoDesc,
  getCdNameSearchRank,
  getTodayIsoLocal,
  sortCdCodeAsc,
} from "@/lib/utils";
import type {
  AssessmentDeltaView,
  CareerPathProfile,
  CareerPathRequirement,
  CareerPathStepView,
  NineBoxCardView,
  NineBoxCode,
  NineBoxPlacement,
  PotentialAssessment,
  PotentialCriterionCode,
  SessionUser,
  SuccessionPlan,
  SuccessionPlanView,
  SuccessionReadiness,
  SuccessionSlotOverview,
  SuccessionTargetPositionCode,
} from "@/types/domain";

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function deltaDirection(
  delta: number | null
): "up" | "down" | "flat" | "none" {
  if (delta === null) return "none";
  if (delta > 0.05) return "up";
  if (delta < -0.05) return "down";
  return "flat";
}

function computePenaltyDaysLast6Months(
  db: SandboxDatabase,
  employeeId: string,
  todayIso: string
): number {
  const base = new Date(`${todayIso}T00:00:00.000Z`);
  base.setUTCMonth(base.getUTCMonth() - 6);
  const cutoff = base.toISOString().slice(0, 10);

  let total = 0;
  for (const p of db.penaltyRecords) {
    if (p.employeeId !== employeeId || p.isVoided) continue;
    if (p.incidentDate < cutoff || p.incidentDate > todayIso) continue;
    const supDays = (p.supplements || []).reduce(
      (acc, s) => acc + (s.additionalPenaltyDays || 0),
      0
    );
    total += p.penaltyDays + supDays;
  }
  return Number(total.toFixed(1));
}

function computeTenureMonths(hireDate: string, todayIso: string): number {
  const start = new Date(`${hireDate}T00:00:00.000Z`);
  const end = new Date(`${todayIso}T00:00:00.000Z`);
  const months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth());
  return Math.max(0, months);
}

export function buildDeltaViewInDb(
  db: SandboxDatabase,
  employeeId: string,
  options?: { onlyPublished?: boolean }
): AssessmentDeltaView {
  const cyclesByDateDesc = [...db.assessmentCycles]
    .filter((c) =>
      options?.onlyPublished
        ? c.status === "published" || c.status === "locked"
        : true
    )
    .sort((a, b) => compareIsoDesc(a.endDate, b.endDate));

  const scoredSnapshots: Array<{
    cycleId: string;
    cycleName: string;
    score: number;
    groupScores: Array<{ groupCode: string; groupName: string; score: number | null }>;
  }> = [];

  for (const cycle of cyclesByDateDesc) {
    const asg = db.assessmentAssignments.find(
      (a) => a.cycleId === cycle.id && a.employeeId === employeeId
    );
    if (!asg) continue;
    const score =
      asg.finalTotalScore ??
      asg.calibratedTotalScore ??
      asg.managerTotalScore ??
      asg.selfTotalScore;
    if (score === null) continue;
    scoredSnapshots.push({
      cycleId: cycle.id,
      cycleName: cycle.name,
      score,
      groupScores: (asg.groupScoresJson || []).map((g) => ({
        groupCode: g.groupCode,
        groupName: g.groupName,
        score: g.managerScore ?? g.selfScore ?? g.trainerScore,
      })),
    });
  }

  if (scoredSnapshots.length === 0) {
    return {
      latestCycleId: null,
      latestCycleName: null,
      latestScore: null,
      previousCycleId: null,
      previousCycleName: null,
      previousScore: null,
      delta: null,
      direction: "none",
      groupDeltas: [],
    };
  }

  const latest = scoredSnapshots[0];
  const prev = scoredSnapshots[1] ?? null;
  const delta = prev ? round2(latest.score - prev.score) : null;

  const prevGroupMap = new Map(
    (prev?.groupScores ?? []).map((g) => [g.groupCode, g.score])
  );
  const groupDeltas = latest.groupScores.map((g) => {
    const pScore = prevGroupMap.get(g.groupCode) ?? null;
    const gDelta =
      g.score !== null && pScore !== null ? round2(g.score - pScore) : null;
    return {
      groupCode: g.groupCode,
      groupName: g.groupName,
      latestScore: g.score,
      previousScore: pScore,
      delta: gDelta,
      direction: deltaDirection(gDelta),
    };
  });

  return {
    latestCycleId: latest.cycleId,
    latestCycleName: latest.cycleName,
    latestScore: latest.score,
    previousCycleId: prev?.cycleId ?? null,
    previousCycleName: prev?.cycleName ?? null,
    previousScore: prev?.score ?? null,
    delta,
    direction: deltaDirection(delta),
    groupDeltas,
  };
}

export function getAssessmentDeltaForEmployee(
  actor: SessionUser,
  employeeId: string
): AssessmentDeltaView {
  const db = loadSandboxDb();
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ CD.");
  if (!canViewEmployee(actor, emp)) throw new Error("FORBIDDEN");
  if (!canViewTotalScore(actor, emp)) {
    return {
      latestCycleId: null,
      latestCycleName: null,
      latestScore: null,
      previousCycleId: null,
      previousCycleName: null,
      previousScore: null,
      delta: null,
      direction: "none",
      groupDeltas: [],
    };
  }
  const restrictToPublishedOnly = Boolean(
    actor.employeeId &&
      actor.employeeId === emp.id &&
      !actor.roles.some(
        (r) => r === "system_admin" || r === "gom" || r === "caddy_master"
      )
  );
  return buildDeltaViewInDb(db, employeeId, {
    onlyPublished: restrictToPublishedOnly,
  });
}

export function getCareerPathForUser(
  actor: SessionUser,
  employeeId: string
): CareerPathProfile {
  const db = loadSandboxDb();
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ CD.");
  if (!canViewEmployee(actor, emp)) throw new Error("FORBIDDEN");

  const pos = db.positions.find((p) => p.id === emp.positionId);
  const currentCode = pos?.code ?? "CADDIE_C";
  const isOutsideLadder = !pos?.isInCareerPath || currentCode === "GOM";

  const today = getTodayIsoLocal();
  const tenureMonths = computeTenureMonths(emp.hireDate, today);
  const penaltyDaysLast6Months = computePenaltyDaysLast6Months(db, emp.id, today);

  const restrictToPublishedOnly = Boolean(
    actor.employeeId &&
      actor.employeeId === emp.id &&
      !actor.roles.some(
        (r) => r === "system_admin" || r === "gom" || r === "caddy_master"
      )
  );

  const deltaView = canViewTotalScore(actor, emp)
    ? buildDeltaViewInDb(db, emp.id, {
        onlyPublished: restrictToPublishedOnly,
      })
    : {
        latestCycleId: null,
        latestCycleName: null,
        latestScore: null,
        previousCycleId: null,
        previousCycleName: null,
        previousScore: null,
        delta: null,
        direction: "none" as const,
        groupDeltas: [],
      };

  const latestEdpScore =
    canViewTotalScore(actor, emp)
      ? deltaView.latestScore ?? emp.publicSkillRating
      : null;

  const completedCourseIds = new Set(
    db.courseEnrollments
      .filter((e) => e.employeeId === emp.id && e.status === "completed")
      .map((e) => e.courseId)
  );
  const completedCourseCodes = db.trainingCourses
    .filter((c) => completedCourseIds.has(c.id))
    .map((c) => c.code);
  const completedCourseSet = new Set(completedCourseCodes);

  const currentIdx = CAREER_PATH_LADDER.findIndex(
    (s) => s.positionCode === currentCode
  );
  const nextIdx =
    isOutsideLadder || currentIdx < 0
      ? -1
      : Math.min(CAREER_PATH_LADDER.length - 1, currentIdx + 1);

  const buildStepReqs = (
    step: (typeof CAREER_PATH_LADDER)[number]
  ): CareerPathRequirement[] => {
    const reqs: CareerPathRequirement[] = [
      {
        key: "score",
        label: "Điểm đánh giá EDP gần nhất",
        met: latestEdpScore !== null && latestEdpScore >= step.minScore,
        currentText:
          latestEdpScore !== null ? `${latestEdpScore.toFixed(2)}/5` : "Chưa có",
        requiredText: `≥ ${step.minScore.toFixed(1)}/5`,
      },
      {
        key: "tenure",
        label: "Thâm niên công tác",
        met: tenureMonths >= step.minTenureMonths,
        currentText: `${tenureMonths} tháng`,
        requiredText: `≥ ${step.minTenureMonths} tháng`,
      },
      {
        key: "penalty",
        label: "Số ngày phạt trong 6 tháng gần nhất",
        met: penaltyDaysLast6Months <= step.maxPenaltyDays6m,
        currentText: `${penaltyDaysLast6Months} ngày`,
        requiredText: `≤ ${step.maxPenaltyDays6m} ngày`,
      },
    ];
    for (const courseCode of step.requiredCourseCodes) {
      reqs.push({
        key: `course_${courseCode}`,
        label: `Khóa đào tạo bắt buộc (${courseCode})`,
        met: completedCourseSet.has(courseCode),
        currentText: completedCourseSet.has(courseCode)
          ? "Đã hoàn thành"
          : "Chưa đạt",
        requiredText: "Hoàn thành đạt chuẩn",
      });
    }
    return reqs;
  };

  const steps: CareerPathStepView[] = CAREER_PATH_LADDER.map((step, idx) => {
    const isCurrent = !isOutsideLadder && idx === currentIdx;
    const isReached = !isOutsideLadder && currentIdx >= 0 && idx <= currentIdx;
    const isNextTarget =
      !isOutsideLadder &&
      currentIdx >= 0 &&
      currentIdx < CAREER_PATH_LADDER.length - 1 &&
      idx === nextIdx;

    return {
      stepOrder: step.stepOrder,
      positionCode: step.positionCode,
      label: step.label,
      isCurrent,
      isReached,
      isNextTarget,
      requirementsForStep: buildStepReqs(step),
    };
  });

  const nextStep =
    !isOutsideLadder &&
    currentIdx >= 0 &&
    currentIdx < CAREER_PATH_LADDER.length - 1
      ? steps[nextIdx]
      : null;

  return {
    employeeId: emp.id,
    cdCode: emp.cdCode,
    fullName: emp.fullName,
    currentPositionCode: currentCode,
    currentPositionName: pos?.name ?? "Caddie",
    caddieGrade: emp.caddieGrade,
    isOutsideLadder,
    ceilingNote:
      "Lộ trình phát triển nghề nghiệp chuẩn bộ phận Caddie đến Caddie Master.",
    tenureMonths,
    latestEdpScore,
    penaltyDaysLast6Months,
    completedCourseCodes,
    steps,
    nextStepRequirements: nextStep ? nextStep.requirementsForStep : [],
    deltaView,
  };
}

function toNineBoxCardView(
  db: SandboxDatabase,
  placement: NineBoxPlacement
): NineBoxCardView | null {
  const emp = db.employees.find((e) => e.id === placement.employeeId);
  if (!emp || emp.employmentStatus === "resigned") return null;
  const pos = db.positions.find((p) => p.id === emp.positionId);
  if (pos && (!pos.isInCareerPath || pos.code === "GOM")) return null;
  const team = emp.teamId ? db.teams.find((t) => t.id === emp.teamId) : null;

  return {
    ...clone(placement),
    cdCode: emp.cdCode,
    employeeCode: emp.employeeCode,
    fullName: emp.fullName,
    teamId: emp.teamId,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    positionCode: pos?.code ?? "CADDIE_C",
    positionName: pos?.name ?? "CD",
    caddieGrade: emp.caddieGrade,
    deltaView: buildDeltaViewInDb(db, emp.id),
  };
}

function emptyBoxCounts(): Record<NineBoxCode, number> {
  return {
    B1: 0,
    B2: 0,
    B3: 0,
    B4: 0,
    B5: 0,
    B6: 0,
    B7: 0,
    B8: 0,
    B9: 0,
  };
}

export function getNineBoxOverviewForUser(
  actor: SessionUser,
  filters?: { teamId?: string; grade?: string; search?: string }
): NineBoxOverviewResult {
  if (!canViewTalent9Box(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const rawSearch = filters?.search?.trim() || "";

  const cards = db.nineBoxPlacements
    .map((p) => toNineBoxCardView(db, p))
    .map((c) => {
      if (!c) return null;
      if (filters?.teamId && filters.teamId !== "all" && c.teamId !== filters.teamId) {
        return null;
      }
      if (filters?.grade && filters.grade !== "all" && c.caddieGrade !== filters.grade) {
        return null;
      }
      const rank = rawSearch
        ? getCdNameSearchRank(
            { cdCode: c.cdCode, fullName: c.fullName, extraText: c.teamName },
            rawSearch
          )
        : 0;
      if (rank === null) return null;
      return { c, rank };
    })
    .filter((x): x is { c: NineBoxCardView; rank: number } => x !== null)
    .sort((a, b) => {
      if (rawSearch && a.rank !== b.rank) return a.rank - b.rank;
      return sortCdCodeAsc(a.c.cdCode, b.c.cdCode);
    })
    .map(({ c }) => c);

  const boxCounts = emptyBoxCounts();
  for (const card of cards) {
    boxCounts[card.boxCode] = (boxCounts[card.boxCode] ?? 0) + 1;
  }

  const potentialByEmployeeId: Record<string, PotentialAssessment> = {};
  for (const pa of db.potentialAssessments) {
    potentialByEmployeeId[pa.employeeId] = clone(pa);
  }

  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const eligibleCandidates = db.employees
    .filter((e) => {
      if (e.employmentStatus === "resigned") return false;
      const pos = db.positions.find((p) => p.id === e.positionId);
      return Boolean(pos?.isInCareerPath && pos.code !== "GOM");
    })
    .sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode))
    .map((e) => ({
      id: e.id,
      cdCode: e.cdCode,
      fullName: e.fullName,
      teamCode: e.teamId ? teamMap.get(e.teamId)?.code ?? null : null,
    }));

  return {
    cards,
    boxCounts,
    auditLogs: clone(
      [...db.nineBoxAuditLogs].sort((a, b) =>
        compareIsoDesc(a.createdAt, b.createdAt)
      )
    ),
    potentialByEmployeeId,
    eligibleCandidates,
  };
}

export function savePotentialAssessmentForUser(
  actor: SessionUser,
  input: {
    employeeId: string;
    cycleId?: string | null;
    criteriaScores: Record<PotentialCriterionCode, 1 | 2 | 3 | 4 | 5>;
    notes?: string | null;
  }
): NineBoxCardView {
  if (!canViewTalent9Box(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const emp = db.employees.find((e) => e.id === input.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ nhân sự.");
  const pos = db.positions.find((p) => p.id === emp.positionId);
  if (pos && (!pos.isInCareerPath || pos.code === "GOM")) {
    throw new Error("GOM nằm ngoài phạm vi ma trận 9-Box của đội ngũ CD.");
  }

  const values = POTENTIAL_CRITERIA.map(
    (c) => input.criteriaScores[c.code] ?? 3
  );
  const potentialScore = round2(
    values.reduce((acc, v) => acc + v, 0) / values.length
  );
  const potentialBand = scoreToTalentBand(potentialScore);

  const now = new Date().toISOString();
  const cycleId = input.cycleId ?? null;

  let pa = db.potentialAssessments.find(
    (p) => p.employeeId === emp.id && p.cycleId === cycleId
  );
  if (!pa) {
    pa = {
      id: crypto.randomUUID(),
      employeeId: emp.id,
      cycleId,
      criteriaScores: input.criteriaScores,
      potentialScore,
      potentialBand,
      notes: input.notes?.trim() || null,
      assessedBy: actor.id,
      assessedByName: actor.fullName,
      createdAt: now,
      updatedAt: now,
    };
    db.potentialAssessments.unshift(pa);
  } else {
    pa.criteriaScores = input.criteriaScores;
    pa.potentialScore = potentialScore;
    pa.potentialBand = potentialBand;
    pa.notes = input.notes?.trim() || null;
    pa.assessedBy = actor.id;
    pa.assessedByName = actor.fullName;
    pa.updatedAt = now;
  }

  const deltaView = buildDeltaViewInDb(db, emp.id);
  const perfScore = deltaView.latestScore ?? emp.publicSkillRating ?? 3.2;
  const perfBand = scoreToTalentBand(perfScore);
  const newBoxCode = bandsToBoxCode(perfBand, potentialBand);

  let nb = db.nineBoxPlacements.find((n) => n.employeeId === emp.id);
  const prevBox = nb?.boxCode ?? null;
  if (!nb) {
    nb = {
      id: crypto.randomUUID(),
      employeeId: emp.id,
      cycleId,
      performanceBand: perfBand,
      potentialBand,
      boxCode: newBoxCode,
      performanceScore: round2(perfScore),
      potentialScore,
      isManualOverride: false,
      overrideReason: null,
      updatedBy: actor.id,
      updatedByName: actor.fullName,
      createdAt: now,
      updatedAt: now,
    };
    db.nineBoxPlacements.unshift(nb);
  } else {
    nb.performanceBand = perfBand;
    nb.potentialBand = potentialBand;
    nb.boxCode = newBoxCode;
    nb.performanceScore = round2(perfScore);
    nb.potentialScore = potentialScore;
    nb.isManualOverride = false;
    nb.updatedBy = actor.id;
    nb.updatedByName = actor.fullName;
    nb.updatedAt = now;
  }

  db.nineBoxAuditLogs.unshift({
    id: crypto.randomUUID(),
    placementId: nb.id,
    employeeId: emp.id,
    fromBoxCode: prevBox,
    toBoxCode: newBoxCode,
    reason: `Đánh giá 8 tiêu chí Potential (${potentialScore}/5)`,
    actorUserId: actor.id,
    actorName: actor.fullName,
    createdAt: now,
  });

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "SAVE_POTENTIAL_ASSESSMENT",
    entityType: "nine_box",
    entityId: emp.id,
    newData: { potentialScore, potentialBand, boxCode: newBoxCode },
    reason: `Chấm Potential 8 tiêu chí cho ${emp.cdCode ? `CD ${emp.cdCode}` : emp.fullName}`,
  });

  return toNineBoxCardView(db, nb)!;
}

export function moveNineBoxPlacementForUser(
  actor: SessionUser,
  input: {
    employeeId: string;
    toBoxCode: NineBoxCode;
    reason: string;
  }
): NineBoxCardView {
  if (!canViewTalent9Box(actor)) {
    throw new Error("FORBIDDEN");
  }
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5) {
    throw new Error("Lý do điều chỉnh ô 9-Box bắt buộc tối thiểu 5 ký tự.");
  }

  const db = loadSandboxDb();
  const emp = db.employees.find((e) => e.id === input.employeeId);
  if (!emp) throw new Error("Không tìm thấy hồ sơ nhân sự.");

  const { performanceBand, potentialBand } = boxCodeToBands(input.toBoxCode);
  const now = new Date().toISOString();

  let nb = db.nineBoxPlacements.find((n) => n.employeeId === emp.id);
  const prevBox = nb?.boxCode ?? null;

  if (!nb) {
    nb = {
      id: crypto.randomUUID(),
      employeeId: emp.id,
      cycleId: null,
      performanceBand,
      potentialBand,
      boxCode: input.toBoxCode,
      performanceScore: emp.publicSkillRating ?? null,
      potentialScore: 3,
      isManualOverride: true,
      overrideReason: cleanReason,
      updatedBy: actor.id,
      updatedByName: actor.fullName,
      createdAt: now,
      updatedAt: now,
    };
    db.nineBoxPlacements.unshift(nb);
  } else {
    nb.performanceBand = performanceBand;
    nb.potentialBand = potentialBand;
    nb.boxCode = input.toBoxCode;
    nb.isManualOverride = true;
    nb.overrideReason = cleanReason;
    nb.updatedBy = actor.id;
    nb.updatedByName = actor.fullName;
    nb.updatedAt = now;
  }

  db.nineBoxAuditLogs.unshift({
    id: crypto.randomUUID(),
    placementId: nb.id,
    employeeId: emp.id,
    fromBoxCode: prevBox,
    toBoxCode: input.toBoxCode,
    reason: cleanReason,
    actorUserId: actor.id,
    actorName: actor.fullName,
    createdAt: now,
  });

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "MOVE_NINE_BOX",
    entityType: "nine_box",
    entityId: emp.id,
    oldData: { boxCode: prevBox },
    newData: { boxCode: input.toBoxCode },
    reason: cleanReason,
  });

  return toNineBoxCardView(db, nb)!;
}

function toSuccessionPlanView(
  db: SandboxDatabase,
  plan: SuccessionPlan
): SuccessionPlanView {
  const cand = db.employees.find((e) => e.id === plan.candidateEmployeeId);
  const candPos = cand
    ? db.positions.find((p) => p.id === cand.positionId)
    : null;
  const candTeam = cand?.teamId
    ? db.teams.find((t) => t.id === cand.teamId)
    : null;
  const targetTeam = plan.targetTeamId
    ? db.teams.find((t) => t.id === plan.targetTeamId)
    : null;

  const delta = cand ? buildDeltaViewInDb(db, cand.id) : null;

  return {
    ...clone(plan),
    targetPositionLabel:
      plan.targetPositionCode === "CADDIE_MASTER"
        ? "Caddie Master"
        : `Tổ trưởng${targetTeam ? ` — ${targetTeam.name}` : ""}`,
    targetTeamName: targetTeam?.name ?? null,
    candidateCdCode: cand?.cdCode ?? null,
    candidateEmployeeCode: cand?.employeeCode ?? "",
    candidateName: cand?.fullName ?? "Ứng viên",
    candidatePositionName: candPos?.name ?? "CD",
    candidateGrade: cand?.caddieGrade ?? null,
    candidateTeamName: candTeam?.name ?? null,
    candidateEdpScore: delta?.latestScore ?? cand?.publicSkillRating ?? null,
  };
}

export function getSuccessionOverviewForUser(
  actor: SessionUser
): SuccessionOverviewResult {
  if (!canViewTalent9Box(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const posMap = new Map(db.positions.map((p) => [p.id, p]));
  const resolveTalentPositionCode = (positionId: string): string => {
    const code = posMap.get(positionId)?.code?.trim().toUpperCase();
    if (code) return code;
    if (positionId === "pos-master") return "CADDIE_MASTER";
    if (positionId === "pos-leader" || positionId === "pos-supervisor") {
      return "TEAM_LEADER";
    }
    return "";
  };

  const incumbentMaster = db.employees.find(
    (e) =>
      e.employmentStatus !== "resigned" &&
      resolveTalentPositionCode(e.positionId) === "CADDIE_MASTER"
  );

  const slotsDef: Array<{
    slotKey: string;
    targetPositionCode: SuccessionTargetPositionCode;
    targetTeamId: string | null;
    slotLabel: string;
    incumbentName: string | null;
  }> = [
    {
      slotKey: "CADDIE_MASTER",
      targetPositionCode: "CADDIE_MASTER",
      targetTeamId: null,
      slotLabel: "Caddie Master",
      incumbentName: incumbentMaster?.fullName ?? null,
    },
    ...db.teams
      .filter((t) => t.teamType === "caddie_squad")
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((t) => {
        const assignedLead = t.leadEmployeeId
          ? db.employees.find(
              (e) => e.id === t.leadEmployeeId && e.employmentStatus !== "resigned"
            )
          : undefined;
        const fallbackTeamLeader =
          assignedLead ??
          db.employees.find(
            (e) =>
              e.employmentStatus !== "resigned" &&
              e.teamId === t.id &&
              resolveTalentPositionCode(e.positionId) === "TEAM_LEADER"
          );
        return {
          slotKey: `TEAM_LEADER_${t.id}`,
          targetPositionCode: "TEAM_LEADER" as const,
          targetTeamId: t.id,
          slotLabel: `Tổ trưởng — ${t.name}`,
          incumbentName: fallbackTeamLeader?.fullName ?? null,
        };
      }),
  ];

  const slots: SuccessionSlotOverview[] = slotsDef.map((slot) => {
    const matching = db.successionPlans
      .filter(
        (sp) =>
          (sp.targetPositionCode === slot.targetPositionCode ||
            (slot.targetPositionCode === "TEAM_LEADER" &&
              sp.targetPositionCode === "CADDIE_SUPERVISOR")) &&
          (slot.targetTeamId === null || sp.targetTeamId === slot.targetTeamId)
      )
      .map((sp) => toSuccessionPlanView(db, sp));

    const activeCandidates = matching.filter((m) => m.status !== "rejected");
    return {
      ...slot,
      candidates: matching,
      approvedCount: matching.filter((m) => m.status === "approved").length,
      zeroCandidateAlert: activeCandidates.length === 0,
    };
  });

  const candidates = db.employees
    .filter((e) => {
      if (e.employmentStatus === "resigned") return false;
      const pos = db.positions.find((p) => p.id === e.positionId);
      return Boolean(pos?.isInCareerPath && pos.code !== "GOM");
    })
    .sort((a, b) => sortCdCodeAsc(a.cdCode, b.cdCode))
    .map((e) => {
      const pos = db.positions.find((p) => p.id === e.positionId);
      return {
        id: e.id,
        cdCode: e.cdCode,
        fullName: e.fullName,
        positionName: pos?.name ?? "CD",
        teamCode: e.teamId ? teamMap.get(e.teamId)?.code ?? null : null,
      };
    });

  return {
    slots,
    zeroCandidateCount: slots.filter((s) => s.zeroCandidateAlert).length,
    candidates,
    canApproveSuccession: actor.roles.includes("gom"),
  };
}

export function nominateSuccessionCandidateForUser(
  actor: SessionUser,
  input: {
    targetPositionCode: SuccessionTargetPositionCode;
    targetTeamId?: string | null;
    candidateEmployeeId: string;
    readiness: SuccessionReadiness;
    notes?: string | null;
  }
): SuccessionPlanView {
  if (!canViewTalent9Box(actor)) {
    throw new Error("FORBIDDEN");
  }
  if (
    input.targetPositionCode !== "CADDIE_MASTER" &&
    input.targetPositionCode !== "TEAM_LEADER" &&
    input.targetPositionCode !== "CADDIE_SUPERVISOR"
  ) {
    throw new Error(
      "Chỉ hỗ trợ quy hoạch kế nhiệm cho vị trí Tổ trưởng và Caddie Master."
    );
  }

  const db = loadSandboxDb();
  const cand = db.employees.find((e) => e.id === input.candidateEmployeeId);
  if (!cand) throw new Error("Không tìm thấy ứng viên.");

  const now = new Date().toISOString();
  const plan: SuccessionPlan = {
    id: crypto.randomUUID(),
    targetPositionCode: input.targetPositionCode,
    targetTeamId:
      input.targetPositionCode === "CADDIE_MASTER"
        ? null
        : input.targetTeamId ?? cand.teamId ?? null,
    candidateEmployeeId: cand.id,
    readiness: input.readiness,
    status: actor.roles.includes("gom") ? "approved" : "nominated",
    notes: input.notes?.trim() || null,
    nominatedBy: actor.id,
    nominatedByName: actor.fullName,
    approvedBy: actor.roles.includes("gom") ? actor.id : null,
    approvedByName: actor.roles.includes("gom") ? actor.fullName : null,
    approvedAt: actor.roles.includes("gom") ? now : null,
    createdAt: now,
    updatedAt: now,
  };
  db.successionPlans.unshift(plan);
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "NOMINATE_SUCCESSION",
    entityType: "succession_plan",
    entityId: plan.id,
    newData: {
      targetPositionCode: plan.targetPositionCode,
      targetTeamId: plan.targetTeamId,
      candidateEmployeeId: plan.candidateEmployeeId,
      readiness: plan.readiness,
    },
    reason: `Đề cử kế nhiệm ${plan.targetPositionCode} cho ${cand.fullName}`,
  });

  return toSuccessionPlanView(db, plan);
}

export function reviewSuccessionPlanForUser(
  actor: SessionUser,
  planId: string,
  decision: "approved" | "rejected",
  note?: string
): SuccessionPlanView {
  if (!actor.roles.includes("gom")) {
    throw new Error("Chỉ GOM mới có quyền phê duyệt danh sách kế nhiệm.");
  }
  const db = loadSandboxDb();
  const plan = db.successionPlans.find((s) => s.id === planId);
  if (!plan) throw new Error("Không tìm thấy đề cử kế nhiệm.");

  const now = new Date().toISOString();
  const prevStatus = plan.status;
  plan.status = decision;
  plan.approvedBy = actor.id;
  plan.approvedByName = actor.fullName;
  plan.approvedAt = now;
  if (note?.trim()) {
    plan.notes = note.trim();
  }
  plan.updatedAt = now;

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "REVIEW_SUCCESSION",
    entityType: "succession_plan",
    entityId: plan.id,
    oldData: { status: prevStatus },
    newData: { status: decision },
    reason:
      note?.trim() ||
      `GOM ${decision === "approved" ? "phê duyệt" : "từ chối"} ứng viên kế nhiệm`,
  });

  return toSuccessionPlanView(db, plan);
}

export function getCaddieProfileReportDataForUser(
  actor: SessionUser,
  employeeId: string
): CaddieProfileReportData {
  const detail = getEmployeeDetailForUser(actor, employeeId);
  if (!detail) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const careerPath = getCareerPathForUser(actor, employeeId);
  const idpHub = listIdpHubForUser(actor, { employeeId });
  const trainingData = listTrainingSessionsForUser(actor, { employeeId });
  const opsStats = canReadOpsForEmployee(actor, detail.employee)
    ? getOpsStatisticsForUser(actor, { employeeId })
    : null;

  const restrictToPublishedOnly = Boolean(
    actor.employeeId &&
      actor.employeeId === employeeId &&
      !actor.roles.some(
        (r) => r === "system_admin" || r === "gom" || r === "caddy_master"
      )
  );

  const latestCycle = [...db.assessmentCycles]
    .filter((c) =>
      restrictToPublishedOnly
        ? c.status === "published" || c.status === "locked"
        : true
    )
    .sort((a, b) => compareIsoDesc(a.endDate, b.endDate))
    .find((c) =>
      db.assessmentAssignments.some(
        (a) => a.cycleId === c.id && a.employeeId === employeeId
      )
    );
  const latestAsg = latestCycle
    ? db.assessmentAssignments.find(
        (a) => a.cycleId === latestCycle.id && a.employeeId === employeeId
      )
    : null;

  const allowScore = canViewTotalScore(actor, detail.employee);

  return {
    employee: detail.employee,
    latestCycleName: latestCycle?.name ?? null,
    latestFinalScore: allowScore
      ? latestAsg?.finalTotalScore ??
        latestAsg?.calibratedTotalScore ??
        latestAsg?.managerTotalScore ??
        detail.employee.edpTotalScore
      : null,
    groupScores: allowScore ? latestAsg?.groupScoresJson ?? [] : [],
    opsStats,
    idpGoals: idpHub.goals,
    trainingReports: trainingData.reports.filter(
      (r) => r.reportStatus === "submitted"
    ),
    careerPath,
    recentHistory: detail.history.slice(0, 8),
  };
}

export function getExecutiveReportDataForUser(
  actor: SessionUser
): ExecutiveReportData {
  if (!canViewTalent9Box(actor)) {
    throw new Error("FORBIDDEN");
  }
  const db = loadSandboxDb();
  const nineBox = getNineBoxOverviewForUser(actor);
  const succession = getSuccessionOverviewForUser(actor);

  const activeCaddies = db.employees.filter(
    (e) => e.employmentStatus !== "resigned" && Boolean(e.cdCode)
  );

  const teamBreakdown = db.teams
    .filter((t) => t.teamType === "caddie_squad")
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((t) => {
      const members = activeCaddies.filter((c) => c.teamId === t.id);
      const scored = members.filter((m) => m.publicSkillRating !== null);
      const avgScore =
        scored.length > 0
          ? round2(
              scored.reduce((acc, m) => acc + (m.publicSkillRating ?? 0), 0) /
                scored.length
            )
          : null;
      return {
        teamCode: t.code,
        teamName: t.name,
        count: members.length,
        avgScore,
      };
    });

  const sortedByScore = [...nineBox.cards].sort(
    (a, b) => (b.performanceScore ?? 0) - (a.performanceScore ?? 0)
  );

  return {
    generatedAt: new Date().toISOString(),
    totalActiveCaddies: activeCaddies.length,
    teamBreakdown,
    boxCounts: nineBox.boxCounts,
    topPerformers: sortedByScore.slice(0, 6),
    watchList: [...sortedByScore].reverse().slice(0, 6),
    successionZeroAlerts: succession.slots
      .filter((s) => s.zeroCandidateAlert)
      .map((s) => s.slotLabel),
    successionSlots: succession.slots,
  };
}
