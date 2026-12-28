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
import {
  courseEnrollmentToRow,
  idpGoalToRow,
  idpPlanToRow,
  idpProgressLogToRow,
  onboardingItemToRow,
  trainingCourseToRow,
  trainingSessionReportToRow,
  trainingSessionToRow,
} from "./supabase-mappers";
import { runWithDbSnapshot } from "@/lib/data/repository";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import {
  auditLogToRow,
  employeeHistoryEventToRow,
} from "@/lib/data/supabase-mappers";
import type { SupabaseClientFactory } from "@/lib/data/supabase-repository";
import {
  insertRows,
  loadSnapshotFromSupabase,
  updateRowById,
  upsertRows,
} from "@/lib/data/supabase-snapshot";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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

export class SupabaseIdpRepository implements IdpTrainingRepository {
  readonly mode: "postgres" | "supabase";

  constructor(
    private readonly customClientFactory?: SupabaseClientFactory,
    mode: "postgres" | "supabase" = "supabase"
  ) {
    this.mode = mode;
  }

  private async getClient(): Promise<SupabaseLikeClient> {
    const client = this.customClientFactory
      ? await this.customClientFactory()
      : ((await createSupabaseServerClient()) as unknown as SupabaseLikeClient | null);
    if (!client) {
      throw new Error(
        "Chưa xác thực phiên Supabase hoặc thiếu cấu hình kết nối."
      );
    }
    return client;
  }

