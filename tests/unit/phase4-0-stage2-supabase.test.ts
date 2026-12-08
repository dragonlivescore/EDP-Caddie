import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { SupabaseAssessmentRepository } from "@/lib/assessments/supabase-repository";
import {
  getActiveRepositoryMode,
  getDataRepository,
} from "@/lib/data/provider";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  attendanceMarkToRow,
  auditLogToRow,
  employeeHistoryEventToRow,
  employeeToRow,
  penaltyRecordToRow,
  penaltySupplementToRow,
  privateDetailsToRow,
  reportingLineToRow,
  rowToAssessmentAssignment,
  rowToAssessmentCycle,
  rowToAttendanceMark,
  rowToEmployee,
  rowToPenaltyRecord,
  rowToPenaltySupplement,
  rowToPrivateDetails,
  rowsToCompetencyFrameworks,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { SessionUser } from "@/types/domain";

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  employeeId: "emp-gom-1",
  mode: "supabase",
};

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Nguyễn Hoài Nam (Caddie Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
  scopedTeamIds: [],
  employeeId: "emp-cm-1",
  mode: "supabase",
};

const LEADER_T1_USER: SessionUser = {
  id: "usr-tl-1",
  email: "totruong1@edpcaddie.vn",
  fullName: "Tổ trưởng Tổ 1",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: ["team-t1"],
  employeeId: "emp-tl-1",
  mode: "supabase",
};

const TRAINER_USER: SessionUser = {
  id: "usr-trainer",
  email: "trainer@edpcaddie.vn",
  fullName: "Caddie Trainer",
  roles: ["caddy_trainer"],
  primaryRole: "caddy_trainer",
  scopedTeamIds: [],
  employeeId: "emp-tr-1",
  mode: "supabase",
};

type TableStore = Map<string, SqlRow[]>;

