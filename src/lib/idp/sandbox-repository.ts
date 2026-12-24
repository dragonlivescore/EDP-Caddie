import type {
  CoursesAndEnrollmentsResult,
  IdpHubResult,
  IdpTrainingRepository,
  TrainingSessionsResult,
} from "./interface";
import {
  addParticipantsToSessionForUser,
  approveIdpGoalForUser,
  assignMentorForGoal,
  createCourseForUser,
  createManualIdpGoalForUser,
  createTrainingSessionForUser,
  ensureOnboardingChecklistForEmployee,
  generateGapBasedIdpsForCycle,
  getTrainingEvidenceForEmployee,
  listCoursesAndEnrollmentsForUser,
  listIdpHubForUser,
  listOnboardingChecklistsForUser,
  listTrainingSessionsForUser,
  recordCourseEnrollmentForUser,
  submitTrainingSessionReportForUser,
  updateIdpGoalProgressForUser,
  updateOnboardingItemStatusForUser,
} from "./repository";
import type {
  CourseEnrollmentStatus,
  CourseEnrollmentView,
  IdpGoalStatus,
  IdpGoalView,
  OnboardingEmployeeSummary,
  OnboardingItemStatus,
  SessionUser,
  TrainingCourse,
  TrainingCourseContentItem,
  TrainingCourseDeliveryMethod,
  TrainingCriterionScoreItem,
  TrainingEvidenceItem,
  TrainingFollowUpStatus,
  TrainingMilestoneCode,
  TrainingSessionReportView,
  TrainingSessionStatus,
  TrainingSessionView,
} from "@/types/domain";

export class SandboxIdpRepository implements IdpTrainingRepository {
  readonly mode = "sandbox" as const;

  async listIdpHubForUser(
    actor: SessionUser,
    filters?: {
      teamId?: string;
      status?: string;
      onlyOverdue?: boolean;
      employeeId?: string;
      search?: string;
    }
  ): Promise<IdpHubResult> {
    return listIdpHubForUser(actor, filters);
  }

  async generateGapBasedIdpsForCycle(
    actor: SessionUser,
    cycleId: string,
    options?: { gapThreshold?: number }
  ): Promise<{ plansCreated: number; goalsCreated: number }> {
    return generateGapBasedIdpsForCycle(actor, cycleId, options);
  }

  async createManualIdpGoalForUser(
    actor: SessionUser,
    input: {
      employeeId: string;
      title: string;
      actionPlan: string;
      groupCode?: string | null;
      criteriaId?: string | null;
      mentorEmployeeId?: string | null;
      dueDate: string;
      targetScore?: number;
    }
  ): Promise<IdpGoalView> {
    return createManualIdpGoalForUser(actor, input);
  }

  async approveIdpGoalForUser(
    actor: SessionUser,
    goalId: string,
    note?: string
  ): Promise<IdpGoalView> {
    return approveIdpGoalForUser(actor, goalId, note);
  }

  async assignMentorForGoal(
    actor: SessionUser,
    goalId: string,
    mentorEmployeeId: string | null,
    note?: string
  ): Promise<IdpGoalView> {
    return assignMentorForGoal(actor, goalId, mentorEmployeeId, note);
  }

  async updateIdpGoalProgressForUser(
    actor: SessionUser,
    goalId: string,
    input: {
      status?: IdpGoalStatus;
      progressPercent?: number;
      actionType?: "status_change" | "mentor_checkin";
      note?: string;
    }
  ): Promise<IdpGoalView> {
    return updateIdpGoalProgressForUser(actor, goalId, input);
  }

  async listCoursesAndEnrollmentsForUser(
    actor: SessionUser,
    filters?: { groupCode?: string; employeeId?: string }
  ): Promise<CoursesAndEnrollmentsResult> {
    return listCoursesAndEnrollmentsForUser(actor, filters);
  }

  async createCourseForUser(
    actor: SessionUser,
    input: {
      code: string;
      title: string;
      description?: string;
      competencyGroupCode: string;
      linkedMilestone?: TrainingMilestoneCode | null;
      trainingContentItems?: TrainingCourseContentItem[];
      targetAudiences?: string[];
      deliveryMethod?: TrainingCourseDeliveryMethod;
      durationHours: number;
      passScore?: number;
      isMandatoryOnboarding?: boolean;
    }
  ): Promise<TrainingCourse> {
    return createCourseForUser(actor, input);
  }

  async recordCourseEnrollmentForUser(
    actor: SessionUser,
    input: {
      courseId: string;
      employeeId: string;
      preTestScore?: number | null;
      postTestScore?: number | null;
      status?: CourseEnrollmentStatus;
      notes?: string | null;
    }
  ): Promise<{
    enrollment: CourseEnrollmentView;
    unlockedMilestones: TrainingMilestoneCode[];
  }> {
    return recordCourseEnrollmentForUser(actor, input);
  }

  async listTrainingSessionsForUser(
    actor: SessionUser,
    filters?: {
      employeeId?: string;
      teamId?: string;
      courseId?: string;
      status?: TrainingSessionStatus;
      onlyNeedsFollowUp?: boolean;
    }
  ): Promise<TrainingSessionsResult> {
    return listTrainingSessionsForUser(actor, filters);
  }

  async createTrainingSessionForUser(
    actor: SessionUser,
    input: {
      courseId?: string | null;
      title: string;
      sessionDate: string;
      endDate?: string | null;
      deliveryMethod?: TrainingCourseDeliveryMethod;
      competencyGroupCode?: string;
      linkedMilestone?: TrainingMilestoneCode | null;
      contentItems?: TrainingCourseContentItem[];
      employeeIds: string[];
      summaryNote?: string | null;
    }
  ): Promise<TrainingSessionView> {
    return createTrainingSessionForUser(actor, input);
  }

  async addParticipantsToSessionForUser(
    actor: SessionUser,
    sessionId: string,
    employeeIds: string[]
  ): Promise<TrainingSessionView> {
    return addParticipantsToSessionForUser(actor, sessionId, employeeIds);
  }

  async submitTrainingSessionReportForUser(
    actor: SessionUser,
    reportId: string,
    input: {
      criterionScores: TrainingCriterionScoreItem[];
      followUpStatus?: TrainingFollowUpStatus;
      achievedNotes?: string;
      improvementNotes?: string;
      preTestScore?: number | null;
      postTestScore?: number | null;
      submit?: boolean;
    }
  ): Promise<{
    report: TrainingSessionReportView;
    session: TrainingSessionView;
    unlockedMilestones: TrainingMilestoneCode[];
  }> {
    return submitTrainingSessionReportForUser(actor, reportId, input);
  }

  async listOnboardingChecklistsForUser(
    actor: SessionUser,
    filters?: { teamId?: string; employeeId?: string }
  ): Promise<OnboardingEmployeeSummary[]> {
    return listOnboardingChecklistsForUser(actor, filters);
  }

  async ensureOnboardingChecklistForEmployee(
    actor: SessionUser,
    employeeId: string
  ): Promise<OnboardingEmployeeSummary> {
    return ensureOnboardingChecklistForEmployee(actor, employeeId);
  }

  async updateOnboardingItemStatusForUser(
    actor: SessionUser,
    itemId: string,
    status: OnboardingItemStatus,
    note?: string
  ): Promise<OnboardingEmployeeSummary> {
    return updateOnboardingItemStatusForUser(actor, itemId, status, note);
  }

  async getTrainingEvidenceForEmployee(
    employeeId: string
  ): Promise<TrainingEvidenceItem[]> {
    return getTrainingEvidenceForEmployee(employeeId);
  }
}
