import { parseMonthlyAssessmentExcel } from "@/lib/excel/monthly-assessment-excel";
import type {
  AssessmentRepository,
  AssessmentsHubInitialData,
  MonthlyBatchEvaluationItem,
  MonthlyCarryForwardResult,
} from "./interface";
import { getCurrentMonthlyPeriodKey } from "./monthly-period";
import {
  acknowledgeOrAppealAssignmentForUser,
  batchSaveMonthlyEvaluationsForUser,
  bulkAssignEmployeesToCycleForUser,
  calibrateAssignmentForUser,
  carryForwardMonthlyScoresForUser,
  cloneFrameworkVersionForUser,
  createCycleForUser,
  deleteCycleForUser,
  ensureMonthlyCycleForUser,
  findNextEditableMonthlyAssignmentForUser,
  getActiveCycleDashboardSnippet,
  getAssignmentDetailForUser,
  getCalibrationOverviewForUser,
  listAssignmentsForCycle,
  listCyclesForUser,
  listFrameworksForUser,
  listMyAssessmentsForUser,
  requestAssignmentRevisionForUser,
  resolveAppealForUser,
  saveAssignmentEvaluationForUser,
  unlockCycleForUser,
  updateAssignmentMilestonesForUser,
  updateCycleDetailsForUser,
  updateCycleStatusForUser,
  updateFrameworkForUser,
} from "./repository";
import type { ResponseInputItem } from "./scoring";
import {
  createEmptySandboxDatabase,
  runWithDbSnapshot,
} from "@/lib/data/repository";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAppealToRow,
  assessmentApprovalToRow,
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  assessmentEvidenceToRow,
  assessmentResponseToRow,
  auditLogToRow,
  calibrationRecordToRow,
  cycleUnlockLogToRow,
  employeeHistoryEventToRow,
  employeeToRow,
  rowToAssessmentAppeal,
  rowToAssessmentAssignment,
  rowToAssessmentCycle,
  rowToAssessmentEvidence,
  rowToAssessmentResponse,
  rowToCalibrationRecord,
  rowToEmployee,
  rowsToCompetencyFrameworks,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import {
  formatSupabaseError,
  insertRows,
  loadSnapshotFromSupabase,
  selectAllRows,
  updateRowById,
  upsertRows,
} from "@/lib/data/supabase-snapshot";
import {
  idpGoalToRow,
  idpPlanToRow,
  rowToCourseEnrollment,
  rowToIdpGoal,
  rowToIdpProgressLog,
  rowToOnboardingItem,
  rowToTrainingCourse,
  rowToTrainingSession,
  rowToTrainingSessionReport,
} from "@/lib/idp/supabase-mappers";
import type { SupabaseClientFactory } from "@/lib/data/supabase-repository";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import { compareIsoDesc } from "@/lib/utils";
import type {
  AssessmentAssignmentDetail,
  AssessmentAssignmentListItem,
  AssessmentCycle,
  AssessmentCycleStatus,
  AssessmentCycleType,
  AssessmentCycleView,
  AssessmentEvidenceType,
  AssessmentPeriodType,
  AssessmentResponderType,
  CalibrationOverview,
  CompetencyFramework,
  SessionUser,
  TrainingMilestoneCode,
} from "@/types/domain";

export class SupabaseAssessmentRepository implements AssessmentRepository {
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

