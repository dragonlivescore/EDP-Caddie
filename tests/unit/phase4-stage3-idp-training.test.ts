import { describe, expect, it } from "vitest";
import {
  createCycleForUser,
  getAssignmentDetailForUser,
  listAssignmentsForCycle,
  saveAssignmentEvaluationForUser,
} from "@/lib/assessments/repository";
import {
  createEmployeeForUser,
  getEmployeeDetailForUser,
  resetSandboxDatabase,
} from "@/lib/data/repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  auditLogToRow,
  employeeToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import {
  addParticipantsToSessionForUser,
  approveIdpGoalForUser,
  assignMentorForGoal,
  createCourseForUser,
  createManualIdpGoalForUser,
  createTrainingSessionForUser,
  generateGapBasedIdpsForCycle,
  listCoursesAndEnrollmentsForUser,
  listIdpHubForUser,
  listOnboardingChecklistsForUser,
  listTrainingSessionsForUser,
  recordCourseEnrollmentForUser,
  submitTrainingSessionReportForUser,
  updateIdpGoalProgressForUser,
  updateOnboardingItemStatusForUser,
} from "@/lib/idp/repository";
import {
  courseEnrollmentToRow,
  idpGoalToRow,
  idpPlanToRow,
  idpProgressLogToRow,
  onboardingItemToRow,
  rowToTrainingCourse,
  rowToTrainingSession,
  rowToTrainingSessionReport,
  trainingCourseToRow,
  trainingSessionReportToRow,
  trainingSessionToRow,
} from "@/lib/idp/supabase-mappers";
import { SupabaseIdpRepository } from "@/lib/idp/supabase-repository";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { SessionUser } from "@/types/domain";

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Nguyễn Hoài Nam (CD Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
  scopedTeamIds: [],
  employeeId: "emp-cm-1",
  mode: "sandbox",
};

const LEADER_T1: SessionUser = {
  id: "usr-tl-1",
  email: "totruong1@edpcaddie.vn",
  fullName: "Tổ trưởng Tổ 1",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: ["team-t1"],
  employeeId: "emp-tl-1",
  mode: "sandbox",
};

const TRAINER_USER: SessionUser = {
  id: "usr-trainer",
  email: "trainer@edpcaddie.vn",
  fullName: "Vũ Quang Hải (Trainer)",
  roles: ["caddy_trainer"],
  primaryRole: "caddy_trainer",
  scopedTeamIds: [],
  employeeId: "emp-tr-1",
  mode: "sandbox",
};

const CD01_USER: SessionUser = {
  id: "usr-caddy-1",
  email: "caddy01@edpcaddie.vn",
  fullName: "CD 01",
  roles: ["caddy_employee"],
  primaryRole: "caddy_employee",
  scopedTeamIds: [],
  employeeId: "emp-cd-01",
  mode: "sandbox",
};

