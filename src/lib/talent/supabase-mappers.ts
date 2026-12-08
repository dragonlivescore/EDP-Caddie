import type { SqlRow } from "@/lib/data/supabase-mappers";
import type {
  NineBoxAuditLog,
  NineBoxCode,
  NineBoxPlacement,
  PotentialAssessment,
  PotentialCriterionCode,
  SuccessionPlan,
  SuccessionPlanStatus,
  SuccessionReadiness,
  SuccessionTargetPositionCode,
  TalentBand,
} from "@/types/domain";

const str = (v: unknown, fb = "") =>
  typeof v === "string" ? v : v == null ? fb : String(v);
const nullStr = (v: unknown) =>
  typeof v === "string" ? v : v == null ? null : String(v);
const bool = (v: unknown, fb = false) => (typeof v === "boolean" ? v : fb);
const num = (v: unknown, fb = 0) => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const p = Number(v);
    if (Number.isFinite(p)) return p;
  }
  return fb;
};
const nullNum = (v: unknown) => {
  if (v == null || v === "") return null;
  const p = typeof v === "number" ? v : Number(v);
  return Number.isFinite(p) ? p : null;
};

export function rowToPotentialAssessment(row: SqlRow): PotentialAssessment {
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    cycleId: nullStr(row.cycle_id),
    criteriaScores: (row.criteria_scores_json &&
    typeof row.criteria_scores_json === "object"
      ? row.criteria_scores_json
      : {}) as Record<PotentialCriterionCode, 1 | 2 | 3 | 4 | 5>,
    potentialScore: num(row.potential_score, 3),
    potentialBand: str(row.potential_band, "medium") as TalentBand,
    notes: nullStr(row.notes),
    assessedBy: nullStr(row.assessed_by),
    assessedByName: str(row.assessed_by_name, "Hệ thống"),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function potentialAssessmentToRow(pa: PotentialAssessment): SqlRow {
  return {
    id: pa.id,
    employee_id: pa.employeeId,
    cycle_id: pa.cycleId,
    criteria_scores_json: pa.criteriaScores,
    potential_score: pa.potentialScore,
    potential_band: pa.potentialBand,
    notes: pa.notes,
    assessed_by: pa.assessedBy,
    assessed_by_name: pa.assessedByName,
    created_at: pa.createdAt,
    updated_at: pa.updatedAt,
  };
}

export function rowToNineBoxPlacement(row: SqlRow): NineBoxPlacement {
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    cycleId: nullStr(row.cycle_id),
    performanceBand: str(row.performance_band, "medium") as TalentBand,
    potentialBand: str(row.potential_band, "medium") as TalentBand,
    boxCode: str(row.box_code, "B5") as NineBoxCode,
    performanceScore: nullNum(row.performance_score),
    potentialScore: num(row.potential_score, 3),
    isManualOverride: bool(row.is_manual_override, false),
    overrideReason: nullStr(row.override_reason),
    updatedBy: nullStr(row.updated_by),
    updatedByName: str(row.updated_by_name, "Hệ thống"),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function nineBoxPlacementToRow(nb: NineBoxPlacement): SqlRow {
  return {
    id: nb.id,
    employee_id: nb.employeeId,
    cycle_id: nb.cycleId,
    performance_band: nb.performanceBand,
    potential_band: nb.potentialBand,
    box_code: nb.boxCode,
    performance_score: nb.performanceScore,
    potential_score: nb.potentialScore,
    is_manual_override: nb.isManualOverride,
    override_reason: nb.overrideReason,
    updated_by: nb.updatedBy,
    updated_by_name: nb.updatedByName,
    created_at: nb.createdAt,
    updated_at: nb.updatedAt,
  };
}

export function rowToNineBoxAuditLog(row: SqlRow): NineBoxAuditLog {
  return {
    id: str(row.id),
    placementId: str(row.placement_id),
    employeeId: str(row.employee_id),
    fromBoxCode: nullStr(row.from_box_code) as NineBoxCode | null,
    toBoxCode: str(row.to_box_code, "B5") as NineBoxCode,
    reason: str(row.reason),
    actorUserId: nullStr(row.actor_user_id),
    actorName: str(row.actor_name, "Hệ thống"),
    createdAt: str(row.created_at),
  };
}

export function nineBoxAuditLogToRow(log: NineBoxAuditLog): SqlRow {
  return {
    id: log.id,
    placement_id: log.placementId,
    employee_id: log.employeeId,
    from_box_code: log.fromBoxCode,
    to_box_code: log.toBoxCode,
    reason: log.reason,
    actor_user_id: log.actorUserId,
    actor_name: log.actorName,
    created_at: log.createdAt,
  };
}

export function rowToSuccessionPlan(row: SqlRow): SuccessionPlan {
  return {
    id: str(row.id),
    targetPositionCode: str(
      row.target_position_code,
      "CADDIE_SUPERVISOR"
    ) as SuccessionTargetPositionCode,
    targetTeamId: nullStr(row.target_team_id),
    candidateEmployeeId: str(row.candidate_employee_id),
    readiness: str(row.readiness, "developing") as SuccessionReadiness,
    status: str(row.status, "nominated") as SuccessionPlanStatus,
    notes: nullStr(row.notes),
    nominatedBy: nullStr(row.nominated_by),
    nominatedByName: str(row.nominated_by_name, "Hệ thống"),
    approvedBy: nullStr(row.approved_by),
    approvedByName: nullStr(row.approved_by_name),
    approvedAt: nullStr(row.approved_at),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function successionPlanToRow(sp: SuccessionPlan): SqlRow {
  return {
    id: sp.id,
    target_position_code: sp.targetPositionCode,
    target_team_id: sp.targetTeamId,
    candidate_employee_id: sp.candidateEmployeeId,
    readiness: sp.readiness,
    status: sp.status,
    notes: sp.notes,
    nominated_by: sp.nominatedBy,
    nominated_by_name: sp.nominatedByName,
    approved_by: sp.approvedBy,
    approved_by_name: sp.approvedByName,
    approved_at: sp.approvedAt,
    created_at: sp.createdAt,
    updated_at: sp.updatedAt,
  };
}