class FakeQueryBuilder implements SupabaseQueryBuilder<SqlRow> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: SqlRow | SqlRow[] | null = null;
  private conflictCols: string[] = ["id"];
  private filters: Array<(row: SqlRow) => boolean> = [];
  private orderCol: string | null = null;
  private orderAsc = true;
  private limitCount: number | null = null;

  constructor(
    private readonly store: TableStore,
    private readonly table: string
  ) {}

  private getRows(): SqlRow[] {
    if (!this.store.has(this.table)) {
      this.store.set(this.table, []);
    }
    return this.store.get(this.table) as SqlRow[];
  }

  select(_columns?: string): SupabaseQueryBuilder<SqlRow> {
    void _columns;
    return this;
  }

  insert(values: SqlRow | SqlRow[]): SupabaseQueryBuilder<SqlRow> {
    this.op = "insert";
    this.payload = values;
    return this;
  }

  update(values: SqlRow): SupabaseQueryBuilder<SqlRow> {
    this.op = "update";
    this.payload = values;
    return this;
  }

  upsert(
    values: SqlRow | SqlRow[],
    options?: { onConflict?: string }
  ): SupabaseQueryBuilder<SqlRow> {
    this.op = "upsert";
    this.payload = values;
    if (options?.onConflict) {
      this.conflictCols = options.onConflict.split(",").map((s) => s.trim());
    }
    return this;
  }

  delete(): SupabaseQueryBuilder<SqlRow> {
    this.op = "delete";
    return this;
  }

  eq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  neq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => row[column] !== value);
    return this;
  }

  in(column: string, values: unknown[]): SupabaseQueryBuilder<SqlRow> {
    const set = new Set(values);
    this.filters.push((row) => set.has(row[column]));
    return this;
  }

  is(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => (row[column] ?? null) === value);
    return this;
  }

  gte(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => String(row[column] ?? "") >= String(value));
    return this;
  }

  lte(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => String(row[column] ?? "") <= String(value));
    return this;
  }

  order(
    column: string,
    options?: { ascending?: boolean }
  ): SupabaseQueryBuilder<SqlRow> {
    this.orderCol = column;
    this.orderAsc = options?.ascending ?? true;
    return this;
  }

  limit(count: number): SupabaseQueryBuilder<SqlRow> {
    this.limitCount = count;
    return this;
  }

  private execute(): SupabaseQueryResult<SqlRow[]> {
    const rows = this.getRows();

    if (this.op === "insert") {
      const list = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const cloned = list.map((r) => structuredClone(r));
      rows.push(...cloned);
      return { data: cloned, error: null };
    }

    if (this.op === "upsert") {
      const list = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const out: SqlRow[] = [];
      for (const item of list) {
        const cloned = structuredClone(item);
        const idx = rows.findIndex((existing) =>
          this.conflictCols.every((col) => existing[col] === cloned[col])
        );
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...cloned };
          out.push(structuredClone(rows[idx]));
        } else {
          rows.push(cloned);
          out.push(cloned);
        }
      }
      return { data: out, error: null };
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

    if (this.op === "delete") {
      const kept: SqlRow[] = [];
      const deleted: SqlRow[] = [];
      for (const row of rows) {
        if (this.filters.every((fn) => fn(row))) {
          deleted.push(row);
        } else {
          kept.push(row);
        }
      }
      this.store.set(this.table, kept);
      return { data: deleted, error: null };
    }

    let result = rows.filter((row) => this.filters.every((fn) => fn(row)));
    if (this.orderCol) {
      const col = this.orderCol;
      const asc = this.orderAsc;
      result = [...result].sort((a, b) => {
        const av = a[col];
        const bv = b[col];
        if (typeof av === "number" && typeof bv === "number") {
          return asc ? av - bv : bv - av;
        }
        return asc
          ? String(av ?? "").localeCompare(String(bv ?? ""))
          : String(bv ?? "").localeCompare(String(av ?? ""));
      });
    }
    if (this.limitCount !== null) {
      result = result.slice(0, this.limitCount);
    }
    return { data: result.map((r) => structuredClone(r)), error: null };
  }

  then<TResult1 = SupabaseQueryResult<SqlRow[]>, TResult2 = never>(
    onfulfilled?:
      | ((value: SupabaseQueryResult<SqlRow[]>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }

  single(): PromiseLike<SupabaseQueryResult<SqlRow>> {
    const res = this.execute();
    const first = res.data?.[0] ?? null;
    return Promise.resolve({
      data: first,
      error: first ? null : { message: "No rows found" },
    });
  }

  maybeSingle(): PromiseLike<SupabaseQueryResult<SqlRow>> {
    const res = this.execute();
    return Promise.resolve({
      data: res.data?.[0] ?? null,
      error: null,
    });
  }
}

function createSeededFakeSupabaseClient(): {
  client: SupabaseLikeClient;
  tables: TableStore;
} {
  const seed = generateSandboxDatabase();
  const tables: TableStore = new Map();

  tables.set(
    "departments",
    seed.departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description ?? null,
    }))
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
      description: p.description ?? null,
    }))
  );
  tables.set(
    "users",
    seed.users.map((u) => ({
      id: u.id,
      email: u.email,
      full_name: u.fullName,
      is_active: u.isActive,
      last_login_at: u.lastLoginAt,
      created_at: u.createdAt,
    }))
  );
  tables.set(
    "user_roles",
    seed.users.flatMap<SqlRow>((u) =>
      u.roles.flatMap<SqlRow>((role) =>
        role === "caddy_supervisor" && u.scopedTeamIds.length > 0
          ? u.scopedTeamIds.map((teamId) => ({
              user_id: u.id,
              scope_team_id: teamId,
              roles: { code: role },
            }))
          : [{ user_id: u.id, scope_team_id: null, roles: { code: role } }]
      )
    )
  );
  tables.set("employees", seed.employees.map(employeeToRow));
  tables.set(
    "employee_private_details",
    seed.privateDetails.map(privateDetailsToRow)
  );
  tables.set("reporting_lines", seed.reportingLines.map(reportingLineToRow));
  tables.set(
    "employee_history",
    seed.history.map(employeeHistoryEventToRow)
  );
  tables.set("penalty_records", seed.penaltyRecords.map(penaltyRecordToRow));
  tables.set(
    "penalty_supplements",
    seed.penaltyRecords.flatMap((p) => p.supplements.map(penaltySupplementToRow))
  );
  tables.set("attendance_marks", seed.attendanceMarks.map(attendanceMarkToRow));
  tables.set("audit_logs", seed.auditLogs.map(auditLogToRow));

  tables.set(
    "competency_frameworks",
    seed.competencyFrameworks.map((fw) => ({
      id: fw.id,
      code: fw.code,
      name: fw.name,
      version_label: fw.versionLabel,
      description: fw.description,
      is_active: fw.isActive,
      is_locked: fw.isLocked,
      created_by: fw.createdBy,
      created_at: fw.createdAt,
      updated_at: fw.updatedAt,
    }))
  );
  tables.set(
    "competency_groups",
    seed.competencyFrameworks.flatMap((fw) =>
      fw.groups.map((g) => ({
        id: g.id,
        framework_id: fw.id,
        code: g.code,
        name: g.name,
        description: g.description,
        weight_percent: g.weightPercent,
        display_order: g.displayOrder,
        ops_reference_enabled: g.opsReferenceEnabled,
        applicable_team_types: g.applicableTeamTypes ?? [],
      }))
    )
  );
  tables.set(
    "competency_criteria",
    seed.competencyFrameworks.flatMap((fw) =>
      fw.groups.flatMap((g) =>
        g.criteria.map((c) => ({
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
        }))
      )
    )
  );
  tables.set(
    "behavior_indicators",
    seed.competencyFrameworks.flatMap((fw) =>
      fw.groups.flatMap((g) =>
        g.criteria.flatMap((c) =>
          c.behaviorIndicators.map((ind) => ({
            criteria_id: c.id,
            level: ind.level,
            level_label: ind.levelLabel,
            behavior_description: ind.behaviorDescription,
          }))
        )
      )
    )
  );
  tables.set(
    "assessment_cycles",
    seed.assessmentCycles.map(assessmentCycleToRow)
  );
  tables.set(
    "assessment_assignments",
    seed.assessmentAssignments.map(assessmentAssignmentToRow)
  );
  tables.set("assessment_responses", []);
  tables.set("assessment_evidence", []);
  tables.set("calibration_records", []);
  tables.set("assessment_approvals", []);
  tables.set("assessment_appeals", []);
  tables.set("cycle_unlock_logs", []);

  const client: SupabaseLikeClient = {
    from(table: string) {
      return new FakeQueryBuilder(tables, table);
    },
  };

  return { client, tables };
}

