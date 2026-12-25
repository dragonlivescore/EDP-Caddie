import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import {
  acknowledgeOrAppealAssignmentForUser,
  calibrateAssignmentForUser,
  createCycleForUser,
  resolveAppealForUser,
  updateCycleStatusForUser,
} from "@/lib/assessments/repository";
import { SupabaseAssessmentRepository } from "@/lib/assessments/supabase-repository";
import {
  addPenaltySupplementForUser,
  listEmployeesForUser,
  loadSandboxDb,
  recordAttendanceMarkForUser,
  recordPenaltyForUser,
  resetSandboxDatabase,
} from "@/lib/data/repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  employeeToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { recordCourseEnrollmentForUser } from "@/lib/idp/repository";
import { renderSimplePdfBuffer } from "@/lib/reports/simple-pdf";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import { getTodayIsoLocal } from "@/lib/utils";
import type { SessionUser } from "@/types/domain";

const ADMIN_USER: SessionUser = {
  id: "usr-admin",
  email: "admin@edpcaddie.vn",
  fullName: "Hoàng Phi Hùng",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: null,
  mode: "sandbox",
};

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: "emp-gom-1",
  mode: "sandbox",
};

const TRAINER_USER: SessionUser = {
  id: "usr-trainer",
  email: "trainer@edpcaddie.vn",
  fullName: "Caddie Trainer",
  roles: ["caddy_trainer"],
  primaryRole: "caddy_trainer",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: "emp-tr-1",
  mode: "sandbox",
};

const CD01_USER: SessionUser = {
  id: "usr-cd-01",
  email: "cd01@dgl.vn",
  fullName: "CD 01",
  roles: ["caddy_employee"],
  primaryRole: "caddy_employee",
  scopedTeamIds: ["team-t1"],
  primaryTeamId: "team-t1",
  employeeId: "emp-cd-01",
  cdCode: "01",
  mode: "sandbox",
};

