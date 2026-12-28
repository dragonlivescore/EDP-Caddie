import type {
  AssessmentDeltaView,
  CareerPathProfile,
  EmployeeHistoryEvent,
  EmployeeViewModel,
  GroupScoreBreakdown,
  IdpGoalView,
  NineBoxAuditLog,
  NineBoxCardView,
  NineBoxCode,
  OpsStatisticsResult,
  PotentialAssessment,
  PotentialCriterionCode,
  SessionUser,
  SuccessionPlanView,
  SuccessionReadiness,
  SuccessionSlotOverview,
  SuccessionTargetPositionCode,
  TrainingSessionReportView,
} from "@/types/domain";

export interface NineBoxOverviewResult {
  cards: NineBoxCardView[];
  boxCounts: Record<NineBoxCode, number>;
  auditLogs: NineBoxAuditLog[];
  potentialByEmployeeId: Record<string, PotentialAssessment>;
  eligibleCandidates: Array<{
    id: string;
    cdCode: string | null;
    fullName: string;
    teamCode: string | null;
  }>;
}

export interface SuccessionOverviewResult {
  slots: SuccessionSlotOverview[];
  zeroCandidateCount: number;
  candidates: Array<{
    id: string;
    cdCode: string | null;
    fullName: string;
    positionName: string;
    teamCode: string | null;
  }>;
  canApproveSuccession: boolean;
}

export interface CaddieProfileReportData {
  employee: EmployeeViewModel;
  latestCycleName: string | null;
  latestFinalScore: number | null;
  groupScores: GroupScoreBreakdown[];
  opsStats: OpsStatisticsResult | null;
  idpGoals: IdpGoalView[];
  trainingReports: TrainingSessionReportView[];
  careerPath: CareerPathProfile;
  recentHistory: EmployeeHistoryEvent[];
}

export interface ExecutiveReportData {
  generatedAt: string;
  totalActiveCaddies: number;
  teamBreakdown: Array<{
    teamCode: string;
    teamName: string;
    count: number;
    avgScore: number | null;
  }>;
  boxCounts: Record<NineBoxCode, number>;
  topPerformers: NineBoxCardView[];
  watchList: NineBoxCardView[];
  successionZeroAlerts: string[];
  successionSlots: SuccessionSlotOverview[];
}

export interface TalentRepository {
  readonly mode: "postgres" | "supabase" | "sandbox";

  getAssessmentDeltaForEmployee(
    actor: SessionUser,
    employeeId: string
  ): Promise<AssessmentDeltaView>;

  getCareerPathForUser(
    actor: SessionUser,
    employeeId: string
  ): Promise<CareerPathProfile>;

  getNineBoxOverviewForUser(
    actor: SessionUser,
    filters?: { teamId?: string; grade?: string; search?: string }
  ): Promise<NineBoxOverviewResult>;

  savePotentialAssessmentForUser(
    actor: SessionUser,
    input: {
      employeeId: string;
      cycleId?: string | null;
      criteriaScores: Record<PotentialCriterionCode, 1 | 2 | 3 | 4 | 5>;
      notes?: string | null;
    }
  ): Promise<NineBoxCardView>;

  moveNineBoxPlacementForUser(
    actor: SessionUser,
    input: {
      employeeId: string;
      toBoxCode: NineBoxCode;
      reason: string;
    }
  ): Promise<NineBoxCardView>;

  getSuccessionOverviewForUser(
    actor: SessionUser
  ): Promise<SuccessionOverviewResult>;

  nominateSuccessionCandidateForUser(
    actor: SessionUser,
    input: {
      targetPositionCode: SuccessionTargetPositionCode;
      targetTeamId?: string | null;
      candidateEmployeeId: string;
      readiness: SuccessionReadiness;
      notes?: string | null;
    }
  ): Promise<SuccessionPlanView>;

  reviewSuccessionPlanForUser(
    actor: SessionUser,
    planId: string,
    decision: "approved" | "rejected",
    note?: string
  ): Promise<SuccessionPlanView>;

  getCaddieProfileReportDataForUser(
    actor: SessionUser,
    employeeId: string
  ): Promise<CaddieProfileReportData>;

  getExecutiveReportDataForUser(
    actor: SessionUser
  ): Promise<ExecutiveReportData>;
}
