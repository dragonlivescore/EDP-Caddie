import type {
  CoursesAndEnrollmentsResult,
  IdpHubResult,
  IdpTrainingRepository,
} from "./interface";
import {
  approveIdpGoalForUser,
  assignMentorForGoal,
  createCourseForUser,
  createManualIdpGoalForUser,
  ensureOnboardingChecklistForEmployee,
  generateGapBasedIdpsForCycle,
  getTrainingEvidenceForEmployee,
  listCoursesAndEnrollmentsForUser,
  listIdpHubForUser,
  listOnboardingChecklistsForUser,
  recordCourseEnrollmentForUser,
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
  TrainingEvidenceItem,
  TrainingMilestoneCode,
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