describe("Đợt P2 — Tối ưu Assessment Supabase, Feature Flag API, Ops/SoD & PDF", () => {
  const prevEdpFlag = process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES;

  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  afterEach(() => {
    if (prevEdpFlag === undefined) {
      delete process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES;
    } else {
      process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES = prevEdpFlag;
    }
  });

  it("P2-Assessment-Egress: listMyAssessments & getActiveCycleDashboardSnippet skip heavy response/ops/idp tables", async () => {
    const queriedTables: string[] = [];
    const seed = generateSandboxDatabase();
    const tables = new Map<string, SqlRow[]>();
    tables.set("departments", seed.departments.map((d) => ({ id: d.id, code: d.code, name: d.name })));
    tables.set("teams", seed.teams.map((t) => ({ id: t.id, department_id: t.departmentId, code: t.code, name: t.name, team_type: t.teamType, lead_employee_id: t.leadEmployeeId })));
    tables.set("positions", seed.positions.map((p) => ({ id: p.id, code: p.code, name: p.name, track: p.track, level_order: p.levelOrder, is_key_succession_role: p.isKeySuccessionRole, is_in_career_path: p.isInCareerPath })));
    tables.set("employees", seed.employees.map(employeeToRow));
    tables.set("assessment_cycles", seed.assessmentCycles.map(assessmentCycleToRow));
    tables.set("assessment_assignments", seed.assessmentAssignments.map(assessmentAssignmentToRow));

    class TrackingBuilder implements SupabaseQueryBuilder<SqlRow> {
      private filters: Array<(row: SqlRow) => boolean> = [];
      constructor(private readonly table: string) {}
      select() { return this; }
      insert() { return this; }
      update() { return this; }
      upsert() { return this; }
      delete() { return this; }
      eq(col: string, val: unknown) { this.filters.push((r) => r[col] === val); return this; }
      neq(col: string, val: unknown) { this.filters.push((r) => r[col] !== val); return this; }
      in(col: string, vals: unknown[]) { this.filters.push((r) => vals.includes(r[col])); return this; }
      is(col: string, val: unknown) { this.filters.push((r) => (r[col] ?? null) === val); return this; }
      gte() { return this; }
      lte() { return this; }
      order() { return this; }
      limit() { return this; }
      private exec(): SupabaseQueryResult<SqlRow[]> {
        queriedTables.push(this.table);
        const rows = (tables.get(this.table) ?? []).filter((r) =>
          this.filters.every((fn) => fn(r))
        );
        return { data: rows, error: null };
      }
      then<T1 = SupabaseQueryResult<SqlRow[]>, T2 = never>(
        onf?: ((v: SupabaseQueryResult<SqlRow[]>) => T1 | PromiseLike<T1>) | null,
        onr?: ((reason: unknown) => T2 | PromiseLike<T2>) | null
      ): PromiseLike<T1 | T2> {
        return Promise.resolve(this.exec()).then(onf, onr);
      }
      single() { const r = this.exec(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); }
      maybeSingle() { const r = this.exec(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); }
    }

    const client: SupabaseLikeClient = {
      from: (table: string) => new TrackingBuilder(table),
    };
    const repo = new SupabaseAssessmentRepository(async () => client);

    const mine = await repo.listMyAssessmentsForUser(CD01_USER);
    expect(Array.isArray(mine)).toBe(true);
    expect(queriedTables).not.toContain("assessment_responses");
    expect(queriedTables).not.toContain("penalty_records");
    expect(queriedTables).not.toContain("idp_goals");

    queriedTables.length = 0;
    const snippet = await repo.getActiveCycleDashboardSnippet(GOM_USER);
    expect(snippet).toHaveProperty("cycle");
    expect(queriedTables).not.toContain("assessment_responses");
    expect(queriedTables).not.toContain("competency_frameworks");
    expect(queriedTables).not.toContain("penalty_records");
  });

  it("P2-FeatureFlag: middleware blocks EDP API routes with 404 when NEXT_PUBLIC_ENABLE_EDP_MODULES=false", async () => {
    process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES = "false";
    const req = new NextRequest("https://caddie.dragonlivescore.com/api/assessments/cycles", {
      method: "GET",
    });
    const res = await middleware(req);
    expect(res.status).toBe(404);

    process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES = "true";
    const allowedRes = await middleware(req);
    expect(allowedRes.status).not.toBe(404);
  });

  it("P2-Ops & SoD: quickOps counts supplements accurately, ignores caddie_change in shiftSwapCount, and blocks self-enrollment grading", () => {
    const today = getTodayIsoLocal();
    const beforeCd01 = listEmployeesForUser(GOM_USER).find((e) => e.id === "emp-cd-01")!;
    const beforePenaltyDays = beforeCd01.currentMonthOps?.totalPenaltyDays ?? 0;
    const beforeSwapCount = beforeCd01.currentMonthOps?.shiftSwapCount ?? 0;

    const pen = recordPenaltyForUser(GOM_USER, {
      employeeId: "emp-cd-01",
      incidentDate: today,
      violationContent: "Lỗi tác phong sân",
      penaltyMode: "days",
      penaltyDays: 1,
    });
    addPenaltySupplementForUser(GOM_USER, pen.id, {
      supplementMode: "days",
      additionalPenaltyDays: 2,
      reason: "Bổ sung sau họp tổ",
    });
    recordAttendanceMarkForUser(GOM_USER, {
      employeeId: "emp-cd-01",
      markType: "caddie_change_guest",
      markDate: today,
      note: "Khách đổi caddie",
    });

    const employees = listEmployeesForUser(GOM_USER);
    const cd01 = employees.find((e) => e.id === "emp-cd-01")!;
    expect(cd01.currentMonthOps?.totalPenaltyDays).toBeCloseTo(beforePenaltyDays + 3, 1);
    expect(cd01.currentMonthOps?.shiftSwapCount).toBe(beforeSwapCount);

    // Self-SoD on training course enrollment
    const course = loadSandboxDb().trainingCourses[0]!;
    expect(() =>
      recordCourseEnrollmentForUser(TRAINER_USER, {
        courseId: course.id,
        employeeId: TRAINER_USER.employeeId!,
        postTestScore: 100,
        status: "completed",
      })
    ).toThrow(/FORBIDDEN/);
  });

  it("P2-Assessments & PDF: blocks calibration on published cycle, enforces appeal assignment match & single resolution, and avoids PDF double-escaping", () => {
    const db = loadSandboxDb();
    const activeFw = db.competencyFrameworks.find((f) => f.isActive)!;
    const cycle = createCycleForUser(GOM_USER, {
      code: "P2-PUB-2026",
      name: "Kỳ P2",
      periodType: "quarterly",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      selfReviewDeadline: "2026-12-10",
      managerReviewDeadline: "2026-12-20",
      frameworkId: activeFw.id,
      employeeIds: ["emp-cd-01"],
    });
    const asg = loadSandboxDb().assessmentAssignments.find(
      (a) => a.cycleId === cycle.id && a.employeeId === "emp-cd-01"
    )!;
    updateCycleStatusForUser(GOM_USER, cycle.id, "published");

    // Calibration blocked on published cycle
    expect(() =>
      calibrateAssignmentForUser(GOM_USER, asg.id, {
        calibratedScore: 4.5,
        rationale: "Lý do hiệu chỉnh sau khi đã công bố cần bị chặn",
      })
    ).toThrow(/công bố/);

    // Appeal checks expectedAssignmentId and prevents double resolution
    const appealed = acknowledgeOrAppealAssignmentForUser(CD01_USER, asg.id, {
      action: "appeal",
      reason: "Đề nghị xem xét lại điểm nhóm kỹ năng phục vụ khách",
    });
    const appealId = appealed.appeals[0]!.id;

    expect(() =>
      resolveAppealForUser(GOM_USER, appealId, {
        decision: "rejected",
        resolutionNote: "Giữ nguyên kết quả chấm điểm của hội đồng",
        expectedAssignmentId: "wrong-assignment-id",
      })
    ).toThrow(/NOT_FOUND/);

    resolveAppealForUser(GOM_USER, appealId, {
      decision: "rejected",
      resolutionNote: "Giữ nguyên kết quả chấm điểm của hội đồng",
      expectedAssignmentId: asg.id,
    });

    expect(() =>
      resolveAppealForUser(GOM_USER, appealId, {
        decision: "accepted",
        resolutionNote: "Thử xử lý lại khiếu nại đã chốt trước đó",
        expectedAssignmentId: asg.id,
      })
    ).toThrow(/đã được xử lý/);

    // PDF single-escaping check: "(15%)" should appear as "\(15%\)" and NEVER "\\(15%\\)"
    const pdfText = renderSimplePdfBuffer("Bao cao (2026)", "Ty le (15%)", [
      { heading: "Muc (A)", lines: ["Ghi chu (15%) & test"] },
    ]).toString("latin1");
    expect(pdfText).toContain("\\(15%\\)");
    expect(pdfText).not.toContain("\\\\\\(15%\\\\\\)");
  });
});
