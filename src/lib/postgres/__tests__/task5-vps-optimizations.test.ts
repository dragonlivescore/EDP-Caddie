import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return {
    ...actual,
    requireActiveApiSession: vi.fn(),
  };
});

vi.mock("@/lib/postgres/query-client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/postgres/query-client")>();
  return {
    ...actual,
    getPostgresQueryClient: vi.fn(),
  };
});

import { POST as resetDemoPost } from "@/app/api/admin/reset-demo/route";
import { GET as searchGet } from "@/app/api/search/route";
import { SupabaseAssessmentRepository } from "@/lib/assessments/supabase-repository";
import { requireActiveApiSession } from "@/lib/auth/session";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAppealToRow,
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  assessmentResponseToRow,
  employeeToRow,
  reportingLineToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import { compareIsoAsc, compareIsoDesc } from "@/lib/utils";
import type {
  CompetencyFramework,
  SessionUser,
} from "@/types/domain";

const ORIGINAL_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
};

function restoreEnv() {
  for (const [key, val] of Object.entries(ORIGINAL_ENV)) {
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
}

interface QueryLogEntry {
  table: string;
  op: "select" | "insert" | "update" | "upsert" | "delete";
  eqFilters: Array<{ column: string; value: unknown }>;
  inFilters: Array<{ column: string; values: unknown[] }>;
  payload: SqlRow | SqlRow[] | null;
}

class TrackingQueryBuilder implements SupabaseQueryBuilder<SqlRow> {
  private op: QueryLogEntry["op"] = "select";
  private payload: SqlRow | SqlRow[] | null = null;
  private conflictCols: string[] = ["id"];
  private eqFilters: Array<{ column: string; value: unknown }> = [];
  private inFilters: Array<{ column: string; values: unknown[] }> = [];
  private filters: Array<(row: SqlRow) => boolean> = [];
  private orderCol: string | null = null;
  private orderAsc = true;
  private limitCount: number | null = null;
  private rangeBounds: [number, number] | null = null;
  private executed = false;

  constructor(
    private readonly store: Map<string, SqlRow[]>,
    private readonly table: string,
    private readonly log: QueryLogEntry[]
  ) {}

  private getRows(): SqlRow[] {
    if (!this.store.has(this.table)) this.store.set(this.table, []);
    return this.store.get(this.table)!;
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
    this.eqFilters.push({ column, value });
    this.filters.push((row) => row[column] === value);
    return this;
  }

  neq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => row[column] !== value);
    return this;
  }

  ilike(column: string, pattern: string): SupabaseQueryBuilder<SqlRow> {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*");
    const re = new RegExp(`^${escaped}$`, "i");
    this.filters.push((row) => re.test(String(row[column] ?? "")));
    return this;
  }

  in(column: string, values: unknown[]): SupabaseQueryBuilder<SqlRow> {
    this.inFilters.push({ column, values });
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

  range(from: number, to: number): SupabaseQueryBuilder<SqlRow> {
    this.rangeBounds = [from, to];
    return this;
  }

  private run(): SupabaseQueryResult<SqlRow[]> {
    if (!this.executed) {
      this.executed = true;
      this.log.push({
        table: this.table,
        op: this.op,
        eqFilters: [...this.eqFilters],
        inFilters: [...this.inFilters],
        payload: this.payload,
      });
    }
    const rows = this.getRows();
    const matches = (r: SqlRow) => this.filters.every((fn) => fn(r));

    if (this.op === "select") {
      let out = rows.filter(matches).map((r) => ({ ...r }));
      if (this.orderCol) {
        const col = this.orderCol;
        const asc = this.orderAsc;
        out.sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          return asc ? (av > bv ? 1 : av < bv ? -1 : 0) : bv > av ? 1 : bv < av ? -1 : 0;
        });
      }
      if (this.rangeBounds) {
        out = out.slice(this.rangeBounds[0], this.rangeBounds[1] + 1);
      } else if (this.limitCount !== null) {
        out = out.slice(0, this.limitCount);
      }
      return { data: out, error: null };
    }

    if (this.op === "insert") {
      const items = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const inserted = items.map((item) => ({ ...item }));
      rows.push(...inserted);
      return { data: inserted, error: null };
    }

    if (this.op === "update") {
      const updated: SqlRow[] = [];
      for (let i = 0; i < rows.length; i += 1) {
        if (matches(rows[i])) {
          rows[i] = { ...rows[i], ...(this.payload as SqlRow) };
          updated.push({ ...rows[i] });
        }
      }
      return { data: updated, error: null };
    }

    if (this.op === "upsert") {
      const items = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const out: SqlRow[] = [];
      for (const item of items) {
        const idx = rows.findIndex((existing) =>
          this.conflictCols.every((c) => existing[c] === item[c])
        );
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...item };
          out.push({ ...rows[idx] });
        } else {
          rows.push({ ...item });
          out.push({ ...item });
        }
      }
      return { data: out, error: null };
    }

    const kept = rows.filter((r) => !matches(r));
    this.store.set(this.table, kept);
    return { data: [], error: null };
  }

  async single(): Promise<SupabaseQueryResult<SqlRow>> {
    const res = this.run();
    const list = res.data ?? [];
    if (list.length !== 1) {
      return { data: null, error: { message: "Expected 1 row", code: "PGRST116" } };
    }
    return { data: list[0], error: null };
  }

  async maybeSingle(): Promise<SupabaseQueryResult<SqlRow>> {
    const res = this.run();
    const list = res.data ?? [];
    if (list.length === 0) return { data: null, error: null };
    if (list.length > 1) {
      return { data: null, error: { message: "Multiple rows", code: "PGRST116" } };
    }
    return { data: list[0], error: null };
  }

  then<TResult1 = SupabaseQueryResult<SqlRow[]>, TResult2 = never>(
    onfulfilled?:
      | ((value: SupabaseQueryResult<SqlRow[]>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

function frameworkToTables(store: Map<string, SqlRow[]>, fw: CompetencyFramework) {
  const push = (t: string, row: SqlRow) => {
    if (!store.has(t)) store.set(t, []);
    store.get(t)!.push(row);
  };
  push("competency_frameworks", {
    id: fw.id,
    code: fw.code,
    name: fw.name,
    version_label: fw.versionLabel,
    description: fw.description,
    framework_scope: fw.frameworkScope ?? "periodic",
    scoring_mode: fw.scoringMode ?? "criteria_average",
    is_active: fw.isActive,
    is_locked: fw.isLocked,
    created_by: fw.createdBy,
    created_at: fw.createdAt,
    updated_at: fw.updatedAt,
  });
  for (const g of fw.groups) {
    push("competency_groups", {
      id: g.id,
      framework_id: fw.id,
      code: g.code,
      name: g.name,
      weight_percent: g.weightPercent,
      display_order: g.displayOrder,
      description: g.description ?? "",
      ops_reference_enabled: g.opsReferenceEnabled,
      is_bonus: Boolean(g.isBonus),
      is_active: g.isActive ?? true,
      applicable_team_types: g.applicableTeamTypes ?? null,
    });
    for (const c of g.criteria) {
      push("competency_criteria", {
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
      });
      for (const ind of c.behaviorIndicators) {
        push("behavior_indicators", {
          id: `${c.id}-ind-${ind.level}`,
          criteria_id: c.id,
          level: ind.level,
          level_label: ind.levelLabel,
          behavior_description: ind.behaviorDescription,
        });
      }
    }
  }
}

function buildSeededStore() {
  const db = generateSandboxDatabase();
  const store = new Map<string, SqlRow[]>();
  const log: QueryLogEntry[] = [];

  store.set(
    "departments",
    db.departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description ?? null,
    }))
  );
  store.set(
    "teams",
    db.teams.map((t) => ({
      id: t.id,
      department_id: t.departmentId,
      code: t.code,
      name: t.name,
      team_type: t.teamType,
      lead_employee_id: t.leadEmployeeId,
    }))
  );
  store.set(
    "positions",
    db.positions.map((p) => ({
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
  store.set("employees", db.employees.map(employeeToRow));
  store.set(
    "employee_private_details",
    db.privateDetails.map((p) => ({
      employee_id: p.employeeId,
      date_of_birth: p.dateOfBirth,
      gender: p.gender,
      phone: p.phone,
      personal_email: p.personalEmail,
      national_id_masked: p.nationalIdMasked,
      address: p.address,
      emergency_contact_name: p.emergencyContactName,
      emergency_contact_phone: p.emergencyContactPhone,
      admin_notes: p.adminNotes,
      updated_by: p.updatedBy,
      updated_at: p.updatedAt,
    }))
  );
  store.set("reporting_lines", db.reportingLines.map(reportingLineToRow));
  store.set("employee_history", []);
  store.set("penalty_records", []);
  store.set("penalty_supplements", []);
  store.set("attendance_marks", []);
  store.set("alert_thresholds", [
    {
      id: "default",
      penalty_count_per_month: db.alertThresholds.penaltyCountPerMonth,
      penalty_days_per_month: db.alertThresholds.penaltyDaysPerMonth,
      leave_count_per_month: db.alertThresholds.leaveCountPerMonth,
      shift_swap_count_per_month: db.alertThresholds.shiftSwapCountPerMonth,
    },
  ]);
  store.set(
    "users",
    db.users.map((u) => ({
      id: u.id,
      full_name: u.fullName,
      email: u.email,
      is_active: u.isActive,
    }))
  );
  store.set("audit_logs", []);
  store.set("competency_frameworks", []);
  store.set("competency_groups", []);
  store.set("competency_criteria", []);
  store.set("behavior_indicators", []);
  store.set("assessment_cycles", db.assessmentCycles.map(assessmentCycleToRow));
  store.set(
    "assessment_assignments",
    db.assessmentAssignments.map(assessmentAssignmentToRow)
  );
  store.set(
    "assessment_responses",
    db.assessmentResponses.map(assessmentResponseToRow)
  );
  store.set("assessment_evidence", []);
  store.set("calibration_records", []);
  store.set("assessment_appeals", db.assessmentAppeals.map(assessmentAppealToRow));

  for (const fw of db.competencyFrameworks) {
    frameworkToTables(store, fw);
  }

  const client: SupabaseLikeClient = {
    from: (table: string) => new TrackingQueryBuilder(store, table, log),
  };

  return { db, store, log, client };
}

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "GOM Test",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  employeeId: "emp-gom-test",
  mode: "postgres",
};

const SYS_ADMIN_USER: SessionUser = {
  id: "usr-admin",
  email: "admin@edpcaddie.vn",
  fullName: "Admin Test",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  employeeId: null,
  mode: "postgres",
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  restoreEnv();
});

describe("Task 5 ISO sort helpers", () => {
  it("compares ISO dates and timestamps in ascending and descending order", () => {
    const dates = ["2026-03-01", "2026-12-31", "2026-01-15", "2026-03-01"];
    expect([...dates].sort(compareIsoAsc)).toEqual([
      "2026-01-15",
      "2026-03-01",
      "2026-03-01",
      "2026-12-31",
    ]);
    expect([...dates].sort(compareIsoDesc)).toEqual([
      "2026-12-31",
      "2026-03-01",
      "2026-03-01",
      "2026-01-15",
    ]);
  });
});

describe("Task 5 P1-1 scoped snapshots in SupabaseAssessmentRepository", () => {
  it("scopes saveAssignmentEvaluationForUser on a monthly cycle without loading IDP/training or full responses", async () => {
    const { db, store, log, client } = buildSeededStore();
    const repo = new SupabaseAssessmentRepository(() => Promise.resolve(client), "postgres");

    const monthlyFw = db.competencyFrameworks.find(
      (f) => f.frameworkScope === "monthly" || f.scoringMode === "group_direct"
    );
    expect(monthlyFw).toBeDefined();
    const coreGroups = monthlyFw!.groups.filter((g) => !g.isBonus);
    const emp = db.employees.find((e) => e.cdCode !== null)!;

    store.get("assessment_cycles")!.push({
      id: "cyc-m-test",
      code: "M-2026-12",
      name: "Tháng 12/2026",
      cycle_type: "monthly",
      period_type: "monthly",
      period_key: "2026-12",
      framework_id: monthlyFw!.id,
      status: "manager_review",
      start_date: "2026-12-01",
      end_date: "2026-12-31",
      self_review_deadline: null,
      manager_review_deadline: null,
      is_locked: false,
      created_by: GOM_USER.id,
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    });
    store.get("assessment_assignments")!.push({
      id: "asg-m-test",
      cycle_id: "cyc-m-test",
      employee_id: emp.id,
      evaluator_employee_id: null,
      trainer_employee_id: null,
      evaluator_role_type: "caddy_master",
      status: "not_started",
      self_total_score: null,
      manager_total_score: null,
      calibrated_total_score: null,
      final_total_score: null,
      group_scores_json: [],
      ops_snapshot_json: null,
      unlocked_milestones: [],
      milestone_history_json: [],
      bonus_awarded: false,
      bonus_note: null,
      general_comment: null,
      revision_note: null,
      self_submitted_at: null,
      manager_submitted_at: null,
      acknowledged_at: null,
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    });

    const detail = await repo.saveAssignmentEvaluationForUser(GOM_USER, "asg-m-test", {
      responderType: "manager",
      responses: coreGroups.map((g) => ({
        criteriaId: g.criteria[0].id,
        score: 4,
        isNa: false,
        comment: "",
      })),
      submit: true,
    });

    expect(detail.assignment.status).toBe("manager_submitted");
    expect(detail.assignment.managerTotalScore).toBe(4);
    expect(log.some((q) => q.table === "training_courses")).toBe(false);
    expect(log.some((q) => q.table === "idp_goals")).toBe(false);
    const respSelect = log.find(
      (q) => q.table === "assessment_responses" && q.op === "select"
    );
    expect(respSelect?.eqFilters).toContainEqual({
      column: "assignment_id",
      value: "asg-m-test",
    });
    const penSelect = log.find(
      (q) => q.table === "penalty_records" && q.op === "select"
    );
    expect(penSelect?.eqFilters).toContainEqual({
      column: "employee_id",
      value: emp.id,
    });
  });

  it("preserves publicSkillRating for an older monthly cycle appeal and updates it for the latest cycle", async () => {
    const { db, store, client } = buildSeededStore();
    const repo = new SupabaseAssessmentRepository(() => Promise.resolve(client), "postgres");
    const monthlyFw = db.competencyFrameworks.find(
      (f) => f.frameworkScope === "monthly" || f.scoringMode === "group_direct"
    )!;
    const emp = db.employees.find((e) => e.cdCode !== null)!;
    const empRow = store.get("employees")!.find((r) => r.id === emp.id)!;
    empRow.public_skill_rating = 3.5;
    empRow.public_skill_stars = 4;

    store.get("assessment_cycles")!.push(
      {
        id: "cyc-m-old",
        code: "M-2026-10",
        name: "Tháng 10/2026",
        cycle_type: "monthly",
        period_type: "monthly",
        period_key: "2026-10",
        framework_id: monthlyFw.id,
        status: "published",
        start_date: "2026-10-01",
        end_date: "2026-10-31",
        is_locked: false,
        created_by: GOM_USER.id,
        created_at: "2026-10-01T00:00:00.000Z",
        updated_at: "2026-10-31T00:00:00.000Z",
      },
      {
        id: "cyc-m-new",
        code: "M-2026-11",
        name: "Tháng 11/2026",
        cycle_type: "monthly",
        period_type: "monthly",
        period_key: "2026-11",
        framework_id: monthlyFw.id,
        status: "published",
        start_date: "2026-11-01",
        end_date: "2026-11-30",
        is_locked: false,
        created_by: GOM_USER.id,
        created_at: "2026-11-01T00:00:00.000Z",
        updated_at: "2026-11-30T00:00:00.000Z",
      }
    );
    const baseAsg = {
      employee_id: emp.id,
      evaluator_employee_id: null,
      trainer_employee_id: null,
      evaluator_role_type: "caddy_master",
      status: "appealed",
      self_total_score: null,
      manager_total_score: 3.5,
      calibrated_total_score: null,
      final_total_score: 3.5,
      group_scores_json: [],
      ops_snapshot_json: null,
      unlocked_milestones: [],
      milestone_history_json: [],
      bonus_awarded: false,
      bonus_note: null,
      general_comment: null,
      revision_note: null,
      created_at: "2026-10-01T00:00:00.000Z",
      updated_at: "2026-10-01T00:00:00.000Z",
    };
    store.get("assessment_assignments")!.push(
      { ...baseAsg, id: "asg-old", cycle_id: "cyc-m-old" },
      { ...baseAsg, id: "asg-new", cycle_id: "cyc-m-new" }
    );
    store.get("assessment_appeals")!.push(
      {
        id: "app-old",
        assignment_id: "asg-old",
        employee_id: emp.id,
        reason: "Đề nghị xem lại điểm tháng 10",
        status: "pending",
        resolution_note: null,
        resolved_by: null,
        resolved_by_name: null,
        resolved_at: null,
        created_at: "2026-10-31T00:00:00.000Z",
      },
      {
        id: "app-new",
        assignment_id: "asg-new",
        employee_id: emp.id,
        reason: "Đề nghị xem lại điểm tháng 11",
        status: "pending",
        resolution_note: null,
        resolved_by: null,
        resolved_by_name: null,
        resolved_at: null,
        created_at: "2026-11-30T00:00:00.000Z",
      }
    );

    await repo.resolveAppealForUser(GOM_USER, "app-old", {
      decision: "accepted",
      resolutionNote: "Điều chỉnh điểm kỳ tháng 10 đã xác nhận",
      adjustedFinalScore: 4.8,
    });
    expect(store.get("employees")!.find((r) => r.id === emp.id)!.public_skill_rating).toBe(3.5);

    await repo.resolveAppealForUser(GOM_USER, "app-new", {
      decision: "accepted",
      resolutionNote: "Điều chỉnh điểm kỳ tháng 11 mới nhất",
      adjustedFinalScore: 4.6,
    });
    expect(store.get("employees")!.find((r) => r.id === emp.id)!.public_skill_rating).toBe(4.6);
  });

  it("loads previous monthly cycle and its distinct framework in carryForwardMonthlyScoresForUser", async () => {
    const { db, store, client } = buildSeededStore();
    const repo = new SupabaseAssessmentRepository(() => Promise.resolve(client), "postgres");
    const baseFw = db.competencyFrameworks.find(
      (f) => f.frameworkScope === "monthly" || f.scoringMode === "group_direct"
    )!;
    const targetFw: CompetencyFramework = {
      ...structuredClone(baseFw),
      id: "fw-monthly-v2",
      code: "MONTHLY_V2",
      versionLabel: "v2.0",
      groups: baseFw.groups.map((g) => ({
        ...g,
        id: `${g.id}-v2`,
        frameworkId: "fw-monthly-v2",
        criteria: g.criteria.map((c) => ({
          ...c,
          id: `${c.id}-v2`,
          groupId: `${g.id}-v2`,
        })),
      })),
    };
    frameworkToTables(store, targetFw);

    const emp = db.employees.find((e) => e.cdCode !== null)!;
    const coreGroups = baseFw.groups.filter((g) => !g.isBonus);

    store.get("assessment_cycles")!.push(
      {
        id: "cyc-prev",
        code: "M-2026-10",
        name: "Tháng 10/2026",
        cycle_type: "monthly",
        period_type: "monthly",
        period_key: "2026-10",
        framework_id: baseFw.id,
        status: "published",
        start_date: "2026-10-01",
        end_date: "2026-10-31",
        is_locked: false,
        created_by: GOM_USER.id,
        created_at: "2026-10-01T00:00:00.000Z",
        updated_at: "2026-10-31T00:00:00.000Z",
      },
      {
        id: "cyc-target",
        code: "M-2026-11",
        name: "Tháng 11/2026",
        cycle_type: "monthly",
        period_type: "monthly",
        period_key: "2026-11",
        framework_id: targetFw.id,
        status: "manager_review",
        start_date: "2026-11-01",
        end_date: "2026-11-30",
        is_locked: false,
        created_by: GOM_USER.id,
        created_at: "2026-11-01T00:00:00.000Z",
        updated_at: "2026-11-01T00:00:00.000Z",
      }
    );
    store.get("assessment_assignments")!.push(
      {
        id: "asg-prev",
        cycle_id: "cyc-prev",
        employee_id: emp.id,
        evaluator_role_type: "caddy_master",
        status: "manager_submitted",
        self_total_score: null,
        manager_total_score: 4,
        calibrated_total_score: null,
        final_total_score: null,
        group_scores_json: [],
        unlocked_milestones: [],
        milestone_history_json: [],
        bonus_awarded: false,
        created_at: "2026-10-01T00:00:00.000Z",
        updated_at: "2026-10-01T00:00:00.000Z",
      },
      {
        id: "asg-target",
        cycle_id: "cyc-target",
        employee_id: emp.id,
        evaluator_role_type: "caddy_master",
        status: "not_started",
        self_total_score: null,
        manager_total_score: null,
        calibrated_total_score: null,
        final_total_score: null,
        group_scores_json: [],
        unlocked_milestones: [],
        milestone_history_json: [],
        bonus_awarded: false,
        created_at: "2026-11-01T00:00:00.000Z",
        updated_at: "2026-11-01T00:00:00.000Z",
      }
    );
    for (const g of coreGroups) {
      store.get("assessment_responses")!.push({
        id: `resp-prev-${g.code}`,
        assignment_id: "asg-prev",
        criteria_id: g.criteria[0].id,
        responder_type: "manager",
        responder_user_id: GOM_USER.id,
        score: 4,
        is_na: false,
        comment: "",
        updated_at: "2026-10-15T00:00:00.000Z",
      });
    }

    const res = await repo.carryForwardMonthlyScoresForUser(GOM_USER, "cyc-target");
    expect(res.copiedCount).toBe(1);
    expect(res.sourceCycleCode).toBe("M-2026-10");
  });
});

describe("Task 5 P1-2 full-row batch upserts in SupabaseDataRepository", () => {
  const REQUIRED_EMP_COLS = [
    "id",
    "employee_code",
    "full_name",
    "full_name_normalized",
    "hire_date",
    "department_id",
    "position_id",
    "contract_type",
    "employment_status",
    "created_at",
    "updated_at",
  ];

  it("uses batch upsert with full NOT NULL columns in bulkImport, bulkSyncHireDates, and bulkTransfer", async () => {
    const { db, log, client } = buildSeededStore();
    const repo = new SupabaseDataRepository(() => Promise.resolve(client), {
      hasDbTriggers: true,
      mode: "postgres",
    });

    const caddies = db.employees.filter((e) => e.cdCode && e.teamId).slice(0, 2);
    const teams = db.teams.filter((t) => t.teamType === "caddie_squad");
    const targetTeam = teams.find((t) => t.id !== caddies[0].teamId)!;

    // 1. bulkImportEmployeesForUser (upsert)
    log.length = 0;
    const importRes = await repo.bulkImportEmployeesForUser(
      SYS_ADMIN_USER,
      [
        {
          rowNumber: 2,
          employeeCode: caddies[0].employeeCode,
          cdCode: caddies[0].cdCode,
          fullName: `${caddies[0].fullName} Updated`,
          hireDate: caddies[0].hireDate,
          teamId: caddies[0].teamId,
          positionId: caddies[0].positionId,
          contractType: caddies[0].contractType,
          caddieGrade: caddies[0].caddieGrade,
          employmentStatus: caddies[0].employmentStatus,
          languages: caddies[0].languages,
          personalityTags: caddies[0].personalityTags,
          phone: null,
          dateOfBirth: null,
          gender: null,
          isPublicListed: caddies[0].isPublicListed,
        },
      ],
      "upsert"
    );
    expect(importRes.updated).toBe(1);
    expect(log.filter((q) => q.table === "employees" && q.op === "update")).toHaveLength(0);
    const importUpserts = log.filter((q) => q.table === "employees" && q.op === "upsert");
    expect(importUpserts).toHaveLength(1);
    for (const row of importUpserts[0].payload as SqlRow[]) {
      for (const col of REQUIRED_EMP_COLS) expect(row[col]).toBeDefined();
    }

    // 2. bulkSyncHireDatesForUser
    log.length = 0;
    const syncRes = await repo.bulkSyncHireDatesForUser(
      SYS_ADMIN_USER,
      [
        { employeeId: caddies[0].id, hireDate: "2020-01-15" },
        { employeeId: caddies[1].id, hireDate: "2020-02-20" },
      ],
      "Đồng bộ ngày vào làm"
    );
    expect(syncRes.updated).toBe(2);
    expect(log.filter((q) => q.table === "employees" && q.op === "update")).toHaveLength(0);
    const syncUpserts = log.filter((q) => q.table === "employees" && q.op === "upsert");
    expect(syncUpserts).toHaveLength(1);
    const syncRows = syncUpserts[0].payload as SqlRow[];
    expect(syncRows).toHaveLength(2);
    for (const row of syncRows) {
      for (const col of REQUIRED_EMP_COLS) expect(row[col]).toBeDefined();
    }

    // 3. bulkTransferEmployeesForUser
    log.length = 0;
    const transferRes = await repo.bulkTransferEmployeesForUser(SYS_ADMIN_USER, {
      employeeIds: [caddies[0].id],
      targetTeamId: targetTeam.id,
      reason: "Điều chuyển thử nghiệm batch upsert",
    });
    expect(transferRes.transferred).toBe(1);
    expect(log.filter((q) => q.table === "employees" && q.op === "update")).toHaveLength(0);
    expect(log.filter((q) => q.table === "reporting_lines" && q.op === "update")).toHaveLength(0);
    const transferEmpUpserts = log.filter((q) => q.table === "employees" && q.op === "upsert");
    expect(transferEmpUpserts).toHaveLength(1);
    for (const row of transferEmpUpserts[0].payload as SqlRow[]) {
      for (const col of REQUIRED_EMP_COLS) expect(row[col]).toBeDefined();
    }
    const lineUpserts = log.filter((q) => q.table === "reporting_lines" && q.op === "upsert");
    for (const entry of lineUpserts) {
      for (const row of entry.payload as SqlRow[]) {
        expect(row.id).toBeDefined();
        expect(row.employee_id).toBeDefined();
        expect(row.manager_employee_id).toBeDefined();
        expect(row.effective_from).toBeDefined();
      }
    }
  });
});

describe("Task 5 P2 API guards", () => {
  it("blocks POST /api/admin/reset-demo with 403 when postgres or supabase env is set", async () => {
    process.env.DATABASE_URL = "postgres://edp:pass@127.0.0.1:5432/edp";
    const pgRes = await resetDemoPost();
    expect(pgRes.status).toBe(403);

    delete process.env.DATABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    const supaRes = await resetDemoPost();
    expect(supaRes.status).toBe(403);
  });

  it("queries only employees, teams, positions in GET /api/search and enforces team scoping", async () => {
    process.env.DATABASE_URL = "postgres://edp:pass@127.0.0.1:5432/edp";
    const { db, log, client } = buildSeededStore();
    const scopedTeam = db.teams.find((t) => t.teamType === "caddie_squad")!;
    const otherTeam = db.teams.find(
      (t) => t.teamType === "caddie_squad" && t.id !== scopedTeam.id
    )!;
    expect(otherTeam).toBeDefined();

    vi.mocked(getPostgresQueryClient).mockReturnValue(client as never);
    vi.mocked(requireActiveApiSession).mockResolvedValue({
      session: {
        id: "usr-sup",
        email: "sup@edpcaddie.vn",
        fullName: "Tổ trưởng",
        roles: ["caddy_supervisor"],
        primaryRole: "caddy_supervisor",
        scopedTeamIds: [scopedTeam.id],
        employeeId: null,
        mode: "postgres",
      },
      errorResponse: null,
    } as never);

    const req = new Request("http://localhost:3000/api/search?limit=20");
    const res = await searchGet(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: Array<{ teamCode: string | null }> };
    expect(json.data.length).toBeGreaterThan(0);
    expect(json.data.every((item) => item.teamCode === scopedTeam.code)).toBe(true);

    const touchedTables = new Set(log.map((q) => q.table));
    expect(Array.from(touchedTables).sort()).toEqual([
      "employees",
      "positions",
      "teams",
    ]);
  });
});