describe("Phase 4.0 Chặng 2 — Cầu nối Data Layer sang Supabase", () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  afterEach(() => {
    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }
    if (originalAnon === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnon;
    }
  });

  it("auto-selects Sandbox vs Supabase repositories based on isSupabaseConfigured()", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    expect(getActiveRepositoryMode()).toBe("sandbox");
    expect(getDataRepository().mode).toBe("sandbox");
    expect(getAssessmentRepository().mode).toBe("sandbox");

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-test";

    expect(getActiveRepositoryMode()).toBe("supabase");
    expect(getDataRepository().mode).toBe("supabase");
    expect(getAssessmentRepository().mode).toBe("supabase");
  });

  it("maps SQL rows <-> domain entities cleanly across HR, Ops, and Assessments", () => {
    const seed = generateSandboxDatabase();
    const emp = seed.employees.find((e) => e.cdCode === "01")!;
    expect(rowToEmployee(employeeToRow(emp))).toEqual(emp);

    const pii = seed.privateDetails.find((p) => p.employeeId === emp.id)!;
    expect(rowToPrivateDetails(privateDetailsToRow(pii))).toEqual(pii);

    const penalty = seed.penaltyRecords[0];
    const supMap = new Map(
      penalty.supplements.length > 0
        ? [[penalty.id, penalty.supplements.map((s) => rowToPenaltySupplement(penaltySupplementToRow(s)))]]
        : []
    );
    expect(rowToPenaltyRecord(penaltyRecordToRow(penalty), supMap)).toEqual(
      penalty
    );

    const mark = seed.attendanceMarks[0];
    expect(rowToAttendanceMark(attendanceMarkToRow(mark))).toEqual(mark);

    const cycle = seed.assessmentCycles[0];
    expect(rowToAssessmentCycle(assessmentCycleToRow(cycle))).toEqual(cycle);

    const asg = seed.assessmentAssignments[0];
    expect(rowToAssessmentAssignment(assessmentAssignmentToRow(asg))).toEqual(
      asg
    );

    const fw = seed.competencyFrameworks[0];
    const rebuiltFws = rowsToCompetencyFrameworks({
      frameworks: [
        {
          id: fw.id,
          code: fw.code,
          name: fw.name,
          version_label: fw.versionLabel,
          description: fw.description,
          is_active: fw.isActive,
          is_locked: fw.isLocked,
          created_by: fw.createdBy,
          created_at: fw.createdAt,
          updated_at: fw.updatedAt,
        },
      ],
      groups: fw.groups.map((g) => ({
        id: g.id,
        framework_id: fw.id,
        code: g.code,
        name: g.name,
        description: g.description,
        weight_percent: g.weightPercent,
        display_order: g.displayOrder,
        ops_reference_enabled: g.opsReferenceEnabled,
        applicable_team_types: g.applicableTeamTypes ?? [],
      })),
      criteria: fw.groups.flatMap((g) =>
        g.criteria.map((c) => ({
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
        }))
      ),
      indicators: fw.groups.flatMap((g) =>
        g.criteria.flatMap((c) =>
          c.behaviorIndicators.map((ind) => ({
            criteria_id: c.id,
            level: ind.level,
            level_label: ind.levelLabel,
            behavior_description: ind.behaviorDescription,
          }))
        )
      ),
    });
    expect(rebuiltFws).toHaveLength(1);
    expect(rebuiltFws[0].groups.length).toBe(fw.groups.length);
    expect(rebuiltFws[0].groups[0].criteria[0].behaviorIndicators).toHaveLength(
      5
    );
  });

  it("persists HR, Ops, and Audit mutations via SupabaseDataRepository without touching store.json", async () => {
    const writeSpy = vi.spyOn(fs, "writeFileSync");

    const { client, tables } = createSeededFakeSupabaseClient();
    const repo = new SupabaseDataRepository(async () => client);

    const org = await repo.getOrgMetadata();
    expect(org.teams.length).toBeGreaterThanOrEqual(4);

    const visibleList = await repo.listEmployeesForUser(GOM_USER, {
      onlyCaddies: true,
    });
    expect(visibleList.length).toBeGreaterThanOrEqual(200);

    const created = await repo.createEmployeeForUser(GOM_USER, {
      cdCode: "305",
      fullName: "Phạm Thị Minh Thư",
      hireDate: "2026-12-01",
      teamId: "team-t1",
      positionId: "pos-cd-b",
      contractType: "full_time",
      caddieGrade: "B",
      employmentStatus: "active",
      privateDetails: { phone: "0909305305" },
    });
    expect(created.cdCode).toBe("305");
    expect(
      (tables.get("employees") ?? []).some((r) => r.id === created.id)
    ).toBe(true);
    expect(
      (tables.get("employee_private_details") ?? []).some(
        (r) => r.employee_id === created.id && r.phone === "0909305305"
      )
    ).toBe(true);
    expect(
      (tables.get("employee_history") ?? []).some(
        (r) => r.employee_id === created.id && r.event_type === "hire"
      )
    ).toBe(true);

    const updated = await repo.updateEmployeeForUser(
      GOM_USER,
      created.id,
      { caddieGrade: "A", teamId: "team-t2" },
      "Điều chuyển & thăng hạng"
    );
    expect(updated.caddieGrade).toBe("A");
    expect(updated.teamCode).toBe("T2");
    expect(
      (tables.get("employees") ?? []).find((r) => r.id === created.id)
        ?.caddie_grade
    ).toBe("A");

    const penalty = await repo.recordPenaltyForUser(GOM_USER, {
      employeeId: created.id,
      incidentDate: "2026-12-05",
      violationContent: "Đi muộn tập trung đầu ca",
      penaltyMode: "days",
      penaltyDays: 1,
    });
    expect(
      (tables.get("penalty_records") ?? []).some((r) => r.id === penalty.id)
    ).toBe(true);

    const supplemented = await repo.addPenaltySupplementForUser(
      GOM_USER,
      penalty.id,
      {
        supplementMode: "days",
        additionalPenaltyDays: 0.5,
        reason: "Bổ sung theo biên bản kiểm tra thực địa",
      }
    );
    expect(supplemented.effectivePenaltyDays).toBe(1.5);
    expect(
      (tables.get("penalty_supplements") ?? []).some(
        (r) => r.penalty_id === penalty.id
      )
    ).toBe(true);

    const mark = await repo.recordAttendanceMarkForUser(GOM_USER, {
      employeeId: created.id,
      markType: "leave",
      markDate: "2026-12-06",
      note: "Nghỉ việc riêng",
    });
    expect(
      (tables.get("attendance_marks") ?? []).some((r) => r.id === mark.id)
    ).toBe(true);

    await repo.voidOpsRecordForUser(GOM_USER, {
      kind: "penalty",
      recordId: penalty.id,
      reason: "Nhập nhầm nhân sự",
    });
    expect(
      (tables.get("penalty_records") ?? []).find((r) => r.id === penalty.id)
        ?.is_voided
    ).toBe(true);

    const opsStats = await repo.getOpsStatisticsForUser(GOM_USER, {
      month: "2026-12",
      employeeId: created.id,
    });
    expect(opsStats.totals.penaltyCount).toBe(0);
    expect(opsStats.totals.leaveCount).toBe(1);

    const audits = await repo.listAuditLogsForUser(GOM_USER, { limit: 20 });
    expect(audits.some((a) => a.action === "VOID_PENALTY")).toBe(true);

    await expect(repo.resetSandboxDatabase(GOM_USER)).rejects.toThrow(
      /Local Sandbox/
    );

    expect(writeSpy).not.toHaveBeenCalled();
    writeSpy.mockRestore();
  });

  it("persists Assessment cycles, evaluations, milestones, and approvals via SupabaseAssessmentRepository", async () => {
    const { client, tables } = createSeededFakeSupabaseClient();
    const repo = new SupabaseAssessmentRepository(async () => client);

    const frameworks = await repo.listFrameworksForUser(GOM_USER);
    expect(frameworks.length).toBeGreaterThanOrEqual(1);
    const activeFw = frameworks[0];

    const createdCycle = await repo.createCycleForUser(MASTER_USER, {
      code: "SUPA_2026_Q4",
      name: "Kỳ đánh giá Supabase Q4",
      cycleType: "periodic",
      periodType: "quarterly",
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      frameworkId: activeFw.id,
      initialStatus: "manager_review",
      employeeIds: ["emp-cd-01"],
    });
    expect(
      (tables.get("assessment_cycles") ?? []).some(
        (r) => r.id === createdCycle.id
      )
    ).toBe(true);

    const assignments = await repo.listAssignmentsForCycle(
      MASTER_USER,
      createdCycle.id
    );
    expect(assignments).toHaveLength(1);
    const asgId = assignments[0].id;

    const detailBefore = await repo.getAssignmentDetailForUser(
      LEADER_T1_USER,
      asgId
    );
    const responses = detailBefore.framework.groups.flatMap((g) =>
      g.criteria.map((c) => ({
        criteriaId: c.id,
        score: 4 as const,
        isNa: false,
        comment: "Đạt chuẩn nghiệp vụ tốt",
      }))
    );

    const saved = await repo.saveAssignmentEvaluationForUser(
      LEADER_T1_USER,
      asgId,
      {
        responderType: "manager",
        responses,
        submit: true,
      }
    );
    expect(saved.assignment.status).toBe("manager_submitted");
    expect((tables.get("assessment_responses") ?? []).length).toBeGreaterThan(0);

    const publishedCycle = await repo.updateCycleStatusForUser(
      GOM_USER,
      createdCycle.id,
      "published",
      "GOM phê duyệt công bố"
    );
    expect(publishedCycle.status).toBe("published");
    expect(
      (tables.get("assessment_approvals") ?? []).some(
        (r) => r.cycle_id === createdCycle.id && r.approval_step === "gom_final_approve"
      )
    ).toBe(true);

    // New Caddie Onboarding cycle + milestone unlock persistence
    const onboardingCycle = await repo.createCycleForUser(TRAINER_USER, {
      code: "ONBOARD_SUPA_01",
      name: "Đánh giá CD Mới Supabase",
      cycleType: "new_caddie_onboarding",
      periodType: "quarterly",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      frameworkId: activeFw.id,
      initialStatus: "manager_review",
      employeeIds: ["emp-cd-01"],
    });
    const onboardAsg = (
      await repo.listAssignmentsForCycle(TRAINER_USER, onboardingCycle.id)
    )[0];
    const unlocked = await repo.updateAssignmentMilestonesForUser(
      TRAINER_USER,
      onboardAsg.id,
      {
        unlockedMilestones: ["M1_ORIENTATION", "M2_GOLF_BASICS"],
        note: "Hoàn thành học phần golf cơ bản",
      }
    );
    expect(unlocked.assignment.unlockedMilestones).toEqual([
      "M1_ORIENTATION",
      "M2_GOLF_BASICS",
    ]);
    expect(
      (tables.get("assessment_assignments") ?? []).find(
        (r) => r.id === onboardAsg.id
      )?.unlocked_milestones
    ).toEqual(["M1_ORIENTATION", "M2_GOLF_BASICS"]);
  });
});
