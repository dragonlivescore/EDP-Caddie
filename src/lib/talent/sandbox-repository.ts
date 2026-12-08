import type {
  CaddieProfileReportData,
  ExecutiveReportData,
  NineBoxOverviewResult,
  SuccessionOverviewResult,
  TalentRepository,
} from "./interface";
import {
  getAssessmentDeltaForEmployee,
  getCaddieProfileReportDataForUser,
  getCareerPathForUser,
  getExecutiveReportDataForUser,
  getNineBoxOverviewForUser,
  getSuccessionOverviewForUser,
  moveNineBoxPlacementForUser,
  nominateSuccessionCandidateForUser,
  reviewSuccessionPlanForUser,
  savePotentialAssessmentForUser,
} from "./repository";
import type {
  AssessmentDeltaView,
  CareerPathProfile,
  NineBoxCardView,
  NineBoxCode,
  PotentialCriterionCode,
  SessionUser,
  SuccessionPlanView,
  SuccessionReadiness,
  SuccessionTargetPositionCode,
} from "@/types/domain";

export class SandboxTalentRepository implements TalentRepository {
  readonly mode = "sandbox" as const;

  async getAssessmentDeltaForEmployee(
    actor: SessionUser,
    employeeId: string
  ): Promise<AssessmentDeltaView> {
    return getAssessmentDeltaForEmployee(actor, employeeId);
  }

  async getCareerPathForUser(
    actor: SessionUser,
    employeeId: string
  ): Promise<CareerPathProfile> {
    return getCareerPathForUser(actor, employeeId);
  }

  async getNineBoxOverviewForUser(
    actor: SessionUser,
    filters?: { teamId?: string; grade?: string; search?: string }
  ): Promise<NineBoxOverviewResult> {
    return getNineBoxOverviewForUser(actor, filters);
  }

  async savePotentialAssessmentForUser(
    actor: SessionUser,
    input: {
      employeeId: string;
      cycleId?: string | null;
      criteriaScores: Record<PotentialCriterionCode, 1 | 2 | 3 | 4 | 5>;
      notes?: string | null;
    }
  ): Promise<NineBoxCardView> {
    return savePotentialAssessmentForUser(actor, input);
  }

  async moveNineBoxPlacementForUser(
    actor: SessionUser,
    input: {
      employeeId: string;
      toBoxCode: NineBoxCode;
      reason: string;
    }
  ): Promise<NineBoxCardView> {
    return moveNineBoxPlacementForUser(actor, input);
  }

  async getSuccessionOverviewForUser(
    actor: SessionUser
  ): Promise<SuccessionOverviewResult> {
    return getSuccessionOverviewForUser(actor);
  }

  async nominateSuccessionCandidateForUser(
    actor: SessionUser,
    input: {
      targetPositionCode: SuccessionTargetPositionCode;
      targetTeamId?: string | null;
      candidateEmployeeId: string;
      readiness: SuccessionReadiness;
      notes?: string | null;
    }
  ): Promise<SuccessionPlanView> {
    return nominateSuccessionCandidateForUser(actor, input);
  }

  async reviewSuccessionPlanForUser(
    actor: SessionUser,
    planId: string,
    decision: "approved" | "rejected",
    note?: string
  ): Promise<SuccessionPlanView> {
    return reviewSuccessionPlanForUser(actor, planId, decision, note);
  }

  async getCaddieProfileReportDataForUser(
    actor: SessionUser,
    employeeId: string
  ): Promise<CaddieProfileReportData> {
    return getCaddieProfileReportDataForUser(actor, employeeId);
  }

  async getExecutiveReportDataForUser(
    actor: SessionUser
  ): Promise<ExecutiveReportData> {
    return getExecutiveReportDataForUser(actor);
  }
}