  private async loadSnapshot(
    client: SupabaseLikeClient,
    options?: { includeHistory?: boolean; includeIdp?: boolean }
  ): Promise<SandboxDatabase> {
    return loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      reportingLines: true,
      ops: true,
      assessments: true,
      idp: Boolean(options?.includeIdp),
      history: Boolean(options?.includeHistory),
    });
  }

  private async loadAssignmentScopedSnapshot(
    client: SupabaseLikeClient,
    assignmentId: string,
    options?: { includeMonthlyCyclesForLatestCheck?: boolean }
  ): Promise<SandboxDatabase> {
    const { data: asgRow, error: asgErr } = await client
      .from("assessment_assignments")
      .select("*")
      .eq("id", assignmentId)
      .maybeSingle();
    if (asgErr) {
      throw formatSupabaseError("Lỗi đọc phiếu đánh giá", asgErr);
    }
    if (!asgRow) {
      throw new Error("NOT_FOUND");
    }

    const assignment = rowToAssessmentAssignment(asgRow as SqlRow);
    const { data: cycleRow, error: cycleErr } = await client
      .from("assessment_cycles")
      .select("*")
      .eq("id", assignment.cycleId)
      .maybeSingle();
    if (cycleErr) {
      throw formatSupabaseError("Lỗi đọc kỳ đánh giá", cycleErr);
    }
    if (!cycleRow) {
      throw new Error("NOT_FOUND");
    }
    const cycle = rowToAssessmentCycle(cycleRow as SqlRow);
    const isMonthlyCycle = cycle.cycleType === "monthly";

    const [
      snapshot,
      fwRows,
      grpRows,
      respRows,
      evRows,
      calRows,
      appealRows,
      userRows,
      monthlyCycleRows,
      courseRows,
      enrollmentRows,
      onboardingRows,
      trainingReportRows,
      idpGoalRows,
    ] = await Promise.all([
      loadSnapshotFromSupabase(client, {
        org: true,
        skipDepartments: true,
        employees: true,
        ops: true,
        opsFilter: {
          startDate: cycle.startDate,
          endDate: cycle.endDate,
          employeeId: assignment.employeeId,
        },
      }),
      selectAllRows(client, "competency_frameworks", {
        filters: [{ op: "eq", column: "id", value: cycle.frameworkId }],
      }),
      selectAllRows(client, "competency_groups", {
        filters: [{ op: "eq", column: "framework_id", value: cycle.frameworkId }],
        orderBy: { column: "display_order", ascending: true },
      }),
      selectAllRows(client, "assessment_responses", {
        filters: [{ op: "eq", column: "assignment_id", value: assignment.id }],
        orderBy: { column: "id", ascending: true },
      }),
      selectAllRows(client, "assessment_evidence", {
        filters: [{ op: "eq", column: "assignment_id", value: assignment.id }],
        orderBy: { column: "created_at", ascending: false },
        secondaryOrderBy: { column: "id", ascending: true },
      }),
      selectAllRows(client, "calibration_records", {
        filters: [{ op: "eq", column: "assignment_id", value: assignment.id }],
        orderBy: { column: "created_at", ascending: false },
      }),
      selectAllRows(client, "assessment_appeals", {
        filters: [{ op: "eq", column: "assignment_id", value: assignment.id }],
        orderBy: { column: "created_at", ascending: false },
      }),
      selectAllRows(client, "users", {
        select: "id, full_name",
      }),
      options?.includeMonthlyCyclesForLatestCheck && isMonthlyCycle
        ? selectAllRows(client, "assessment_cycles", {
            filters: [{ op: "eq", column: "cycle_type", value: "monthly" }],
          })
        : Promise.resolve([]),
      isMonthlyCycle
        ? Promise.resolve([])
        : selectAllRows(client, "training_courses", {
            orderBy: { column: "code", ascending: true },
          }),
      isMonthlyCycle
        ? Promise.resolve([])
        : selectAllRows(client, "course_enrollments", {
            filters: [{ op: "eq", column: "employee_id", value: assignment.employeeId }],
          }),
      isMonthlyCycle
        ? Promise.resolve([])
        : selectAllRows(client, "onboarding_checklists", {
            filters: [{ op: "eq", column: "employee_id", value: assignment.employeeId }],
          }),
      isMonthlyCycle
        ? Promise.resolve([])
        : selectAllRows(client, "training_session_reports", {
            filters: [{ op: "eq", column: "employee_id", value: assignment.employeeId }],
            orderBy: { column: "updated_at", ascending: false },
            secondaryOrderBy: { column: "id", ascending: true },
          }),
      isMonthlyCycle
        ? Promise.resolve([])
        : selectAllRows(client, "idp_goals", {
            filters: [{ op: "eq", column: "employee_id", value: assignment.employeeId }],
            orderBy: { column: "due_date", ascending: true },
          }),
    ]);

    const groupIds = grpRows
      .map((g) => (typeof g.id === "string" ? g.id : ""))
      .filter(Boolean);
    const sessionIds = Array.from(
      new Set(
        trainingReportRows
          .map((r) => (typeof r.session_id === "string" ? r.session_id : ""))
          .filter(Boolean)
      )
    );
    const goalIds = Array.from(
      new Set(
        idpGoalRows
          .map((g) => (typeof g.id === "string" ? g.id : ""))
          .filter(Boolean)
      )
    );

    const [critRows, trainingSessionRows, idpLogRows] = await Promise.all([
      groupIds.length > 0
        ? selectAllRows(client, "competency_criteria", {
            filters: [{ op: "in", column: "group_id", value: groupIds }],
            orderBy: { column: "display_order", ascending: true },
          })
        : Promise.resolve([]),
      sessionIds.length > 0
        ? selectAllRows(client, "training_sessions", {
            filters: [{ op: "in", column: "id", value: sessionIds }],
          })
        : Promise.resolve([]),
      goalIds.length > 0
        ? selectAllRows(client, "idp_progress_logs", {
            filters: [{ op: "in", column: "goal_id", value: goalIds }],
            orderBy: { column: "created_at", ascending: false },
          })
        : Promise.resolve([]),
    ]);

    const criteriaIds = critRows
      .map((c) => (typeof c.id === "string" ? c.id : ""))
      .filter(Boolean);
    const indRows =
      criteriaIds.length > 0
        ? await selectAllRows(client, "behavior_indicators", {
            filters: [{ op: "in", column: "criteria_id", value: criteriaIds }],
            orderBy: { column: "level", ascending: true },
          })
        : [];

    const userNamesById = new Map<string, string>();
    for (const u of userRows) {
      if (typeof u.id === "string" && typeof u.full_name === "string") {
        userNamesById.set(u.id, u.full_name);
      }
    }

    const cycleById = new Map<string, AssessmentCycle>();
    for (const row of monthlyCycleRows) {
      const mapped = rowToAssessmentCycle(row);
      cycleById.set(mapped.id, mapped);
    }
    cycleById.set(cycle.id, cycle);

    snapshot.competencyFrameworks = rowsToCompetencyFrameworks({
      frameworks: fwRows,
      groups: grpRows,
      criteria: critRows,
      indicators: indRows,
    });
    snapshot.assessmentCycles = Array.from(cycleById.values());
    snapshot.assessmentAssignments = [assignment];
    snapshot.assessmentResponses = respRows.map(rowToAssessmentResponse);
    snapshot.assessmentEvidence = evRows.map((r) =>
      rowToAssessmentEvidence(r, userNamesById)
    );
    snapshot.calibrationRecords = calRows.map(rowToCalibrationRecord);
    snapshot.assessmentAppeals = appealRows.map(rowToAssessmentAppeal);
    snapshot.trainingCourses = courseRows.map(rowToTrainingCourse);
    snapshot.courseEnrollments = enrollmentRows.map(rowToCourseEnrollment);
    snapshot.onboardingChecklists = onboardingRows.map(rowToOnboardingItem);
    snapshot.trainingSessions = trainingSessionRows.map(rowToTrainingSession);
    snapshot.trainingSessionReports = trainingReportRows.map(
      rowToTrainingSessionReport
    );
    snapshot.idpGoals = idpGoalRows.map(rowToIdpGoal);
    snapshot.idpProgressLogs = idpLogRows.map(rowToIdpProgressLog);

    return snapshot;
  }

  private async loadCycleScopedSnapshot(
    client: SupabaseLikeClient,
    cycleId: string,
    opts?: { includeCarryForwardSource?: boolean }
  ): Promise<SandboxDatabase> {
    const { data: cycleRow, error: cycleErr } = await client
      .from("assessment_cycles")
      .select("*")
      .eq("id", cycleId)
      .maybeSingle();
    if (cycleErr) {
      throw formatSupabaseError("Lỗi đọc kỳ đánh giá", cycleErr);
    }
    if (!cycleRow) {
      throw new Error("NOT_FOUND");
    }

    const cycle = rowToAssessmentCycle(cycleRow as SqlRow);
    const loadedCycles: AssessmentCycle[] = [cycle];
    const targetCycleIds: string[] = [cycle.id];
    const frameworkIds = new Set<string>([cycle.frameworkId]);

    if (opts?.includeCarryForwardSource && cycle.cycleType === "monthly") {
      const monthlyCycleRows = await selectAllRows(client, "assessment_cycles", {
        filters: [{ op: "eq", column: "cycle_type", value: "monthly" }],
      });
      const prevCandidates = monthlyCycleRows
        .map(rowToAssessmentCycle)
        .filter(
          (c) =>
            c.id !== cycle.id &&
            (c.periodKey && cycle.periodKey
              ? c.periodKey < cycle.periodKey
              : c.endDate < cycle.endDate)
        )
        .sort((a, b) => {
          if (a.periodKey && b.periodKey && a.periodKey !== b.periodKey) {
            return compareIsoDesc(a.periodKey, b.periodKey);
          }
          return compareIsoDesc(a.endDate, b.endDate);
        });

      if (prevCandidates.length > 0) {
        const prevMetaRows = await selectAllRows(client, "assessment_assignments", {
          select: "id, cycle_id, manager_total_score",
          filters: [
            { op: "in", column: "cycle_id", value: prevCandidates.map((c) => c.id) },
          ],
          orderBy: { column: "id", ascending: true },
        });
        const scoredCycleIds = new Set<string>();
        for (const r of prevMetaRows) {
          if (
            typeof r.cycle_id === "string" &&
            r.manager_total_score !== null &&
            r.manager_total_score !== undefined
          ) {
            scoredCycleIds.add(r.cycle_id);
          }
        }
        const prevMonthlyCycle = prevCandidates.find((c) =>
          scoredCycleIds.has(c.id)
        );
        if (prevMonthlyCycle) {
          loadedCycles.push(prevMonthlyCycle);
          targetCycleIds.push(prevMonthlyCycle.id);
          frameworkIds.add(prevMonthlyCycle.frameworkId);
        }
      }
    }

    const fwIdList = Array.from(frameworkIds);
    const [snapshot, fwRows, grpRows, asgRows] = await Promise.all([
      loadSnapshotFromSupabase(client, {
        org: true,
        employees: true,
        reportingLines: true,
        ops: true,
        opsFilter: {
          startDate: cycle.startDate,
          endDate: cycle.endDate,
        },
      }),
      fwIdList.length > 0
        ? selectAllRows(client, "competency_frameworks", {
            filters: [{ op: "in", column: "id", value: fwIdList }],
          })
        : Promise.resolve([]),
      fwIdList.length > 0
        ? selectAllRows(client, "competency_groups", {
            filters: [{ op: "in", column: "framework_id", value: fwIdList }],
            orderBy: { column: "display_order", ascending: true },
          })
        : Promise.resolve([]),
      selectAllRows(client, "assessment_assignments", {
        filters: [{ op: "in", column: "cycle_id", value: targetCycleIds }],
        orderBy: { column: "id", ascending: true },
      }),
    ]);

    const groupIds = grpRows
      .map((g) => (typeof g.id === "string" ? g.id : ""))
      .filter(Boolean);
    const loadedAssignmentIds = asgRows
      .map((a) => (typeof a.id === "string" ? a.id : ""))
      .filter(Boolean);

    const [critRows, respRows, evRows, calRows, appealRows] = await Promise.all([
      groupIds.length > 0
        ? selectAllRows(client, "competency_criteria", {
            filters: [{ op: "in", column: "group_id", value: groupIds }],
            orderBy: { column: "display_order", ascending: true },
          })
        : Promise.resolve([]),
      loadedAssignmentIds.length > 0
        ? selectAllRows(client, "assessment_responses", {
            filters: [{ op: "in", column: "assignment_id", value: loadedAssignmentIds }],
            orderBy: { column: "id", ascending: true },
          })
        : Promise.resolve([]),
      loadedAssignmentIds.length > 0
        ? selectAllRows(client, "assessment_evidence", {
            filters: [{ op: "in", column: "assignment_id", value: loadedAssignmentIds }],
            orderBy: { column: "created_at", ascending: false },
            secondaryOrderBy: { column: "id", ascending: true },
          })
        : Promise.resolve([]),
      loadedAssignmentIds.length > 0
        ? selectAllRows(client, "calibration_records", {
            filters: [{ op: "in", column: "assignment_id", value: loadedAssignmentIds }],
            orderBy: { column: "created_at", ascending: false },
          })
        : Promise.resolve([]),
      loadedAssignmentIds.length > 0
        ? selectAllRows(client, "assessment_appeals", {
            filters: [{ op: "in", column: "assignment_id", value: loadedAssignmentIds }],
            orderBy: { column: "created_at", ascending: false },
          })
        : Promise.resolve([]),
    ]);

    const criteriaIds = critRows
      .map((c) => (typeof c.id === "string" ? c.id : ""))
      .filter(Boolean);
    const [indRows, userRows] = await Promise.all([
      criteriaIds.length > 0
        ? selectAllRows(client, "behavior_indicators", {
            filters: [{ op: "in", column: "criteria_id", value: criteriaIds }],
            orderBy: { column: "level", ascending: true },
          })
        : Promise.resolve([]),
      evRows.length > 0
        ? selectAllRows(client, "users", {
            select: "id, full_name",
          })
        : Promise.resolve([]),
    ]);

    const userNamesById = new Map<string, string>();
    for (const u of userRows) {
      if (typeof u.id === "string" && typeof u.full_name === "string") {
        userNamesById.set(u.id, u.full_name);
      }
    }

    snapshot.competencyFrameworks = rowsToCompetencyFrameworks({
      frameworks: fwRows,
      groups: grpRows,
      criteria: critRows,
      indicators: indRows,
    });
    snapshot.assessmentCycles = loadedCycles;
    snapshot.assessmentAssignments = asgRows.map(rowToAssessmentAssignment);
    snapshot.assessmentResponses = respRows.map(rowToAssessmentResponse);
    snapshot.assessmentEvidence = evRows.map((r) =>
      rowToAssessmentEvidence(r, userNamesById)
    );
    snapshot.calibrationRecords = calRows.map(rowToCalibrationRecord);
    snapshot.assessmentAppeals = appealRows.map(rowToAssessmentAppeal);

    return snapshot;
  }

  async getAssessmentsHubDataForUser(
    actor: SessionUser,
    options?: {
      ensurePeriodKey?: string | null;
      includeCalibration?: boolean;
    }
  ): Promise<AssessmentsHubInitialData> {
    const periodKey = options?.ensurePeriodKey || getCurrentMonthlyPeriodKey();
    const client = await this.getClient();
    const adminClient = this.customClientFactory
      ? null
      : ((createSupabaseAdminClient() as unknown as SupabaseLikeClient | null) ??
          null);
    const readClient = adminClient ?? client;
    const isEmployeeOnly =
      actor.roles.length > 0 &&
      actor.roles.every((r) => r === "caddy_employee");

    // 1 lần tải snapshot duy nhất cho toàn bộ trang /admin/assessments (~21 subrequests, an toàn dưới trần 50 của Cloudflare Workers)
    // Dùng readClient (adminClient khi khả dụng) để nếu Tổ trưởng mở trang đầu tháng vẫn tạo đủ phiếu cho toàn bộ 4 tổ,
    // còn toàn bộ dữ liệu trả về đều được lọc RBAC nghiêm ngặt qua listCyclesForUser/listAssignmentsForCycle theo đúng actor.
    const snapshot = await this.loadSnapshot(readClient);

    let ensuredMonthly: AssessmentCycleView | null = null;
    if (!isEmployeeOnly) {
      const existingMonthly = snapshot.assessmentCycles.find(
        (c) => c.cycleType === "monthly" && c.periodKey === periodKey
      );
      if (existingMonthly) {
        ensuredMonthly =
          runWithDbSnapshot(snapshot, () => listCyclesForUser(actor)).find(
            (c) => c.id === existingMonthly.id
          ) ?? null;
      } else {
        const beforeCycleIds = new Set(snapshot.assessmentCycles.map((c) => c.id));
        const beforeAsgIds = new Set(snapshot.assessmentAssignments.map((a) => a.id));
        const beforeRespIds = new Set(snapshot.assessmentResponses.map((r) => r.id));
        const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
        try {
          ensuredMonthly = runWithDbSnapshot(snapshot, () =>
            ensureMonthlyCycleForUser(actor, periodKey)
          );

          const newCycles = snapshot.assessmentCycles.filter(
            (c) => !beforeCycleIds.has(c.id)
          );
          if (newCycles.length > 0) {
            const writeClient = adminClient ?? client;
            const newAssignments = snapshot.assessmentAssignments.filter(
              (a) => !beforeAsgIds.has(a.id)
            );
            const newResponses = snapshot.assessmentResponses.filter(
              (r) => !beforeRespIds.has(r.id)
            );
            const newAudits = snapshot.auditLogs.filter(
              (a) => !beforeAuditIds.has(a.id)
            );

            await insertRows(
              writeClient,
              "assessment_cycles",
              newCycles.map(assessmentCycleToRow)
            );
            try {
              await insertRows(
                writeClient,
                "assessment_assignments",
                newAssignments.map(assessmentAssignmentToRow)
              );
              await upsertRows(
                writeClient,
                "assessment_responses",
                newResponses.map(assessmentResponseToRow),
                "assignment_id,criteria_id,responder_type"
              );
            } catch (asgErr) {
              for (const c of newCycles) {
                await writeClient.from("assessment_cycles").delete().eq("id", c.id);
              }
              throw asgErr;
            }
            for (const c of newCycles) {
              await updateRowById(writeClient, "competency_frameworks", c.frameworkId, {
                is_locked: true,
                updated_at: c.updatedAt,
              });
            }
            await insertRows(writeClient, "audit_logs", newAudits.map(auditLogToRow));
          }
        } catch {
          // Hoàn tác mutation trên snapshot trong RAM để tránh trả về phantom cycle/assignments
          snapshot.assessmentCycles = snapshot.assessmentCycles.filter((c) =>
            beforeCycleIds.has(c.id)
          );
          snapshot.assessmentAssignments = snapshot.assessmentAssignments.filter(
            (a) => beforeAsgIds.has(a.id)
          );
          snapshot.assessmentResponses = snapshot.assessmentResponses.filter((r) =>
            beforeRespIds.has(r.id)
          );
          snapshot.auditLogs = snapshot.auditLogs.filter((a) =>
            beforeAuditIds.has(a.id)
          );
          ensuredMonthly = null;
        }
      }
    }

    return runWithDbSnapshot(snapshot, () => {
      const cycles = listCyclesForUser(actor);
      const frameworks = listFrameworksForUser(actor);
      const teams = [...snapshot.teams];
      const myAssessments = actor.employeeId ? listMyAssessmentsForUser(actor) : [];
      const selectedCycleId =
        ensuredMonthly?.id ||
        cycles.find((c) => c.cycleType === "monthly")?.id ||
        cycles[0]?.id ||
        "";
      const assignments = selectedCycleId
        ? listAssignmentsForCycle(actor, selectedCycleId)
        : [];
      const calibration =
        selectedCycleId && options?.includeCalibration
          ? getCalibrationOverviewForUser(actor, selectedCycleId)
          : null;
      return {
        cycles,
        frameworks,
        teams,
        myAssessments,
        selectedCycleId,
        initialMonthlyPeriodKey: ensuredMonthly?.periodKey || periodKey,
        assignments,
        calibration,
      };
    });
  }

  async getCycleWithAssignmentsForUser(
    actor: SessionUser,
    cycleId: string,
    filters?: {
      teamId?: string;
      status?: string;
      search?: string;
      onlyDiscrepancy?: boolean;
    }
  ): Promise<{
    cycle: AssessmentCycleView | null;
    assignments: AssessmentAssignmentListItem[];
  }> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    return runWithDbSnapshot(snapshot, () => {
      const cycle = listCyclesForUser(actor).find((c) => c.id === cycleId) ?? null;
      if (!cycle) return { cycle: null, assignments: [] };
      const assignments = listAssignmentsForCycle(actor, cycleId, filters);
      return { cycle, assignments };
    });
  }

  async ensureMonthlyCycleWithAssignmentsForUser(
    actor: SessionUser,
    periodKey?: string | null
  ): Promise<{
    cycle: AssessmentCycleView;
    assignments: AssessmentAssignmentListItem[];
  }> {
    const client = await this.getClient();
    const adminClient = this.customClientFactory
      ? null
      : ((createSupabaseAdminClient() as unknown as SupabaseLikeClient | null) ??
          null);
    const readClient = adminClient ?? client;
    const snapshot = await this.loadSnapshot(readClient);

    const beforeCycleIds = new Set(snapshot.assessmentCycles.map((c) => c.id));
    const beforeAsgIds = new Set(snapshot.assessmentAssignments.map((a) => a.id));
    const beforeRespIds = new Set(snapshot.assessmentResponses.map((r) => r.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const cycle = runWithDbSnapshot(snapshot, () =>
      ensureMonthlyCycleForUser(actor, periodKey)
    );

    const newCycles = snapshot.assessmentCycles.filter(
      (c) => !beforeCycleIds.has(c.id)
    );
    if (newCycles.length > 0) {
      const writeClient = adminClient ?? client;
      const newAssignments = snapshot.assessmentAssignments.filter(
        (a) => !beforeAsgIds.has(a.id)
      );
      const newResponses = snapshot.assessmentResponses.filter(
        (r) => !beforeRespIds.has(r.id)
      );
      const newAudits = snapshot.auditLogs.filter(
        (a) => !beforeAuditIds.has(a.id)
      );

      try {
        await insertRows(
          writeClient,
          "assessment_cycles",
          newCycles.map(assessmentCycleToRow)
        );
      } catch (cycleErr) {
        const msg = cycleErr instanceof Error ? cycleErr.message : String(cycleErr);
        if (msg.includes("23505") || msg.toLowerCase().includes("duplicate")) {
          const refreshed = await this.loadSnapshot(readClient);
          return runWithDbSnapshot(refreshed, () => {
            const existing = ensureMonthlyCycleForUser(actor, periodKey);
            const assignments = listAssignmentsForCycle(actor, existing.id);
            return { cycle: existing, assignments };
          });
        }
        throw cycleErr;
      }

      try {
        await insertRows(
          writeClient,
          "assessment_assignments",
          newAssignments.map(assessmentAssignmentToRow)
        );
        await upsertRows(
          writeClient,
          "assessment_responses",
          newResponses.map(assessmentResponseToRow),
          "assignment_id,criteria_id,responder_type"
        );
      } catch (asgErr) {
        for (const c of newCycles) {
          await writeClient.from("assessment_cycles").delete().eq("id", c.id);
        }
        throw asgErr;
      }
      for (const c of newCycles) {
        await updateRowById(writeClient, "competency_frameworks", c.frameworkId, {
          is_locked: true,
          updated_at: c.updatedAt,
        });
      }
      await insertRows(writeClient, "audit_logs", newAudits.map(auditLogToRow));
    }

    const assignments = runWithDbSnapshot(snapshot, () =>
      listAssignmentsForCycle(actor, cycle.id)
    );
    return { cycle, assignments };
  }

  async listFrameworksForUser(
    actor: SessionUser
  ): Promise<CompetencyFramework[]> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      assessments: true,
    });
    return runWithDbSnapshot(snapshot, () => listFrameworksForUser(actor));
  }

  async updateFrameworkForUser(
    actor: SessionUser,
    frameworkId: string,
    input: {
      name?: string;
      description?: string;
      isActive?: boolean;
      groups?: Array<{
        id: string;
        name?: string;
        weightPercent: number;
        criteria?: Array<{
          id: string;
          name?: string;
          weightInGroup?: number;
          isRequired?: boolean;
          allowNa?: boolean;
          evaluatedByTrainer?: boolean;
        }>;
      }>;
    }
  ): Promise<CompetencyFramework> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      assessments: true,
    });

    const prevFwById = new Map(
      snapshot.competencyFrameworks.map((f) => [f.id, JSON.stringify(f)])
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const updated = runWithDbSnapshot(snapshot, () =>
      updateFrameworkForUser(actor, frameworkId, input)
    );

    for (const fw of snapshot.competencyFrameworks) {
      const prev = prevFwById.get(fw.id);
      if (prev && prev !== JSON.stringify(fw)) {
        await updateRowById(client, "competency_frameworks", fw.id, {
          name: fw.name,
          description: fw.description,
          is_active: fw.isActive,
          updated_at: fw.updatedAt,
        });
      }
    }

    for (const g of updated.groups) {
      await updateRowById(client, "competency_groups", g.id, {
        name: g.name,
        weight_percent: g.weightPercent,
        updated_at: updated.updatedAt,
      });
      for (const c of g.criteria) {
        await updateRowById(client, "competency_criteria", c.id, {
          name: c.name,
          weight_in_group: c.weightInGroup,
          is_required: c.isRequired,
          allow_na: c.allowNa,
          evaluated_by_trainer: c.evaluatedByTrainer,
          updated_at: updated.updatedAt,
        });
      }
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return updated;
  }

  async cloneFrameworkVersionForUser(
    actor: SessionUser,
    frameworkId: string,
    input: { versionLabel: string; name?: string }
  ): Promise<CompetencyFramework> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      assessments: true,
    });
    const prevFwIds = new Set(snapshot.competencyFrameworks.map((f) => f.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const cloned = runWithDbSnapshot(snapshot, () =>
      cloneFrameworkVersionForUser(actor, frameworkId, input)
    );

    for (const fw of snapshot.competencyFrameworks) {
      if (prevFwIds.has(fw.id)) {
        await updateRowById(client, "competency_frameworks", fw.id, {
          is_active: fw.isActive,
        });
      }
    }

    await insertRows(client, "competency_frameworks", [
      {
        id: cloned.id,
        code: cloned.code,
        name: cloned.name,
        version_label: cloned.versionLabel,
        description: cloned.description,
        scoring_mode: cloned.scoringMode ?? "criteria_average",
        framework_scope: cloned.frameworkScope ?? "periodic",
        is_active: cloned.isActive,
        is_locked: cloned.isLocked,
        created_by: cloned.createdBy,
        created_at: cloned.createdAt,
        updated_at: cloned.updatedAt,
      },
    ]);

    const groupRows: SqlRow[] = [];
    const criteriaRows: SqlRow[] = [];
    const indicatorRows: SqlRow[] = [];

    for (const g of cloned.groups) {
      groupRows.push({
        id: g.id,
        framework_id: cloned.id,
        code: g.code,
        name: g.name,
        description: g.description,
        weight_percent: g.weightPercent,
        display_order: g.displayOrder,
        ops_reference_enabled: g.opsReferenceEnabled,
        is_bonus: Boolean(g.isBonus),
        is_active: g.isActive !== false,
        applicable_team_types: g.applicableTeamTypes ?? [],
        created_at: cloned.createdAt,
        updated_at: cloned.updatedAt,
      });
      for (const c of g.criteria) {
        criteriaRows.push({
          id: c.id,
          group_id: g.id,
          code: c.code,
          name: c.name,
          description: c.description,
          weight_in_group: c.weightInGroup,
          display_order: c.displayOrder,
          is_required: c.isRequired,
          allow_na: c.allowNa,
          evaluated_by_trainer: c.evaluatedByTrainer,
          training_milestone: c.trainingMilestone ?? null,
          created_at: cloned.createdAt,
          updated_at: cloned.updatedAt,
        });
        for (const ind of c.behaviorIndicators) {
          indicatorRows.push({
            criteria_id: c.id,
            level: ind.level,
            level_label: ind.levelLabel,
            behavior_description: ind.behaviorDescription,
          });
        }
      }
    }

    await insertRows(client, "competency_groups", groupRows);
    await insertRows(client, "competency_criteria", criteriaRows);
    await insertRows(client, "behavior_indicators", indicatorRows);

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return cloned;
  }

  async listCyclesForUser(actor: SessionUser): Promise<AssessmentCycleView[]> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    return runWithDbSnapshot(snapshot, () => listCyclesForUser(actor));
  }

  async ensureMonthlyCycleForUser(
    actor: SessionUser,
    periodKey?: string | null
  ): Promise<AssessmentCycleView> {
    const client = await this.getClient();
    const adminClient = this.customClientFactory
      ? null
      : ((createSupabaseAdminClient() as unknown as SupabaseLikeClient | null) ??
          null);
    const readClient = adminClient ?? client;
    const snapshot = await this.loadSnapshot(readClient);

    const beforeCycleIds = new Set(snapshot.assessmentCycles.map((c) => c.id));
    const beforeAsgIds = new Set(
      snapshot.assessmentAssignments.map((a) => a.id)
    );
    const beforeRespIds = new Set(snapshot.assessmentResponses.map((r) => r.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const view = runWithDbSnapshot(snapshot, () =>
      ensureMonthlyCycleForUser(actor, periodKey)
    );

    const newCycles = snapshot.assessmentCycles.filter(
      (c) => !beforeCycleIds.has(c.id)
    );
    if (newCycles.length === 0) {
      return view;
    }

    const writeClient = adminClient ?? client;
    const newAssignments = snapshot.assessmentAssignments.filter(
      (a) => !beforeAsgIds.has(a.id)
    );
    const newResponses = snapshot.assessmentResponses.filter(
      (r) => !beforeRespIds.has(r.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    try {
      await insertRows(
        writeClient,
        "assessment_cycles",
        newCycles.map(assessmentCycleToRow)
      );
    } catch (cycleErr) {
      const msg = cycleErr instanceof Error ? cycleErr.message : String(cycleErr);
      if (msg.includes("23505") || msg.toLowerCase().includes("duplicate")) {
        // Race condition: kỳ tháng vừa được tạo đồng thời bởi phiên khác
        const refreshed = await this.loadSnapshot(readClient);
        return runWithDbSnapshot(refreshed, () =>
          ensureMonthlyCycleForUser(actor, periodKey)
        );
      }
      throw cycleErr;
    }

    try {
      await insertRows(
        writeClient,
        "assessment_assignments",
        newAssignments.map(assessmentAssignmentToRow)
      );
      await upsertRows(
        writeClient,
        "assessment_responses",
        newResponses.map(assessmentResponseToRow),
        "assignment_id,criteria_id,responder_type"
      );
    } catch (asgErr) {
      for (const c of newCycles) {
        await writeClient.from("assessment_cycles").delete().eq("id", c.id);
      }
      throw asgErr;
    }
    for (const c of newCycles) {
      await updateRowById(writeClient, "competency_frameworks", c.frameworkId, {
        is_locked: true,
        updated_at: c.updatedAt,
      });
    }
    await insertRows(writeClient, "audit_logs", newAudits.map(auditLogToRow));
    return view;
  }

  async batchSaveMonthlyEvaluationsForUser(
    actor: SessionUser,
    cycleId: string,
    input: {
      items: MonthlyBatchEvaluationItem[];
      submit: boolean;
    }
  ): Promise<{
    savedCount: number;
    assignments: AssessmentAssignmentListItem[];
  }> {
    const client = await this.getClient();
    const snapshot = await this.loadCycleScopedSnapshot(client, cycleId);

    const prevRespById = new Map(
      snapshot.assessmentResponses.map((r) => [r.id, JSON.stringify(r)])
    );
    const prevAsgById = new Map(
      snapshot.assessmentAssignments.map((a) => [a.id, JSON.stringify(a)])
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () =>
      batchSaveMonthlyEvaluationsForUser(actor, cycleId, input)
    );

    const targetIds = new Set(input.items.map((i) => i.assignmentId));
    const changedResponses = snapshot.assessmentResponses.filter(
      (r) =>
        targetIds.has(r.assignmentId) &&
        (!prevRespById.has(r.id) || prevRespById.get(r.id) !== JSON.stringify(r))
    );
    await upsertRows(
      client,
      "assessment_responses",
      changedResponses.map(assessmentResponseToRow),
      "assignment_id,criteria_id,responder_type"
    );

    // Batch upsert 1 subrequest duy nhất (tránh vượt giới hạn 50 subrequests của Cloudflare Workers khi nhập 200 dòng Excel)
    const changedAssignments = snapshot.assessmentAssignments.filter(
      (asg) =>
        targetIds.has(asg.id) && prevAsgById.get(asg.id) !== JSON.stringify(asg)
    );
    await upsertRows(
      client,
      "assessment_assignments",
      changedAssignments.map(assessmentAssignmentToRow),
      "id"
    );

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return result;
  }

  async carryForwardMonthlyScoresForUser(
    actor: SessionUser,
    cycleId: string,
    opts?: { teamId?: string }
  ): Promise<MonthlyCarryForwardResult> {
    const client = await this.getClient();
    const snapshot = await this.loadCycleScopedSnapshot(client, cycleId, {
      includeCarryForwardSource: true,
    });

    const prevRespById = new Map(
      snapshot.assessmentResponses.map((r) => [r.id, JSON.stringify(r)])
    );
    const prevAsgById = new Map(
      snapshot.assessmentAssignments.map((a) => [a.id, JSON.stringify(a)])
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () =>
      carryForwardMonthlyScoresForUser(actor, cycleId, opts)
    );

    if (result.copiedCount > 0) {
      const changedResponses = snapshot.assessmentResponses.filter(
        (r) =>
          !prevRespById.has(r.id) ||
          prevRespById.get(r.id) !== JSON.stringify(r)
      );
      await upsertRows(
        client,
        "assessment_responses",
        changedResponses.map(assessmentResponseToRow),
        "assignment_id,criteria_id,responder_type"
      );

      const changedAssignments = snapshot.assessmentAssignments.filter(
        (asg) =>
          asg.cycleId === cycleId &&
          prevAsgById.get(asg.id) !== JSON.stringify(asg)
      );
      await upsertRows(
        client,
        "assessment_assignments",
        changedAssignments.map(assessmentAssignmentToRow),
        "id"
      );

      const newAudits = snapshot.auditLogs.filter(
        (a) => !beforeAuditIds.has(a.id)
      );
      await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    }

    return result;
  }

  async importMonthlyExcelForUser(
    actor: SessionUser,
    cycleId: string,
    input: {
      buffer: Buffer | Uint8Array;
      submit: boolean;
    }
  ) {
    // Tải snapshot ĐÚNG 1 LẦN duy nhất cho cả parse lẫn batch upsert (an toàn dưới trần 50 subrequests Cloudflare Workers)
    const client = await this.getClient();
    const snapshot = await this.loadCycleScopedSnapshot(client, cycleId);

    const cycle = runWithDbSnapshot(snapshot, () =>
      listCyclesForUser(actor).find((c) => c.id === cycleId)
    );
    if (!cycle) throw new Error("NOT_FOUND");
    if (cycle.cycleType !== "monthly") {
      return {
        ok: false as const,
        error: "Nhập Excel đánh giá nhanh chỉ áp dụng cho kỳ Đánh giá Hàng tháng.",
      };
    }
    if (cycle.status === "published" || cycle.status === "locked") {
      return {
        ok: false as const,
        error: "Kỳ đánh giá tháng đã công bố hoặc đã khóa, không thể nhập Excel.",
      };
    }

    const currentAssignments = runWithDbSnapshot(snapshot, () =>
      listAssignmentsForCycle(actor, cycleId)
    );
    const preview = await parseMonthlyAssessmentExcel(input.buffer, currentAssignments);
    if (preview.errorCount > 0) {
      return {
        ok: false as const,
        error: `File Excel còn ${preview.errorCount} dòng lỗi. Vui lòng sửa hết lỗi trước khi nhập lên hệ thống.`,
        preview: {
          totalDataRows: preview.totalDataRows,
          validCount: preview.validCount,
          skippedEmptyCount: preview.skippedEmptyCount,
          errorCount: preview.errorCount,
          rows: preview.rows
            .filter((r) => r.status === "error")
            .slice(0, 30)
            .map((r) => ({
              rowNumber: r.rowNumber,
              cdCode: r.cdCode,
              employeeCode: r.employeeCode,
              employeeName: r.employeeName,
              status: r.status,
              errors: r.errors,
            })),
        },
      };
    }
    if (preview.validItems.length === 0) {
      return {
        ok: false as const,
        error: "Không có dòng hợp lệ nào có điểm để nhập lên hệ thống.",
      };
    }

    const prevRespById = new Map(
      snapshot.assessmentResponses.map((r) => [r.id, JSON.stringify(r)])
    );
    const prevAsgById = new Map(
      snapshot.assessmentAssignments.map((a) => [a.id, JSON.stringify(a)])
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () =>
      batchSaveMonthlyEvaluationsForUser(actor, cycleId, {
        items: preview.validItems,
        submit: input.submit,
      })
    );

    const targetIds = new Set(preview.validItems.map((i) => i.assignmentId));
    const changedResponses = snapshot.assessmentResponses.filter(
      (r) =>
        targetIds.has(r.assignmentId) &&
        (!prevRespById.has(r.id) || prevRespById.get(r.id) !== JSON.stringify(r))
    );
    await upsertRows(
      client,
      "assessment_responses",
      changedResponses.map(assessmentResponseToRow),
      "assignment_id,criteria_id,responder_type"
    );

    const changedAssignments = snapshot.assessmentAssignments.filter(
      (asg) =>
        targetIds.has(asg.id) && prevAsgById.get(asg.id) !== JSON.stringify(asg)
    );
    await upsertRows(
      client,
      "assessment_assignments",
      changedAssignments.map(assessmentAssignmentToRow),
      "id"
    );

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return {
      ok: true as const,
      savedCount: result.savedCount,
      skippedEmptyCount: preview.skippedEmptyCount,
      assignments: result.assignments,
    };
  }

  async createCycleForUser(
    actor: SessionUser,
    input: {
      code: string;
      name: string;
      cycleType?: AssessmentCycleType;
      periodType: AssessmentPeriodType;
      startDate: string;
      endDate: string;
      selfReviewDeadline?: string | null;
      managerReviewDeadline?: string | null;
      frameworkId?: string;
      initialStatus?: "draft" | "open" | "self_review" | "manager_review";
      teamIds?: string[];
      employeeIds?: string[];
      penaltyDeductionMode?: "reference_only" | "formula_active";
    }
  ): Promise<AssessmentCycleView> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);

    const beforeCycleIds = new Set(snapshot.assessmentCycles.map((c) => c.id));
    const beforeAsgIds = new Set(
      snapshot.assessmentAssignments.map((a) => a.id)
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const prevFwLockById = new Map(
      snapshot.competencyFrameworks.map((f) => [f.id, f.isLocked])
    );

    const view = runWithDbSnapshot(snapshot, () =>
      createCycleForUser(actor, input)
    );

    const newCycles = snapshot.assessmentCycles.filter(
      (c) => !beforeCycleIds.has(c.id)
    );
    const newAssignments = snapshot.assessmentAssignments.filter(
      (a) => !beforeAsgIds.has(a.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    await insertRows(
      client,
      "assessment_cycles",
      newCycles.map(assessmentCycleToRow)
    );
    try {
      await insertRows(
        client,
        "assessment_assignments",
        newAssignments.map(assessmentAssignmentToRow)
      );
    } catch (asgErr) {
      // Tránh để lại kỳ đánh giá rỗng 0 phiếu nếu lỗi khi tạo phiếu phân công
      for (const c of newCycles) {
        await client.from("assessment_cycles").delete().eq("id", c.id);
      }
      throw asgErr;
    }

    for (const fw of snapshot.competencyFrameworks) {
      if (prevFwLockById.get(fw.id) === false && fw.isLocked) {
        await updateRowById(client, "competency_frameworks", fw.id, {
          is_locked: true,
          updated_at: fw.updatedAt,
        });
      }
    }

    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return view;
  }

  async bulkAssignEmployeesToCycleForUser(
    actor: SessionUser,
    cycleId: string,
    employeeIds: string[]
  ): Promise<{ added: number; skipped: number }> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);

    const beforeAsgIds = new Set(
      snapshot.assessmentAssignments.map((a) => a.id)
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const summary = runWithDbSnapshot(snapshot, () =>
      bulkAssignEmployeesToCycleForUser(actor, cycleId, employeeIds)
    );

    const newAssignments = snapshot.assessmentAssignments.filter(
      (a) => !beforeAsgIds.has(a.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    await insertRows(
      client,
      "assessment_assignments",
      newAssignments.map(assessmentAssignmentToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return summary;
  }

  async updateCycleStatusForUser(
    actor: SessionUser,
    cycleId: string,
    nextStatus: AssessmentCycleStatus,
    note?: string
  ): Promise<AssessmentCycleView> {
    const client = await this.getClient();
    // Kiểm tra trước loại kỳ (1 query nhẹ) để kỳ monthly không tải thừa 8 bảng IDP/Training, ops, reportingLines
    let isMonthlyTarget = false;
    if (nextStatus === "published") {
      const { data: cycleTypeRow } = await client
        .from("assessment_cycles")
        .select("cycle_type")
        .eq("id", cycleId)
        .maybeSingle();
      isMonthlyTarget =
        (cycleTypeRow as { cycle_type?: string } | null)?.cycle_type ===
        "monthly";
    }

    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      assessments: true,
      history: nextStatus === "published",
      historyEventType:
        nextStatus === "published" ? "assessment_completed" : undefined,
      idp: nextStatus === "published" && !isMonthlyTarget,
    });

    const prevAsgById = new Map(
      snapshot.assessmentAssignments.map((a) => [a.id, JSON.stringify(a)])
    );
    const prevEmpById = new Map(
      snapshot.employees.map((e) => [e.id, JSON.stringify(e)])
    );
    const beforeApprIds = new Set(
      snapshot.assessmentApprovals.map((a) => a.id)
    );
    const beforeHistIds = new Set(snapshot.history.map((h) => h.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));
    const beforePlanIds = new Set(snapshot.idpPlans.map((p) => p.id));
    const beforeGoalIds = new Set(snapshot.idpGoals.map((g) => g.id));

    const view = runWithDbSnapshot(snapshot, () =>
      updateCycleStatusForUser(actor, cycleId, nextStatus, note)
    );

    const cycle = snapshot.assessmentCycles.find((c) => c.id === cycleId);
    if (cycle) {
      await updateRowById(client, "assessment_cycles", cycle.id, {
        status: cycle.status,
        published_by: cycle.publishedBy,
        published_at: cycle.publishedAt,
        locked_by: cycle.lockedBy,
        locked_at: cycle.lockedAt,
        updated_at: cycle.updatedAt,
      });
    }

    const changedAssignments = snapshot.assessmentAssignments.filter(
      (asg) =>
        asg.cycleId === cycleId &&
        prevAsgById.get(asg.id) !== JSON.stringify(asg)
    );
    await upsertRows(
      client,
      "assessment_assignments",
      changedAssignments.map(assessmentAssignmentToRow),
      "id"
    );

    const changedEmployees = snapshot.employees.filter(
      (emp) => prevEmpById.get(emp.id) !== JSON.stringify(emp)
    );
    await upsertRows(
      client,
      "employees",
      changedEmployees.map(employeeToRow),
      "id"
    );

    const newApprovals = snapshot.assessmentApprovals.filter(
      (a) => !beforeApprIds.has(a.id)
    );
    const newHistory = snapshot.history.filter(
      (h) => !beforeHistIds.has(h.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    await insertRows(
      client,
      "assessment_approvals",
      newApprovals.map(assessmentApprovalToRow)
    );
    await insertRows(
      client,
      "employee_history",
      newHistory.map(employeeHistoryEventToRow)
    );
    const newPlans = snapshot.idpPlans.filter((p) => !beforePlanIds.has(p.id));
    const newGoals = snapshot.idpGoals.filter((g) => !beforeGoalIds.has(g.id));
    await insertRows(client, "idp_plans", newPlans.map(idpPlanToRow));
    await insertRows(client, "idp_goals", newGoals.map(idpGoalToRow));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return view;
  }

  async updateCycleDetailsForUser(
    actor: SessionUser,
    cycleId: string,
    input: {
      code?: string;
      name?: string;
      periodType?: AssessmentPeriodType;
      startDate?: string;
      endDate?: string;
      selfReviewDeadline?: string | null;
      managerReviewDeadline?: string | null;
    }
  ): Promise<AssessmentCycleView> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const view = runWithDbSnapshot(snapshot, () =>
      updateCycleDetailsForUser(actor, cycleId, input)
    );

    const cycle = snapshot.assessmentCycles.find((c) => c.id === cycleId);
    if (cycle) {
      await updateRowById(client, "assessment_cycles", cycle.id, {
        code: cycle.code,
        name: cycle.name,
        period_type: cycle.periodType,
        start_date: cycle.startDate,
        end_date: cycle.endDate,
        self_review_deadline: cycle.selfReviewDeadline,
        manager_review_deadline: cycle.managerReviewDeadline,
        updated_at: cycle.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return view;
  }

  async deleteCycleForUser(
    actor: SessionUser,
    cycleId: string,
    reason?: string
  ): Promise<{
    deletedCycleId: string;
    deletedCode: string;
    deletedAssignmentsCount: number;
  }> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () =>
      deleteCycleForUser(actor, cycleId, reason)
    );

    const { data: deletedRow, error: delErr } = await client
      .from("assessment_cycles")
      .delete()
      .eq("id", cycleId)
      .select("id")
      .maybeSingle();
    if (delErr) {
      throw formatSupabaseError("Không thể xóa kỳ đánh giá", delErr);
    }
    if (!deletedRow) {
      throw new Error(
        "FORBIDDEN: Không thể xóa kỳ đánh giá (không có quyền, kỳ không tồn tại hoặc đã công bố/khóa)."
      );
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return result;
  }

  async unlockCycleForUser(
    actor: SessionUser,
    cycleId: string,
    input: { reason: string; targetStatus?: "published" | "calibration" }
  ): Promise<AssessmentCycleView> {
    const client = await this.getClient();
    const snapshot = await this.loadSnapshot(client);

    const beforeUnlockIds = new Set(snapshot.cycleUnlockLogs.map((u) => u.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const view = runWithDbSnapshot(snapshot, () =>
      unlockCycleForUser(actor, cycleId, input)
    );

    const cycle = snapshot.assessmentCycles.find((c) => c.id === cycleId);
    if (cycle) {
      await updateRowById(client, "assessment_cycles", cycle.id, {
        status: cycle.status,
        updated_at: cycle.updatedAt,
      });
    }

    const newUnlocks = snapshot.cycleUnlockLogs.filter(
      (u) => !beforeUnlockIds.has(u.id)
    );
    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );

    await insertRows(
      client,
      "cycle_unlock_logs",
      newUnlocks.map(cycleUnlockLogToRow)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return view;
  }

  async listAssignmentsForCycle(
    actor: SessionUser,
    cycleId: string,
    filters?: {
      teamId?: string;
      status?: string;
      search?: string;
      onlyDiscrepancy?: boolean;
    }
  ): Promise<AssessmentAssignmentListItem[]> {
    const client = await this.getClient();
    const snapshot = await this.loadCycleScopedSnapshot(client, cycleId);
    return runWithDbSnapshot(snapshot, () =>
      listAssignmentsForCycle(actor, cycleId, filters)
    );
  }

  async findNextEditableMonthlyAssignmentForUser(
    actor: SessionUser,
    cycleId: string,
    currentAssignmentId: string,
    preloadedCycle?: AssessmentCycle
  ): Promise<{ id: string; label: string } | null> {
    const client = await this.getClient();
    const [cycleRes, asgRows, empRows] = await Promise.all([
      preloadedCycle
        ? Promise.resolve({ data: null, error: null })
        : client
            .from("assessment_cycles")
            .select("*")
            .eq("id", cycleId)
            .maybeSingle(),
      selectAllRows(client, "assessment_assignments", {
        select:
          "id, cycle_id, employee_id, evaluator_employee_id, trainer_employee_id, evaluator_role_type, status",
        filters: [{ op: "eq", column: "cycle_id", value: cycleId }],
        orderBy: { column: "id", ascending: true },
      }),
      selectAllRows(client, "employees", {
        orderBy: { column: "employee_code", ascending: true },
      }),
    ]);

    if (cycleRes.error) {
      throw formatSupabaseError("Lỗi đọc kỳ đánh giá", cycleRes.error);
    }
    const cycle =
      preloadedCycle ??
      (cycleRes.data ? rowToAssessmentCycle(cycleRes.data as SqlRow) : null);
    if (!cycle) return null;

    const snapshot = createEmptySandboxDatabase();
    snapshot.assessmentCycles = [cycle];
    snapshot.assessmentAssignments = asgRows.map(rowToAssessmentAssignment);
    snapshot.employees = empRows.map(rowToEmployee);

    return runWithDbSnapshot(snapshot, () =>
      findNextEditableMonthlyAssignmentForUser(
        actor,
        cycleId,
        currentAssignmentId
      )
    );
  }

  async getAssignmentDetailForUser(
    actor: SessionUser,
    assignmentId: string
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadAssignmentScopedSnapshot(client, assignmentId);

    return runWithDbSnapshot(snapshot, () =>
      getAssignmentDetailForUser(actor, assignmentId)
    );
  }

  async saveAssignmentEvaluationForUser(
    actor: SessionUser,
    assignmentId: string,
    input: {
      responderType: AssessmentResponderType;
      responses: ResponseInputItem[];
      evidence?: Array<{
        criteriaId: string;
        evidenceType: AssessmentEvidenceType;
        title: string;
        description?: string | null;
        referenceUrl?: string | null;
      }>;
      bonusAwarded?: boolean;
      bonusNote?: string | null;
      generalComment?: string | null;
      submit: boolean;
    }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadAssignmentScopedSnapshot(client, assignmentId);

    const prevRespById = new Map(
      snapshot.assessmentResponses.map((r) => [r.id, JSON.stringify(r)])
    );
    const beforeEvIds = new Set(snapshot.assessmentEvidence.map((e) => e.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      saveAssignmentEvaluationForUser(actor, assignmentId, input)
    );

    const changedResponses = snapshot.assessmentResponses.filter(
      (r) =>
        r.assignmentId === assignmentId &&
        (!prevRespById.has(r.id) || prevRespById.get(r.id) !== JSON.stringify(r))
    );
    await upsertRows(
      client,
      "assessment_responses",
      changedResponses.map(assessmentResponseToRow),
      "assignment_id,criteria_id,responder_type"
    );

    const newEvidence = snapshot.assessmentEvidence.filter(
      (e) => !beforeEvIds.has(e.id)
    );
    await insertRows(
      client,
      "assessment_evidence",
      newEvidence.map(assessmentEvidenceToRow)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      const updatePayload: SqlRow = {
        status: asg.status,
        self_total_score: asg.selfTotalScore,
        manager_total_score: asg.managerTotalScore,
        calibrated_total_score: asg.calibratedTotalScore,
        final_total_score: asg.finalTotalScore,
        group_scores_json: asg.groupScoresJson,
        ops_snapshot_json: asg.opsSnapshotJson,
        self_submitted_at: asg.selfSubmittedAt,
        manager_submitted_at: asg.managerSubmittedAt,
        updated_at: asg.updatedAt,
      };
      // Trigger 0020 & 0028 khóa cột revision_note, bonus_awarded, bonus_note, general_comment với tự đánh giá (self)
      if (input.responderType !== "self") {
        updatePayload.revision_note = asg.revisionNote ?? null;
        updatePayload.bonus_awarded = Boolean(asg.bonusAwarded);
        updatePayload.bonus_note = asg.bonusNote ?? null;
        updatePayload.general_comment = asg.generalComment ?? null;
      }
      await updateRowById(client, "assessment_assignments", asg.id, updatePayload);
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async updateAssignmentMilestonesForUser(
    actor: SessionUser,
    assignmentId: string,
    input: {
      unlockedMilestones: TrainingMilestoneCode[];
      note?: string | null;
    }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadAssignmentScopedSnapshot(client, assignmentId);
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      updateAssignmentMilestonesForUser(actor, assignmentId, input)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        unlocked_milestones: asg.unlockedMilestones,
        milestone_history_json: asg.milestoneHistory,
        group_scores_json: asg.groupScoresJson,
        self_total_score: asg.selfTotalScore,
        manager_total_score: asg.managerTotalScore,
        updated_at: asg.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async requestAssignmentRevisionForUser(
    actor: SessionUser,
    assignmentId: string,
    note: string
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadAssignmentScopedSnapshot(client, assignmentId);
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      requestAssignmentRevisionForUser(actor, assignmentId, note)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        status: asg.status,
        revision_note: asg.revisionNote,
        updated_at: asg.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async calibrateAssignmentForUser(
    actor: SessionUser,
    assignmentId: string,
    input: { calibratedScore: number; rationale: string }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadAssignmentScopedSnapshot(client, assignmentId);
    const beforeCalIds = new Set(snapshot.calibrationRecords.map((c) => c.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      calibrateAssignmentForUser(actor, assignmentId, input)
    );

    const newCal = snapshot.calibrationRecords.filter(
      (c) => !beforeCalIds.has(c.id)
    );
    await insertRows(
      client,
      "calibration_records",
      newCal.map(calibrationRecordToRow)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        calibrated_total_score: asg.calibratedTotalScore,
        status: asg.status,
        updated_at: asg.updatedAt,
      });
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async getCalibrationOverviewForUser(
    actor: SessionUser,
    cycleId: string
  ): Promise<CalibrationOverview> {
    const client = await this.getClient();
    const snapshot = await this.loadCycleScopedSnapshot(client, cycleId);
    return runWithDbSnapshot(snapshot, () =>
      getCalibrationOverviewForUser(actor, cycleId)
    );
  }

  async acknowledgeOrAppealAssignmentForUser(
    actor: SessionUser,
    assignmentId: string,
    input: { action: "acknowledge" | "appeal"; reason?: string }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const snapshot = await this.loadAssignmentScopedSnapshot(client, assignmentId);
    const beforeAppealIds = new Set(snapshot.assessmentAppeals.map((a) => a.id));
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      acknowledgeOrAppealAssignmentForUser(actor, assignmentId, input)
    );

    const asg = snapshot.assessmentAssignments.find(
      (a) => a.id === assignmentId
    );
    if (asg) {
      await updateRowById(client, "assessment_assignments", asg.id, {
        status: asg.status,
        acknowledged_at: asg.acknowledgedAt,
        updated_at: asg.updatedAt,
      });
    }

    const newAppeals = snapshot.assessmentAppeals.filter(
      (a) => !beforeAppealIds.has(a.id)
    );
    await insertRows(
      client,
      "assessment_appeals",
      newAppeals.map(assessmentAppealToRow)
    );

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async resolveAppealForUser(
    actor: SessionUser,
    appealId: string,
    input: {
      decision: "accepted" | "rejected";
      resolutionNote: string;
      adjustedFinalScore?: number;
      expectedAssignmentId?: string;
    }
  ): Promise<AssessmentAssignmentDetail> {
    const client = await this.getClient();
    const { data: appealRow, error: appealErr } = await client
      .from("assessment_appeals")
      .select("id, assignment_id")
      .eq("id", appealId)
      .maybeSingle();
    if (appealErr) {
      throw formatSupabaseError("Lỗi đọc khiếu nại đánh giá", appealErr);
    }
    if (!appealRow || typeof appealRow.assignment_id !== "string") {
      throw new Error("NOT_FOUND");
    }
    if (
      input.expectedAssignmentId &&
      appealRow.assignment_id !== input.expectedAssignmentId
    ) {
      throw new Error("NOT_FOUND");
    }

    const snapshot = await this.loadAssignmentScopedSnapshot(
      client,
      appealRow.assignment_id,
      { includeMonthlyCyclesForLatestCheck: true }
    );
    const prevEmpById = new Map(
      snapshot.employees.map((e) => [e.id, JSON.stringify(e)])
    );
    const beforeAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const detail = runWithDbSnapshot(snapshot, () =>
      resolveAppealForUser(actor, appealId, input)
    );

    const appeal = snapshot.assessmentAppeals.find((ap) => ap.id === appealId);
    if (appeal) {
      await updateRowById(client, "assessment_appeals", appeal.id, {
        status: appeal.status,
        resolution_note: appeal.resolutionNote,
        resolved_by: appeal.resolvedBy,
        resolved_by_name: appeal.resolvedByName,
        resolved_at: appeal.resolvedAt,
      });

      const asg = snapshot.assessmentAssignments.find(
        (a) => a.id === appeal.assignmentId
      );
      if (asg) {
        await updateRowById(client, "assessment_assignments", asg.id, {
          status: asg.status,
          calibrated_total_score: asg.calibratedTotalScore,
          final_total_score: asg.finalTotalScore,
          updated_at: asg.updatedAt,
        });
      }
    }

    for (const emp of snapshot.employees) {
      if (prevEmpById.get(emp.id) !== JSON.stringify(emp)) {
        await updateRowById(client, "employees", emp.id, {
          public_skill_rating: emp.publicSkillRating,
          public_skill_stars: emp.publicSkillStars,
          updated_at: emp.updatedAt,
        });
      }
    }

    const newAudits = snapshot.auditLogs.filter(
      (a) => !beforeAuditIds.has(a.id)
    );
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));
    return detail;
  }

  async listMyAssessmentsForUser(actor: SessionUser): Promise<
    Array<{
      cycle: AssessmentCycle;
      assignment: AssessmentAssignmentListItem;
    }>
  > {
    if (!actor.employeeId) return [];
    const client = await this.getClient();
    const [snapshot, myAssignmentRows, cycleRows] = await Promise.all([
      loadSnapshotFromSupabase(client, {
        org: true,
        employees: true,
      }),
      selectAllRows(client, "assessment_assignments", {
        filters: [{ op: "eq", column: "employee_id", value: actor.employeeId }],
        orderBy: { column: "id", ascending: true },
      }),
      selectAllRows(client, "assessment_cycles", {
        orderBy: { column: "start_date", ascending: false },
      }),
    ]);
    snapshot.assessmentAssignments = myAssignmentRows.map(
      rowToAssessmentAssignment
    );
    snapshot.assessmentCycles = cycleRows.map(rowToAssessmentCycle);
    return runWithDbSnapshot(snapshot, () => listMyAssessmentsForUser(actor));
  }

  async getActiveCycleDashboardSnippet(actor: SessionUser): Promise<{
    cycle: AssessmentCycleView | null;
  }> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      assessmentsLight: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      getActiveCycleDashboardSnippet(actor)
    );
  }
}
