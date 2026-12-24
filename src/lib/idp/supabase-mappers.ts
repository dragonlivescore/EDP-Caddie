import type { SqlRow } from "@/lib/data/supabase-mappers";
import type {
  CourseEnrollment,
  CourseEnrollmentStatus,
  IdpGoal,
  IdpGoalStatus,
  IdpLogActionType,
  IdpPlan,
  IdpPlanStatus,
  IdpProgressLog,
  OnboardingCategory,
  OnboardingChecklistItem,
  OnboardingItemStatus,
  RoleCode,
  TrainingCourse,
  TrainingCourseContentItem,
  TrainingCourseDeliveryMethod,
  TrainingCriterionScoreItem,
  TrainingFollowUpStatus,
  TrainingMilestoneCode,
  TrainingReportStatus,
  TrainingSession,
  TrainingSessionReport,
  TrainingSessionStatus,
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

export function rowToIdpPlan(row: SqlRow): IdpPlan {
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    sourceCycleId: nullStr(row.source_cycle_id),
    title: str(row.title),
    status: str(row.status, "draft") as IdpPlanStatus,
    thresholdScore: num(row.threshold_score, 2.5),
    createdBy: nullStr(row.created_by),
    approvedBy: nullStr(row.approved_by),
    approvedAt: nullStr(row.approved_at),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function idpPlanToRow(plan: IdpPlan): SqlRow {
  return {
    id: plan.id,
    employee_id: plan.employeeId,
    source_cycle_id: plan.sourceCycleId,
    title: plan.title,
    status: plan.status,
    threshold_score: plan.thresholdScore,
    created_by: plan.createdBy,
    approved_by: plan.approvedBy,
    approved_at: plan.approvedAt,
    created_at: plan.createdAt,
    updated_at: plan.updatedAt,
  };
}

export function rowToIdpGoal(row: SqlRow): IdpGoal {
  return {
    id: str(row.id),
    planId: str(row.plan_id),
    employeeId: str(row.employee_id),
    criteriaId: nullStr(row.criteria_id),
    criteriaCode: nullStr(row.criteria_code),
    criteriaName: nullStr(row.criteria_name),
    groupCode: nullStr(row.group_code),
    currentScore: nullNum(row.current_score),
    targetScore: num(row.target_score, 3.5),
    title: str(row.title),
    actionPlan: str(row.action_plan),
    mentorEmployeeId: nullStr(row.mentor_employee_id),
    dueDate: str(row.due_date),
    status: str(row.status, "draft") as IdpGoalStatus,
    progressPercent: num(row.progress_percent, 0),
    completedAt: nullStr(row.completed_at),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function idpGoalToRow(goal: IdpGoal): SqlRow {
  return {
    id: goal.id,
    plan_id: goal.planId,
    employee_id: goal.employeeId,
    criteria_id: goal.criteriaId,
    criteria_code: goal.criteriaCode,
    criteria_name: goal.criteriaName,
    group_code: goal.groupCode,
    current_score: goal.currentScore,
    target_score: goal.targetScore,
    title: goal.title,
    action_plan: goal.actionPlan,
    mentor_employee_id: goal.mentorEmployeeId,
    due_date: goal.dueDate,
    status: goal.status,
    progress_percent: goal.progressPercent,
    completed_at: goal.completedAt,
    created_at: goal.createdAt,
    updated_at: goal.updatedAt,
  };
}

export function rowToIdpProgressLog(row: SqlRow): IdpProgressLog {
  return {
    id: str(row.id),
    goalId: str(row.goal_id),
    actorUserId: nullStr(row.actor_user_id),
    actorName: str(row.actor_name, "Hệ thống"),
    actorRole: str(row.actor_role, "system") as RoleCode | "system",
    actionType: str(row.action_type, "status_change") as IdpLogActionType,
    previousStatus: nullStr(row.previous_status) as IdpGoalStatus | null,
    newStatus: str(row.new_status, "in_progress") as IdpGoalStatus,
    progressPercent: num(row.progress_percent, 0),
    note: nullStr(row.note),
    createdAt: str(row.created_at),
  };
}

export function idpProgressLogToRow(log: IdpProgressLog): SqlRow {
  return {
    id: log.id,
    goal_id: log.goalId,
    actor_user_id: log.actorUserId,
    actor_name: log.actorName,
    actor_role: log.actorRole,
    action_type: log.actionType,
    previous_status: log.previousStatus,
    new_status: log.newStatus,
    progress_percent: log.progressPercent,
    note: log.note,
    created_at: log.createdAt,
  };
}

export function rowToTrainingCourse(row: SqlRow): TrainingCourse {
  const rawItems = Array.isArray(row.training_content_items)
    ? row.training_content_items
    : [];
  const trainingContentItems: TrainingCourseContentItem[] = rawItems
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object"
    )
    .map((item) => ({
      code: str(item.code),
      groupCode: str(item.groupCode ?? item.group_code, "A"),
      label: str(item.label),
    }))
    .filter((item) => item.code.length > 0 && item.label.length > 0);

  const rawAudiences = Array.isArray(row.target_audiences)
    ? row.target_audiences
    : [];
  const targetAudiences = rawAudiences
    .map((a) => str(a).trim())
    .filter(Boolean);

  const rawDelivery = str(row.delivery_method, "blended");
  const deliveryMethod: TrainingCourseDeliveryMethod =
    rawDelivery === "classroom" ||
    rawDelivery === "on_field" ||
    rawDelivery === "blended"
      ? rawDelivery
      : "blended";

  return {
    id: str(row.id),
    code: str(row.code),
    title: str(row.title),
    description: str(row.description),
    competencyGroupCode: str(row.competency_group_code, "A"),
    linkedMilestone: nullStr(row.linked_milestone) as TrainingMilestoneCode | null,
    trainingContentItems,
    targetAudiences,
    deliveryMethod,
    durationHours: num(row.duration_hours, 2),
    passScore: num(row.pass_score, 75),
    isMandatoryOnboarding: bool(row.is_mandatory_onboarding, false),
    isActive: bool(row.is_active, true),
    createdBy: nullStr(row.created_by),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function trainingCourseToRow(course: TrainingCourse): SqlRow {
  return {
    id: course.id,
    code: course.code,
    title: course.title,
    description: course.description,
    competency_group_code: course.competencyGroupCode,
    linked_milestone: course.linkedMilestone,
    training_content_items: course.trainingContentItems ?? [],
    target_audiences: course.targetAudiences ?? [],
    delivery_method: course.deliveryMethod ?? "blended",
    duration_hours: course.durationHours,
    pass_score: course.passScore,
    is_mandatory_onboarding: course.isMandatoryOnboarding,
    is_active: course.isActive,
    created_by: course.createdBy,
    created_at: course.createdAt,
    updated_at: course.updatedAt,
  };
}

export function rowToCourseEnrollment(row: SqlRow): CourseEnrollment {
  return {
    id: str(row.id),
    courseId: str(row.course_id),
    employeeId: str(row.employee_id),
    status: str(row.status, "enrolled") as CourseEnrollmentStatus,
    preTestScore: nullNum(row.pre_test_score),
    postTestScore: nullNum(row.post_test_score),
    completedAt: nullStr(row.completed_at),
    instructorUserId: nullStr(row.instructor_user_id),
    instructorName: nullStr(row.instructor_name),
    notes: nullStr(row.notes),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function courseEnrollmentToRow(enr: CourseEnrollment): SqlRow {
  return {
    id: enr.id,
    course_id: enr.courseId,
    employee_id: enr.employeeId,
    status: enr.status,
    pre_test_score: enr.preTestScore,
    post_test_score: enr.postTestScore,
    completed_at: enr.completedAt,
    instructor_user_id: enr.instructorUserId,
    instructor_name: enr.instructorName,
    notes: enr.notes,
    created_at: enr.createdAt,
    updated_at: enr.updatedAt,
  };
}

export function rowToOnboardingItem(row: SqlRow): OnboardingChecklistItem {
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    itemKey: str(row.item_key),
    title: str(row.title),
    category: str(row.category, "course") as OnboardingCategory,
    linkedCourseId: nullStr(row.linked_course_id),
    linkedMilestone: nullStr(row.linked_milestone) as TrainingMilestoneCode | null,
    dueDate: str(row.due_date),
    status: str(row.status, "pending") as OnboardingItemStatus,
    completedBy: nullStr(row.completed_by),
    completedByName: nullStr(row.completed_by_name),
    completedAt: nullStr(row.completed_at),
    note: nullStr(row.note),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function onboardingItemToRow(item: OnboardingChecklistItem): SqlRow {
  return {
    id: item.id,
    employee_id: item.employeeId,
    item_key: item.itemKey,
    title: item.title,
    category: item.category,
    linked_course_id: item.linkedCourseId,
    linked_milestone: item.linkedMilestone,
    due_date: item.dueDate,
    status: item.status,
    completed_by: item.completedBy,
    completed_by_name: item.completedByName,
    completed_at: item.completedAt,
    note: item.note,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

export function rowToTrainingSession(row: SqlRow): TrainingSession {
  const rawItems = Array.isArray(row.content_items) ? row.content_items : [];
  const contentItems: TrainingCourseContentItem[] = rawItems
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object"
    )
    .map((item) => ({
      code: str(item.code),
      groupCode: str(item.groupCode ?? item.group_code, "A"),
      label: str(item.label),
    }))
    .filter((item) => item.code.length > 0 && item.label.length > 0);

  const rawDelivery = str(row.delivery_method, "on_field");
  const deliveryMethod: TrainingCourseDeliveryMethod =
    rawDelivery === "classroom" ||
    rawDelivery === "on_field" ||
    rawDelivery === "blended"
      ? rawDelivery
      : "on_field";

  const rawStatus = str(row.status, "in_progress");
  const status: TrainingSessionStatus =
    rawStatus === "in_progress" ||
    rawStatus === "completed" ||
    rawStatus === "cancelled"
      ? rawStatus
      : "in_progress";

  return {
    id: str(row.id),
    courseId: nullStr(row.course_id),
    title: str(row.title),
    sessionDate: str(row.session_date),
    endDate: nullStr(row.end_date),
    deliveryMethod,
    competencyGroupCode: str(row.competency_group_code, "A"),
    linkedMilestone: nullStr(row.linked_milestone) as TrainingMilestoneCode | null,
    contentItems,
    trainerUserId: nullStr(row.trainer_user_id),
    trainerName: str(row.trainer_name, "Trainer"),
    status,
    summaryNote: nullStr(row.summary_note),
    createdBy: nullStr(row.created_by),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function trainingSessionToRow(session: TrainingSession): SqlRow {
  return {
    id: session.id,
    course_id: session.courseId,
    title: session.title,
    session_date: session.sessionDate,
    end_date: session.endDate,
    delivery_method: session.deliveryMethod,
    competency_group_code: session.competencyGroupCode,
    linked_milestone: session.linkedMilestone,
    content_items: session.contentItems ?? [],
    trainer_user_id: session.trainerUserId,
    trainer_name: session.trainerName,
    status: session.status,
    summary_note: session.summaryNote,
    created_by: session.createdBy,
    created_at: session.createdAt,
    updated_at: session.updatedAt,
  };
}

export function rowToTrainingSessionReport(row: SqlRow): TrainingSessionReport {
  const rawScores = Array.isArray(row.criterion_scores)
    ? row.criterion_scores
    : [];
  const criterionScores: TrainingCriterionScoreItem[] = rawScores
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object"
    )
    .map((item) => {
      const parsedScore = nullNum(item.score);
      const validScore =
        parsedScore !== null &&
        Number.isInteger(parsedScore) &&
        parsedScore >= 1 &&
        parsedScore <= 5
          ? (parsedScore as 1 | 2 | 3 | 4 | 5)
          : null;
      return {
        code: str(item.code),
        groupCode: str(item.groupCode ?? item.group_code, "A"),
        label: str(item.label),
        score: validScore,
      };
    })
    .filter((item) => item.code.length > 0 && item.label.length > 0);

  const rawReportStatus = str(row.report_status, "pending");
  const reportStatus: TrainingReportStatus =
    rawReportStatus === "submitted" ? "submitted" : "pending";

  const rawFollowUp = str(row.follow_up_status, "needs_follow_up");
  const followUpStatus: TrainingFollowUpStatus =
    rawFollowUp === "passed" ||
    rawFollowUp === "needs_follow_up" ||
    rawFollowUp === "failed"
      ? rawFollowUp
      : "needs_follow_up";

  return {
    id: str(row.id),
    sessionId: str(row.session_id),
    employeeId: str(row.employee_id),
    reportStatus,
    criterionScores,
    overallScore: nullNum(row.overall_score),
    followUpStatus,
    achievedNotes: str(row.achieved_notes),
    improvementNotes: str(row.improvement_notes),
    preTestScore: nullNum(row.pre_test_score),
    postTestScore: nullNum(row.post_test_score),
    trainerUserId: nullStr(row.trainer_user_id),
    trainerName: str(row.trainer_name, "Trainer"),
    submittedAt: nullStr(row.submitted_at),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function trainingSessionReportToRow(
  report: TrainingSessionReport
): SqlRow {
  return {
    id: report.id,
    session_id: report.sessionId,
    employee_id: report.employeeId,
    report_status: report.reportStatus,
    criterion_scores: report.criterionScores ?? [],
    overall_score: report.overallScore,
    follow_up_status: report.followUpStatus,
    achieved_notes: report.achievedNotes ?? "",
    improvement_notes: report.improvementNotes ?? "",
    pre_test_score: report.preTestScore,
    post_test_score: report.postTestScore,
    trainer_user_id: report.trainerUserId,
    trainer_name: report.trainerName,
    submitted_at: report.submittedAt,
    created_at: report.createdAt,
    updated_at: report.updatedAt,
  };
}