function createFakeSupabaseForIdp() {
  const seed = generateSandboxDatabase();
  const tables = new Map<string, SqlRow[]>();

  tables.set(
    "departments",
    seed.departments.map((d) => ({ id: d.id, code: d.code, name: d.name }))
  );
  tables.set(
    "teams",
    seed.teams.map((t) => ({
      id: t.id,
      department_id: t.departmentId,
      code: t.code,
      name: t.name,
      team_type: t.teamType,
      lead_employee_id: t.leadEmployeeId,
    }))
  );
  tables.set(
    "positions",
    seed.positions.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      track: p.track,
      level_order: p.levelOrder,
      is_key_succession_role: p.isKeySuccessionRole,
      is_in_career_path: p.isInCareerPath,
    }))
  );
  tables.set("employees", seed.employees.map(employeeToRow));
  tables.set("idp_plans", seed.idpPlans.map(idpPlanToRow));
  tables.set("idp_goals", seed.idpGoals.map(idpGoalToRow));
  tables.set("idp_progress_logs", seed.idpProgressLogs.map(idpProgressLogToRow));
  tables.set("training_courses", seed.trainingCourses.map(trainingCourseToRow));
  tables.set("course_enrollments", seed.courseEnrollments.map(courseEnrollmentToRow));
  tables.set("training_sessions", seed.trainingSessions.map(trainingSessionToRow));
  tables.set(
    "training_session_reports",
    seed.trainingSessionReports.map(trainingSessionReportToRow)
  );
  tables.set("onboarding_checklists", seed.onboardingChecklists.map(onboardingItemToRow));
  tables.set("assessment_cycles", seed.assessmentCycles.map(assessmentCycleToRow));
  tables.set("assessment_assignments", seed.assessmentAssignments.map(assessmentAssignmentToRow));
  tables.set("employee_history", []);
  tables.set("audit_logs", seed.auditLogs.map(auditLogToRow));

  class FakeBuilder implements SupabaseQueryBuilder<SqlRow> {
    private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    private payload: SqlRow | SqlRow[] | null = null;
    private conflictCols = ["id"];
    private filters: Array<(r: SqlRow) => boolean> = [];

    constructor(private readonly table: string) {}
    private rows(): SqlRow[] {
      if (!tables.has(this.table)) tables.set(this.table, []);
      return tables.get(this.table)!;
    }
    select() { return this; }
    insert(v: SqlRow | SqlRow[]) { this.op = "insert"; this.payload = v; return this; }
    update(v: SqlRow) { this.op = "update"; this.payload = v; return this; }
    upsert(v: SqlRow | SqlRow[], o?: { onConflict?: string }) {
      this.op = "upsert";
      this.payload = v;
      if (o?.onConflict) this.conflictCols = o.onConflict.split(",").map((s) => s.trim());
      return this;
    }
    delete() { this.op = "delete"; return this; }
    eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
    neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
    in(c: string, v: unknown[]) { const s = new Set(v); this.filters.push((r) => s.has(r[c])); return this; }
    is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
    gte() { return this; }
    lte() { return this; }
    order() { return this; }
    limit() { return this; }

    private exec(): SupabaseQueryResult<SqlRow[]> {
      const rows = this.rows();
      if (this.op === "insert") {
        const list = (Array.isArray(this.payload) ? this.payload : this.payload ? [this.payload] : []).map((r) => structuredClone(r));
        rows.push(...list);
        return { data: list, error: null };
      }
      if (this.op === "upsert") {
        const list = Array.isArray(this.payload) ? this.payload : this.payload ? [this.payload] : [];
        for (const item of list) {
          const cloned = structuredClone(item);
          const idx = rows.findIndex((ex) => this.conflictCols.every((c) => ex[c] === cloned[c]));
          if (idx >= 0) rows[idx] = { ...rows[idx], ...cloned };
          else rows.push(cloned);
        }
        return { data: list, error: null };
      }
      if (this.op === "update") {
        const patch = (this.payload as SqlRow) ?? {};
        const updated: SqlRow[] = [];
        for (let i = 0; i < rows.length; i += 1) {
          if (this.filters.every((fn) => fn(rows[i]))) {
            rows[i] = { ...rows[i], ...structuredClone(patch) };
            updated.push(structuredClone(rows[i]));
          }
        }
        return { data: updated, error: null };
      }
      return { data: rows.filter((r) => this.filters.every((fn) => fn(r))).map((r) => structuredClone(r)), error: null };
    }

    then<T1 = SupabaseQueryResult<SqlRow[]>, T2 = never>(
      onf?: ((v: SupabaseQueryResult<SqlRow[]>) => T1 | PromiseLike<T1>) | null,
      onr?: ((reason: unknown) => T2 | PromiseLike<T2>) | null
    ): PromiseLike<T1 | T2> {
      return Promise.resolve(this.exec()).then(onf, onr);
    }
    single() {
      const r = this.exec();
      return Promise.resolve({ data: r.data?.[0] ?? null, error: null });
    }
    maybeSingle() {
      const r = this.exec();
      return Promise.resolve({ data: r.data?.[0] ?? null, error: null });
    }
  }

  const client: SupabaseLikeClient = {
    from: (table: string) => new FakeBuilder(table),
  };
  return { client, tables };
}