  private async runMutation<T>(
    scope: { assessments?: boolean },
    fn: (snapshot: SandboxDatabase) => T
  ): Promise<T> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      idp: true,
      assessments: Boolean(scope.assessments),
    });

    const prevPlanById = new Map(
      snapshot.idpPlans.map((p) => [p.id, JSON.stringify(p)])
    );
    const prevGoalById = new Map(
      snapshot.idpGoals.map((g) => [g.id, JSON.stringify(g)])
    );
    const prevLogIds = new Set(snapshot.idpProgressLogs.map((l) => l.id));
    const prevCourseIds = new Set(snapshot.trainingCourses.map((c) => c.id));
    const prevEnrById = new Map(
      snapshot.courseEnrollments.map((e) => [e.id, JSON.stringify(e)])
    );
    const prevSessionById = new Map(
      snapshot.trainingSessions.map((s) => [s.id, JSON.stringify(s)])
    );
    const prevReportById = new Map(
      snapshot.trainingSessionReports.map((r) => [r.id, JSON.stringify(r)])
    );
    const prevObById = new Map(
      snapshot.onboardingChecklists.map((o) => [o.id, JSON.stringify(o)])
    );
    const prevAsgById = new Map(
      snapshot.assessmentAssignments.map((a) => [a.id, JSON.stringify(a)])
    );
    const prevHistIds = new Set(snapshot.history.map((h) => h.id));
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () => fn(snapshot));

    const newPlans = snapshot.idpPlans.filter((p) => !prevPlanById.has(p.id));
    await insertRows(client, "idp_plans", newPlans.map(idpPlanToRow));
    for (const plan of snapshot.idpPlans) {
      const prev = prevPlanById.get(plan.id);
      if (prev && prev !== JSON.stringify(plan)) {
        await updateRowById(client, "idp_plans", plan.id, idpPlanToRow(plan));
      }
    }

    const newGoals = snapshot.idpGoals.filter((g) => !prevGoalById.has(g.id));
    await insertRows(client, "idp_goals", newGoals.map(idpGoalToRow));
    for (const goal of snapshot.idpGoals) {
      const prev = prevGoalById.get(goal.id);
      if (prev && prev !== JSON.stringify(goal)) {
        await updateRowById(client, "idp_goals", goal.id, idpGoalToRow(goal));
      }
    }

    const newLogs = snapshot.idpProgressLogs.filter(
      (l) => !prevLogIds.has(l.id)
    );
    await insertRows(
      client,
      "idp_progress_logs",
      newLogs.map(idpProgressLogToRow)
    );

    const newCourses = snapshot.trainingCourses.filter(
      (c) => !prevCourseIds.has(c.id)
    );
    await insertRows(
      client,
      "training_courses",
      newCourses.map(trainingCourseToRow)
    );

    const changedEnrs = snapshot.courseEnrollments.filter(
      (e) =>
        !prevEnrById.has(e.id) || prevEnrById.get(e.id) !== JSON.stringify(e)
    );
    await upsertRows(
      client,
      "course_enrollments",
      changedEnrs.map(courseEnrollmentToRow),
      "course_id,employee_id"
    );

    const newSessions = snapshot.trainingSessions.filter(
      (s) => !prevSessionById.has(s.id)
    );
    await insertRows(
      client,
      "training_sessions",
      newSessions.map(trainingSessionToRow)
    );
    for (const sess of snapshot.trainingSessions) {
      const prev = prevSessionById.get(sess.id);
      if (prev && prev !== JSON.stringify(sess)) {
        await updateRowById(
          client,
          "training_sessions",
          sess.id,
          trainingSessionToRow(sess)
        );
      }
    }

    const newReports = snapshot.trainingSessionReports.filter(
      (r) => !prevReportById.has(r.id)
    );
    await insertRows(
      client,
      "training_session_reports",
      newReports.map(trainingSessionReportToRow)
    );
    for (const rep of snapshot.trainingSessionReports) {
      const prev = prevReportById.get(rep.id);
      if (prev && prev !== JSON.stringify(rep)) {
        await updateRowById(
          client,
          "training_session_reports",
          rep.id,
          trainingSessionReportToRow(rep)
        );
      }
    }

    const newObs = snapshot.onboardingChecklists.filter(
      (o) => !prevObById.has(o.id)
    );
    await insertRows(
      client,
      "onboarding_checklists",
      newObs.map(onboardingItemToRow)
    );
    for (const ob of snapshot.onboardingChecklists) {
      const prev = prevObById.get(ob.id);
      if (prev && prev !== JSON.stringify(ob)) {
        await updateRowById(
          client,
          "onboarding_checklists",
          ob.id,
          onboardingItemToRow(ob)
        );
      }
    }

    for (const asg of snapshot.assessmentAssignments) {
      const prev = prevAsgById.get(asg.id);
      if (prev && prev !== JSON.stringify(asg)) {
        await updateRowById(client, "assessment_assignments", asg.id, {
          unlocked_milestones: asg.unlockedMilestones,
          milestone_history_json: asg.milestoneHistory,
          group_scores_json: asg.groupScoresJson,
          updated_at: asg.updatedAt,
        });
      }
    }

    const newHist = snapshot.history.filter((h) => !prevHistIds.has(h.id));
    await insertRows(
      client,
      "employee_history",
      newHist.map(employeeHistoryEventToRow)
    );

    const newAudits = snapshot.auditLogs.filter((a) => !prevAuditIds.has(a.id));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return result;
  }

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
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      idp: true,
    });
    return runWithDbSnapshot(snapshot, () => listIdpHubForUser(actor, filters));
  }

  async generateGapBasedIdpsForCycle(
    actor: SessionUser,
    cycleId: string,
    options?: { gapThreshold?: number }
  ): Promise<{ plansCreated: number; goalsCreated: number }> {
    return this.runMutation({ assessments: true }, () =>
      generateGapBasedIdpsForCycle(actor, cycleId, options)
    );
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
    return this.runMutation({ assessments: true }, () =>
      createManualIdpGoalForUser(actor, input)
    );
  }

  async approveIdpGoalForUser(
    actor: SessionUser,
    goalId: string,
    note?: string
  ): Promise<IdpGoalView> {
    return this.runMutation({}, () => approveIdpGoalForUser(actor, goalId, note));
  }

  async assignMentorForGoal(
    actor: SessionUser,
    goalId: string,
    mentorEmployeeId: string | null,
    note?: string
  ): Promise<IdpGoalView> {
    return this.runMutation({}, () =>
      assignMentorForGoal(actor, goalId, mentorEmployeeId, note)
    );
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
    return this.runMutation({}, () =>
      updateIdpGoalProgressForUser(actor, goalId, input)
    );
  }

  async listCoursesAndEnrollmentsForUser(
    actor: SessionUser,
    filters?: { groupCode?: string; employeeId?: string }
  ): Promise<CoursesAndEnrollmentsResult> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      idp: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      listCoursesAndEnrollmentsForUser(actor, filters)
    );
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
    return this.runMutation({}, () => createCourseForUser(actor, input));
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
    return this.runMutation({ assessments: true }, () =>
      recordCourseEnrollmentForUser(actor, input)
    );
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
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      idp: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      listTrainingSessionsForUser(actor, filters)
    );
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
    return this.runMutation({}, () => createTrainingSessionForUser(actor, input));
  }

  async addParticipantsToSessionForUser(
    actor: SessionUser,
    sessionId: string,
    employeeIds: string[]
  ): Promise<TrainingSessionView> {
    return this.runMutation({}, () =>
      addParticipantsToSessionForUser(actor, sessionId, employeeIds)
    );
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
    return this.runMutation({ assessments: true }, () =>
      submitTrainingSessionReportForUser(actor, reportId, input)
    );
  }

  async listOnboardingChecklistsForUser(
    actor: SessionUser,
    filters?: { teamId?: string; employeeId?: string }
  ): Promise<OnboardingEmployeeSummary[]> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      idp: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      listOnboardingChecklistsForUser(actor, filters)
    );
  }

  async ensureOnboardingChecklistForEmployee(
    actor: SessionUser,
    employeeId: string
  ): Promise<OnboardingEmployeeSummary> {
    return this.runMutation({}, () =>
      ensureOnboardingChecklistForEmployee(actor, employeeId)
    );
  }

  async updateOnboardingItemStatusForUser(
    actor: SessionUser,
    itemId: string,
    status: OnboardingItemStatus,
    note?: string
  ): Promise<OnboardingEmployeeSummary> {
    return this.runMutation({}, () =>
      updateOnboardingItemStatusForUser(actor, itemId, status, note)
    );
  }

  async getTrainingEvidenceForEmployee(
    employeeId: string
  ): Promise<TrainingEvidenceItem[]> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      employees: true,
      idp: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      getTrainingEvidenceForEmployee(employeeId)
    );
  }
}
