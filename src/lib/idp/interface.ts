import type {
  CourseEnrollmentStatus,
  CourseEnrollmentView,
  IdpGoalStatus,
  IdpGoalView,
  IdpPlan,
  OnboardingEmployeeSummary,
  OnboardingItemStatus,
  SessionUser,
  TrainingCourse,
  TrainingCourseContentItem,
  TrainingCourseDeliveryMethod,
  TrainingEvidenceItem,
  TrainingMilestoneCode,
} from "@/types/domain";

export interface IdpMentorOption {
  id: string;
  cdCode: string | null;
  fullName: string;
  roleLabel: string;
  teamId: string | null;
  teamCode: string | null;
}

export interface IdpHubResult {
  goals: IdpGoalView[];
  plans: IdpPlan[];
  mentors: IdpMentorOption[];
  summary: {
    totalGoals: number;
    draftCount: number;
    inProgressCount: number;
    completedCount: number;
    overdueCount: number;
  };
}

export interface CoursesAndEnrollmentsResult {
  courses: TrainingCourse[];
  enrollments: CourseEnrollmentView[];
}

export interface IdpTrainingRepository {
  readonly mode: "sandbox" | "supabase";

  listIdpHubForUser(
    actor: SessionUser,
    filters?: {
      teamId?: string;
      status?: string;
      onlyOverdue?: boolean;
      employeeId?: string;
      search?: string;
    }
  ): Promise<IdpHubResult>;

  generateGapBasedIdpsForCycle(
    actor: SessionUser,
    cycleId: string,
    options?: { gapThreshold?: number }
  ): Promise<{ plansCreated: number; goalsCreated: number }>;

  createManualIdpGoalForUser(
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
  ): Promise<IdpGoalView>;

  approveIdpGoalForUser(
    actor: SessionUser,
    goalId: string,
    note?: string
  ): Promise<IdpGoalView>;

  assignMentorForGoal(
    actor: SessionUser,
    goalId: string,
    mentorEmployeeId: string | null,
    note?: string
  ): Promise<IdpGoalView>;

  updateIdpGoalProgressForUser(
    actor: SessionUser,
    goalId: string,
    input: {
      status?: IdpGoalStatus;
      progressPercent?: number;
      actionType?: "status_change" | "mentor_checkin";
      note?: string;
    }
  ): Promise<IdpGoalView>;

  listCoursesAndEnrollmentsForUser(
    actor: SessionUser,
    filters?: { groupCode?: string; employeeId?: string }
  ): Promise<CoursesAndEnrollmentsResult>;

  createCourseForUser(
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
  ): Promise<TrainingCourse>;

  recordCourseEnrollmentForUser(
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
  }>;

  listOnboardingChecklistsForUser(
    actor: SessionUser,
    filters?: { teamId?: string; employeeId?: string }
  ): Promise<OnboardingEmployeeSummary[]>;

  ensureOnboardingChecklistForEmployee(
    actor: SessionUser,
    employeeId: string
  ): Promise<OnboardingEmployeeSummary>;

  updateOnboardingItemStatusForUser(
    actor: SessionUser,
    itemId: string,
    status: OnboardingItemStatus,
    note?: string
  ): Promise<OnboardingEmployeeSummary>;

  getTrainingEvidenceForEmployee(
    employeeId: string
  ): Promise<TrainingEvidenceItem[]>;
}