describe("Phase 4 Chặng 3 — IDP tự động, Mentor, Khóa học Pre/Post Test & Onboarding", () => {
  it("A1: auto-generates draft IDPs for scores <= 2.5 idempotently and supports approval", () => {
    resetSandboxDatabase(MASTER_USER);

    const cycle = createCycleForUser(MASTER_USER, {
      code: "P4_GAP_TEST",
      name: "Kỳ test Gap IDP",
      cycleType: "periodic",
      periodType: "quarterly",
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      initialStatus: "manager_review",
      employeeIds: ["emp-cd-01"],
    });
    const asg = listAssignmentsForCycle(MASTER_USER, cycle.id)[0];
    const detail = getAssignmentDetailForUser(LEADER_T1, asg.id);

    const responses = detail.framework.groups.flatMap((g) =>
      g.criteria.map((c, idx) => ({
        criteriaId: c.id,
        score: (idx === 0 && g.code === "A" ? 2 : 4) as 2 | 4,
        isNa: false,
        comment:
          idx === 0 && g.code === "A"
            ? "Cần rèn luyện thêm kỹ năng chuyên môn này trong quý tới."
            : "Đạt yêu cầu tốt trong vận hành hàng ngày.",
      }))
    );

    const lowCritId = detail.framework.groups.find((g) => g.code === "A")!.criteria[0].id;
    saveAssignmentEvaluationForUser(LEADER_T1, asg.id, {
      responderType: "manager",
      responses,
      evidence: [
        {
          criteriaId: lowCritId,
          evidenceType: "observation",
          title: "Quan sát vòng sân ngày 01/12 chưa đạt chuẩn",
        },
      ],
      submit: true,
    });

    const firstGen = generateGapBasedIdpsForCycle(MASTER_USER, cycle.id, {
      gapThreshold: 2.5,
    });
    expect(firstGen.plansCreated).toBe(1);
    expect(firstGen.goalsCreated).toBe(1);

    // Idempotent second run
    const secondGen = generateGapBasedIdpsForCycle(MASTER_USER, cycle.id, {
      gapThreshold: 2.5,
    });
    expect(secondGen.plansCreated).toBe(0);
    expect(secondGen.goalsCreated).toBe(0);

    const hub = listIdpHubForUser(MASTER_USER, { employeeId: "emp-cd-01" });
    const draftGoal = hub.goals.find((g) => g.status === "draft")!;
    expect(draftGoal).toBeDefined();

    const approved = approveIdpGoalForUser(MASTER_USER, draftGoal.id, "Duyệt thực hiện");
    expect(approved.status).toBe("in_progress");
    expect(approved.logs.some((l) => l.actionType === "approved")).toBe(true);
  });

  it("A2 & A3: assigns mentor, logs immutable history for both sides, detects overdue, and enforces RBAC", () => {
    resetSandboxDatabase(MASTER_USER);

    const hub = listIdpHubForUser(MASTER_USER);
    expect(hub.summary.overdueCount).toBeGreaterThanOrEqual(2);

    const goal = createManualIdpGoalForUser(MASTER_USER, {
      employeeId: "emp-cd-01",
      title: "Kèm cặp đọc line 9 hố đầu",
      actionPlan: "Thực hành cùng Trainer 3 buổi/tuần",
      groupCode: "A",
      dueDate: "2026-12-25",
    });

    const assigned = assignMentorForGoal(MASTER_USER, goal.id, "emp-tr-1");
    expect(assigned.mentorEmployeeId).toBe("emp-tr-1");

    const checked = updateIdpGoalProgressForUser(TRAINER_USER, goal.id, {
      actionType: "mentor_checkin",
      status: "completed",
      progressPercent: 100,
      note: "Đã hoàn thành tốt bài thực hành thực địa",
    });
    expect(checked.status).toBe("completed");
    expect(checked.logs.some((l) => l.actionType === "mentor_checkin")).toBe(true);

    // Immutable history written for BOTH mentee and mentor
    const menteeHist = getEmployeeDetailForUser(MASTER_USER, "emp-cd-01")!.history;
    const mentorHist = getEmployeeDetailForUser(MASTER_USER, "emp-tr-1")!.history;
    expect(menteeHist.some((h) => h.title.includes("Hoàn thành mục tiêu IDP"))).toBe(true);
    expect(mentorHist.some((h) => h.title.includes("Hoàn tất kèm cặp IDP"))).toBe(true);

    // RBAC: CD01 cannot update CD02's goal; Tổ trưởng T1 cannot update T2's goal
    const cd02Goal = listIdpHubForUser(MASTER_USER, { employeeId: "emp-cd-02" }).goals[0];
    expect(() =>
      updateIdpGoalProgressForUser(CD01_USER, cd02Goal.id, {
        status: "completed",
      })
    ).toThrow(/không có quyền/);
    expect(() =>
      updateIdpGoalProgressForUser(LEADER_T1, cd02Goal.id, {
        status: "completed",
      })
    ).toThrow(/không có quyền/);
  });

  it("A4, A5 & C6: passing course Pre/Post test unlocks onboarding milestone, completes checklist, and feeds assessment evidence", () => {
    resetSandboxDatabase(MASTER_USER);

    // C6: Creating a new probation caddie auto-generates 5 onboarding checklist items
    const newCaddie = createEmployeeForUser(MASTER_USER, {
      cdCode: "310",
      fullName: "Lê Minh Quân",
      hireDate: "2026-12-01",
      teamId: "team-t1",
      positionId: "pos-caddie-c",
      contractType: "full_time",
      caddieGrade: "C",
      employmentStatus: "probation",
    });
    const checklists = listOnboardingChecklistsForUser(MASTER_USER, {
      employeeId: newCaddie.id,
    });
    expect(checklists).toHaveLength(1);
    expect(checklists[0].totalCount).toBe(5);
    expect(checklists[0].completedCount).toBe(1); // cd_code auto-completed

    // Create new_caddie_onboarding assessment cycle for this caddie
    const obCycle = createCycleForUser(TRAINER_USER, {
      code: "OB_P4_TEST",
      name: "Đánh giá nhập môn CD 310",
      cycleType: "new_caddie_onboarding",
      periodType: "quarterly",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      initialStatus: "manager_review",
      employeeIds: [newCaddie.id],
    });
    const obAsg = listAssignmentsForCycle(TRAINER_USER, obCycle.id)[0];
    expect(obAsg.unlockedMilestones).toEqual(["M1_ORIENTATION"]);

    // A4: Passing course CRS-M3-CART (linked to M3_CART_SAFETY, passScore 80) auto-unlocks milestone & checklist
    const courseRes = recordCourseEnrollmentForUser(TRAINER_USER, {
      courseId: "crs-m3-cart",
      employeeId: newCaddie.id,
      preTestScore: 55,
      postTestScore: 88,
      notes: "Vượt qua thực hành lái xe điện",
    });
    expect(courseRes.enrollment.status).toBe("completed");
    expect(courseRes.enrollment.deltaScore).toBe(33);
    expect(courseRes.unlockedMilestones).toContain("M3_CART_SAFETY");

    // Verify onboarding safety item auto-completed
    const updatedOb = listOnboardingChecklistsForUser(MASTER_USER, {
      employeeId: newCaddie.id,
    })[0];
    expect(
      updatedOb.items.find((i) => i.itemKey === "safety")?.status
    ).toBe("completed");

    // Manual toggle of uniform item
    const uniformItem = updatedOb.items.find((i) => i.itemKey === "uniform")!;
    const afterToggle = updateOnboardingItemStatusForUser(
      MASTER_USER,
      uniformItem.id,
      "completed"
    );
    expect(afterToggle.completedCount).toBe(3);

    // A5: getAssignmentDetailForUser automatically pulls trainingEvidence
    const evalDetail = getAssignmentDetailForUser(TRAINER_USER, obAsg.id);
    expect(evalDetail.assignment.unlockedMilestones).toContain("M3_CART_SAFETY");
    expect(
      (evalDetail.trainingEvidence ?? []).some(
        (ev) => ev.sourceType === "course" && ev.title.includes("CRS-M3-CART")
      )
    ).toBe(true);

    // Anti course sprawl RBAC: Trainer CANNOT create standard course; CD Master/GOM CAN
    expect(() =>
      createCourseForUser(TRAINER_USER, {
        code: "CRS-TRAINER-BLOCKED",
        title: "Trainer không được tự tạo chuyên đề chuẩn",
        competencyGroupCode: "B",
        durationHours: 2,
      })
    ).toThrow(/Chỉ CD Master, GOM hoặc Admin/);

    const customCourse = createCourseForUser(MASTER_USER, {
      code: "CRS-CUSTOM-01",
      title: "Giao tiếp tiếng Hàn cơ bản",
      competencyGroupCode: "B",
      durationHours: 4,
      passScore: 70,
    });
    expect(
      listCoursesAndEnrollmentsForUser(TRAINER_USER).courses.some(
        (c) => c.id === customCourse.id
      )
    ).toBe(true);
  });

  it("Training Sessions & 1-5 Reports: multi-session non-overwriting history, handover queue, RBAC, and milestone unlock", () => {
    resetSandboxDatabase(MASTER_USER);

    // 1. Trainer opens Day 1 session from standard course CRS-M2-GOLF for CD 01 and CD 02 (T1 & T2)
    const day1Session = createTrainingSessionForUser(TRAINER_USER, {
      courseId: "crs-m2-golf",
      title: "Kèm đọc Green & Luật Golf — Buổi 1 (Tuần 52)",
      sessionDate: "2026-12-22",
      endDate: "2026-12-24",
      deliveryMethod: "on_field",
      contentItems: [
        { code: "A2", groupCode: "A", label: "Sơ đồ sân & ước lượng khoảng cách" },
        { code: "A4", groupCode: "A", label: "Hỗ trợ golfer đọc green & line putt" },
      ],
      employeeIds: ["emp-cd-01", "emp-cd-02"],
    });
    expect(day1Session.totalParticipants).toBe(2);
    expect(day1Session.status).toBe("in_progress");

    const cd01Day1Report = day1Session.reports.find(
      (r) => r.employeeId === "emp-cd-01"
    )!;
    const cd02Day1Report = day1Session.reports.find(
      (r) => r.employeeId === "emp-cd-02"
    )!;

    // Handover discipline: low score (2/5) without improvementNotes MUST be rejected
    expect(() =>
      submitTrainingSessionReportForUser(TRAINER_USER, cd01Day1Report.id, {
        criterionScores: [
          { code: "A2", groupCode: "A", label: "Sơ đồ sân & ước lượng khoảng cách", score: 3 },
          { code: "A4", groupCode: "A", label: "Hỗ trợ golfer đọc green & line putt", score: 2 },
        ],
        achievedNotes: "Nắm sơ đồ sân tốt",
        improvementNotes: "",
        submit: true,
      })
    ).toThrow(/Điểm chưa đạt/);

    // Submit Day 1 report for CD 01 with structured achieved & improvement notes (no pre/post test needed)
    const day1Submitted = submitTrainingSessionReportForUser(
      TRAINER_USER,
      cd01Day1Report.id,
      {
        criterionScores: [
          { code: "A2", groupCode: "A", label: "Sơ đồ sân & ước lượng khoảng cách", score: 3 },
          { code: "A4", groupCode: "A", label: "Hỗ trợ golfer đọc green & line putt", score: 2 },
        ],
        achievedNotes: "Ước lượng khoảng cách cờ tốt.",
        improvementNotes: "Đọc dốc green ngược sáng còn chậm, cần Trainer hôm sau kèm tiếp hố 6-9.",
        submit: true,
      }
    );
    expect(day1Submitted.report.overallScore).toBe(2.5);
    expect(day1Submitted.report.followUpStatus).toBe("needs_follow_up");
    expect(day1Submitted.report.preTestScore).toBeNull();
    expect(day1Submitted.session.status).toBe("in_progress"); // CD 02 still pending

    // Verify CD 01 appears in Handover Queue for another Trainer, Tổ trưởng T1, CD Master
    const trainerQueue = listTrainingSessionsForUser(TRAINER_USER);
    expect(
      trainerQueue.handoverQueue.some((h) => h.employeeId === "emp-cd-01")
    ).toBe(true);
    expect(
      trainerQueue.latestReportByEmployeeId["emp-cd-01"]?.improvementNotes
    ).toContain("kèm tiếp hố 6-9");

    // Submit Day 1 report for CD 02 with optional Pre/Post Test scores
    const cd02Submitted = submitTrainingSessionReportForUser(
      TRAINER_USER,
      cd02Day1Report.id,
      {
        criterionScores: [
          { code: "A2", groupCode: "A", label: "Sơ đồ sân & ước lượng khoảng cách", score: 4 },
          { code: "A4", groupCode: "A", label: "Hỗ trợ golfer đọc green & line putt", score: 4 },
        ],
        achievedNotes: "Đọc line tự tin và chọn gậy hợp lý.",
        improvementNotes: "",
        preTestScore: 60,
        postTestScore: 88,
        submit: true,
      }
    );
    expect(cd02Submitted.report.overallScore).toBe(4);
    expect(cd02Submitted.report.followUpStatus).toBe("passed");
    expect(cd02Submitted.report.deltaScore).toBe(28);
    expect(cd02Submitted.session.status).toBe("completed");

    // RBAC: Tổ trưởng T1 sees CD 01 (T1) but NOT CD 02 (T2)
    const leaderT1Data = listTrainingSessionsForUser(LEADER_T1);
    expect(
      leaderT1Data.reports.some((r) => r.employeeId === "emp-cd-01")
    ).toBe(true);
    expect(
      leaderT1Data.reports.some((r) => r.employeeId === "emp-cd-02")
    ).toBe(false);

    // RBAC: Caddie CD 01 CAN view own reports (Req #3) and CANNOT see CD 02
    const cd01SelfData = listTrainingSessionsForUser(CD01_USER);
    expect(
      cd01SelfData.reports.some((r) => r.id === cd01Day1Report.id)
    ).toBe(true);
    expect(
      cd01SelfData.reports.some((r) => r.employeeId === "emp-cd-02")
    ).toBe(false);

    // 2. Next day: another session on the SAME course (no new course created, no overwrite!)
    const day2Session = createTrainingSessionForUser(TRAINER_USER, {
      courseId: "crs-m2-golf",
      title: "Kèm tiếp Đọc Green hố 6-9 — Buổi 2",
      sessionDate: "2026-12-23",
      deliveryMethod: "on_field",
      contentItems: [
        { code: "A4", groupCode: "A", label: "Hỗ trợ golfer đọc green & line putt" },
      ],
      employeeIds: ["emp-cd-01"],
    });
    const cd01Day2Report = day2Session.reports[0];
    submitTrainingSessionReportForUser(TRAINER_USER, cd01Day2Report.id, {
      criterionScores: [
        { code: "A4", groupCode: "A", label: "Hỗ trợ golfer đọc green & line putt", score: 4 },
      ],
      achievedNotes: "Đã khắc phục lỗi đọc dốc ngược sáng, phản xạ nhanh và chính xác.",
      improvementNotes: "",
      submit: true,
    });

    // Both Day 1 and Day 2 reports preserved in CD 01 history (no overwrite!), and CD 01 cleared from Handover Queue
    const afterDay2 = listTrainingSessionsForUser(MASTER_USER, {
      employeeId: "emp-cd-01",
    });
    expect(
      afterDay2.reports.some((r) => r.id === cd01Day1Report.id)
    ).toBe(true);
    expect(
      afterDay2.reports.some((r) => r.id === cd01Day2Report.id)
    ).toBe(true);
    expect(
      afterDay2.handoverQueue.some((h) => h.employeeId === "emp-cd-01")
    ).toBe(false);

    // Mid-week add participant to existing session works & re-opens to in_progress
    const expanded = addParticipantsToSessionForUser(
      TRAINER_USER,
      day2Session.id,
      ["emp-cd-03"]
    );
    expect(expanded.totalParticipants).toBe(2);
    expect(expanded.status).toBe("in_progress");

    // Immutable history written for CD 01 (title safely <= 200 chars)
    const cd01Hist = getEmployeeDetailForUser(MASTER_USER, "emp-cd-01")!.history;
    const trHist = cd01Hist.find((h) => h.title.includes("Báo cáo đào tạo:"));
    expect(trHist).toBeDefined();
    expect(trHist!.title.length).toBeLessThanOrEqual(200);

    // SoD: Trainer cannot self-grade their own training report
    const selfSession = createTrainingSessionForUser(MASTER_USER, {
      courseId: "crs-e-coach",
      title: "Huấn luyện nâng cao cho Trainer",
      sessionDate: "2026-12-24",
      employeeIds: ["emp-tr-1"],
    });
    expect(() =>
      submitTrainingSessionReportForUser(TRAINER_USER, selfSession.reports[0].id, {
        criterionScores: selfSession.reports[0].criterionScores.map((c) => ({
          ...c,
          score: 5,
        })),
        achievedNotes: "Tự chấm",
        improvementNotes: "",
        submit: true,
      })
    ).toThrow(/tự chấm/);
  });

  it("persists IDP, Courses, Enrollments, and Onboarding via SupabaseIdpRepository", async () => {
    const { client, tables } = createFakeSupabaseForIdp();
    const repo = new SupabaseIdpRepository(async () => client);

    const goal = await repo.createManualIdpGoalForUser(MASTER_USER, {
      employeeId: "emp-cd-01",
      title: "IDP Supabase Test",
      actionPlan: "Hoàn thành khóa học và kiểm tra thực địa",
      groupCode: "A",
      dueDate: "2026-12-28",
    });
    expect(
      (tables.get("idp_goals") ?? []).some((r) => r.id === goal.id)
    ).toBe(true);
    expect(
      (tables.get("idp_progress_logs") ?? []).some((r) => r.goal_id === goal.id)
    ).toBe(true);

    const course = await repo.createCourseForUser(MASTER_USER, {
      code: "CRS-SUPA-01",
      title: "Khóa đào tạo Supabase đa nhóm",
      competencyGroupCode: "A",
      deliveryMethod: "on_field",
      targetAudiences: ["CD Hạng C", "CD Hạng B"],
      trainingContentItems: [
        { code: "A4", groupCode: "A", label: "Hỗ trợ golfer đọc green & line putt" },
        { code: "B1", groupCode: "B", label: "Chào hỏi & giao tiếp lịch sự, chuyên nghiệp" },
      ],
      durationHours: 3,
      passScore: 75,
    });
    expect(course.description).toContain("A4");
    expect(course.trainingContentItems).toHaveLength(2);
    expect(course.deliveryMethod).toBe("on_field");
    expect(course.targetAudiences).toEqual(["CD Hạng C", "CD Hạng B"]);

    const storedRow = (tables.get("training_courses") ?? []).find(
      (r) => r.id === course.id
    );
    expect(storedRow).toBeTruthy();
    const roundTripped = rowToTrainingCourse(storedRow!);
    expect(roundTripped.trainingContentItems).toEqual(course.trainingContentItems);
    expect(roundTripped.targetAudiences).toEqual(["CD Hạng C", "CD Hạng B"]);
    expect(roundTripped.deliveryMethod).toBe("on_field");

    // Cross-group filter finds course via secondary content item group (B)
    const groupBList = await repo.listCoursesAndEnrollmentsForUser(TRAINER_USER, {
      groupCode: "B",
    });
    expect(groupBList.courses.some((c) => c.id === course.id)).toBe(true);

    const enrRes = await repo.recordCourseEnrollmentForUser(TRAINER_USER, {
      courseId: course.id,
      employeeId: "emp-cd-01",
      preTestScore: 60,
      postTestScore: 90,
    });
    expect(enrRes.enrollment.status).toBe("completed");
    expect(
      (tables.get("course_enrollments") ?? []).some(
        (r) => r.course_id === course.id && r.employee_id === "emp-cd-01"
      )
    ).toBe(true);

    // Persist Training Session + 1-5 Report via SupabaseIdpRepository
    const session = await repo.createTrainingSessionForUser(TRAINER_USER, {
      courseId: course.id,
      title: "Buổi kèm Supabase 1 tuần",
      sessionDate: "2026-12-20",
      endDate: "2026-12-24",
      employeeIds: ["emp-cd-01"],
    });
    const sessRow = (tables.get("training_sessions") ?? []).find(
      (r) => r.id === session.id
    );
    expect(sessRow).toBeTruthy();
    expect(rowToTrainingSession(sessRow!).contentItems).toHaveLength(2);

    const repRes = await repo.submitTrainingSessionReportForUser(
      TRAINER_USER,
      session.reports[0].id,
      {
        criterionScores: [
          { code: "A4", groupCode: "A", label: "Hỗ trợ golfer đọc green & line putt", score: 4 },
          { code: "B1", groupCode: "B", label: "Chào hỏi & giao tiếp lịch sự, chuyên nghiệp", score: 5 },
        ],
        achievedNotes: "Giao tiếp chuyên nghiệp, đọc green tốt.",
        improvementNotes: "",
        submit: true,
      }
    );
    expect(repRes.report.overallScore).toBe(4.5);
    expect(repRes.session.status).toBe("completed");
    const repRow = (tables.get("training_session_reports") ?? []).find(
      (r) => r.id === repRes.report.id
    );
    expect(repRow).toBeTruthy();
    expect(rowToTrainingSessionReport(repRow!).overallScore).toBe(4.5);

    expect((tables.get("audit_logs") ?? []).length).toBeGreaterThan(0);
  });
});
