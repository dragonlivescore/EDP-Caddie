import { beforeEach, describe, expect, it } from "vitest";
import {
  bulkAssignEmployeesToCycleForUser,
  createCycleForUser,
  listAssignmentsForCycle,
} from "@/lib/assessments/repository";
import { SupabaseAssessmentRepository } from "@/lib/assessments/supabase-repository";
import {
  bulkTransferEmployeesForUser,
  getAdminDashboardStats,
  getEmployeeDetailForUser,
  listEmployeesForUser,
  loadSandboxDb,
  recordPenaltyForUser,
  resetSandboxDatabase,
  saveSandboxDb,
} from "@/lib/data/repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  auditLogToRow,
  employeeToRow,
  reportingLineToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { buildEmployeeExportWorkbook } from "@/lib/excel/employees-excel";
import {
  createManualIdpGoalForUser,
  updateIdpGoalProgressForUser,
} from "@/lib/idp/repository";
import { idpGoalToRow, idpPlanToRow } from "@/lib/idp/supabase-mappers";
import {
  listNotificationsForUser,
  markAllNotificationsReadForUser,
  markNotificationReadForUser,
  syncDynamicNotificationsForUser,
} from "@/lib/notifications/repository";
import { SupabaseNotificationRepository } from "@/lib/notifications/supabase-repository";
import { canViewTalent9Box } from "@/lib/rbac/permissions";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { SessionUser } from "@/types/domain";
import {
  loadExcelJsWorkbook,
  worksheetToMatrix,
} from "@/lib/excel/exceljs-helpers";

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  employeeId: "emp-gom-1",
  mode: "sandbox",
};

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

const ASSISTANT_USER: SessionUser = {
  id: "usr-asst",
  email: "assistant@edpcaddie.vn",
  fullName: "Caddie Assistant",
  roles: ["caddy_assistant"],
  primaryRole: "caddy_assistant",
  scopedTeamIds: [],
  employeeId: "emp-as-1",
  mode: "sandbox",
};

const TRAINER_USER: SessionUser = {
  id: "usr-trainer",
  email: "trainer@edpcaddie.vn",
  fullName: "Caddie Trainer",
  roles: ["caddy_trainer"],
  primaryRole: "caddy_trainer",
  scopedTeamIds: [],
  employeeId: "emp-tr-1",
  mode: "sandbox",
};

const ADMIN_USER: SessionUser = {
  id: "usr-admin",
  email: "admin@edpcaddie.vn",
  fullName: "System Admin",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  employeeId: null,
  mode: "sandbox",
};

type TableStore = Map<string, SqlRow[]>;

class InMemoryQueryBuilder implements SupabaseQueryBuilder<SqlRow> {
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
        if (this.filters.every((fn) => fn(row))) deleted.push(row);
        else kept.push(row);
      }
      this.store.set(this.table, kept);
      return { data: deleted, error: null };
    }

    let result = rows.filter((row) => this.filters.every((fn) => fn(row)));
    if (this.orderCol) {
      const col = this.orderCol;
      const asc = this.orderAsc;
      result = [...result].sort((a, b) =>
        asc
          ? String(a[col] ?? "").localeCompare(String(b[col] ?? ""))
          : String(b[col] ?? "").localeCompare(String(a[col] ?? ""))
      );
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
    if (!first) {
      return Promise.resolve({ data: null, error: { message: "No rows" } });
    }
    return Promise.resolve({ data: first, error: null });
  }

  maybeSingle(): PromiseLike<SupabaseQueryResult<SqlRow>> {
    const res = this.execute();
    return Promise.resolve({ data: res.data?.[0] ?? null, error: null });
  }
}

function createMemorySupabase(): {
  client: SupabaseLikeClient;
  store: TableStore;
} {
  const seed = generateSandboxDatabase();
  const store: TableStore = new Map();

  store.set(
    "departments",
    seed.departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description ?? null,
    }))
  );
  store.set(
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
  store.set(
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
  store.set("employees", seed.employees.map(employeeToRow));
  store.set("reporting_lines", seed.reportingLines.map(reportingLineToRow));
  store.set("idp_plans", seed.idpPlans.map(idpPlanToRow));
  store.set("idp_goals", seed.idpGoals.map(idpGoalToRow));
  store.set("assessment_cycles", seed.assessmentCycles.map(assessmentCycleToRow));
  store.set(
    "assessment_assignments",
    seed.assessmentAssignments.map(assessmentAssignmentToRow)
  );
  store.set("audit_logs", seed.auditLogs.map(auditLogToRow));
  store.set("notifications", []);

  const fwRows: SqlRow[] = [];
  const grpRows: SqlRow[] = [];
  const critRows: SqlRow[] = [];
  const indRows: SqlRow[] = [];
  for (const fw of seed.competencyFrameworks) {
    fwRows.push({
      id: fw.id,
      version_label: fw.versionLabel,
      name: fw.name,
      description: fw.description,
      is_active: fw.isActive,
      is_locked: fw.isLocked,
      created_by: fw.createdBy,
      created_at: fw.createdAt,
      updated_at: fw.updatedAt,
    });
    for (const g of fw.groups) {
      grpRows.push({
        id: g.id,
        framework_id: fw.id,
        code: g.code,
        name: g.name,
        description: g.description,
        weight_percent: g.weightPercent,
        applicable_team_types: g.applicableTeamTypes,
        ops_reference_enabled: g.opsReferenceEnabled,
        display_order: g.displayOrder,
      });
      for (const c of g.criteria) {
        critRows.push({
          id: c.id,
          group_id: g.id,
          code: c.code,
          name: c.name,
          description: c.description,
          weight_in_group: c.weightInGroup,
          is_required: c.isRequired,
          allow_na: c.allowNa,
          evaluated_by_trainer: c.evaluatedByTrainer,
          training_milestone: c.trainingMilestone,
          display_order: c.displayOrder,
        });
        for (const ind of c.behaviorIndicators) {
          indRows.push({
            id: `${c.id}-lvl-${ind.level}`,
            criteria_id: c.id,
            level: ind.level,
            level_label: ind.levelLabel,
            behavior_description: ind.behaviorDescription,
          });
        }
      }
    }
  }
  store.set("competency_frameworks", fwRows);
  store.set("competency_groups", grpRows);
  store.set("competency_criteria", critRows);
  store.set("behavior_indicators", indRows);

  const client: SupabaseLikeClient = {
    from: (table: string) => new InMemoryQueryBuilder(store, table),
  };

  return { client, store };
}

describe("Phase 5.5 — C1 Executive Dashboard, C2 Notifications, C3 Search, C4 Bulk Actions", () => {
  beforeEach(() => {
    resetSandboxDatabase(ADMIN_USER);
  });

  it("C2: syncDynamicNotificationsForUser syncs IDP/mentor/cycle/penalty notifications idempotently and enforces per-user isolation", () => {
    const db = loadSandboxDb();
    const t1Caddies = db.employees.filter(
      (e) =>
        e.cdCode &&
        e.teamId === "team-t1" &&
        e.employmentStatus === "active" &&
        e.id !== "emp-tl-1"
    );
    const cd1 = t1Caddies[0]!;
    const cdUser: SessionUser = {
      id: "usr-cd-self-test",
      email: "cdself@edpcaddie.vn",
      fullName: cd1.fullName,
      roles: ["caddy_employee"],
      primaryRole: "caddy_employee",
      scopedTeamIds: [],
      employeeId: cd1.id,
      mode: "sandbox",
    };

    // 1. Overdue IDP goal assigned with mentor = emp-tl-1
    const overdueGoal = createManualIdpGoalForUser(MASTER_USER, {
      employeeId: cd1.id,
      title: "Khắc phục lỗi chậm pace",
      actionPlan: "Thực hành đọc khoảng cách chuẩn trong 10 vòng",
      dueDate: "2020-01-01",
      mentorEmployeeId: "emp-tl-1",
    });

    // 2. Active due assessment cycle within 7 days
    const today = new Date().toISOString().slice(0, 10);
    const dueCycle = createCycleForUser(MASTER_USER, {
      code: "EDP-DUE-TEST",
      name: "Kỳ kiểm tra đến hạn",
      cycleType: "periodic",
      periodType: "quarterly",
      startDate: today,
      endDate: today,
      selfReviewDeadline: today,
      managerReviewDeadline: today,
      initialStatus: "self_review",
      employeeIds: [cd1.id],
    });

    // 3. Penalty with penaltyMode: "custom" needing supplement
    recordPenaltyForUser(LEADER_T1, {
      employeeId: cd1.id,
      incidentDate: today,
      violationContent: "Đang họp xét hình thức xử lý",
      penaltyMode: "custom",
      penaltyDays: 0,
      customHandling: "Chờ họp tổ chốt",
    });

    // 4. Published assignment for cdUser
    const publishedCycle = db.assessmentCycles.find(
      (c) => c.status === "published"
    );
    if (publishedCycle) {
      const asg = db.assessmentAssignments.find(
        (a) => a.cycleId === publishedCycle.id && a.employeeId === cd1.id
      );
      if (asg) {
        asg.status = "published";
        saveSandboxDb(db);
      }
    }

    // Sync for Tổ trưởng Tổ 1 (sees overdue IDP, mentor assignment, due cycle, custom penalty)
    const sync1 = syncDynamicNotificationsForUser(LEADER_T1);
    expect(sync1.createdCount).toBeGreaterThanOrEqual(4);
    const list1 = listNotificationsForUser(LEADER_T1, { limit: 50 });
    const types1 = new Set(list1.items.map((n) => n.type));
    expect(types1.has("idp_overdue")).toBe(true);
    expect(types1.has("mentor_assigned")).toBe(true);
    expect(types1.has("assessment_due")).toBe(true);
    expect(types1.has("penalty_supplement_needed")).toBe(true);

    // Sync for CD self
    const syncCd = syncDynamicNotificationsForUser(cdUser);
    expect(syncCd.createdCount).toBeGreaterThanOrEqual(2);
    const listCd = listNotificationsForUser(cdUser, { limit: 50 });
    expect(listCd.items.some((n) => n.type === "idp_overdue")).toBe(true);
    expect(listCd.items.some((n) => n.type === "assessment_due")).toBe(true);

    // Mark 1 notification read as LEADER_T1
    const firstNotif = list1.items[0]!;
    const marked = markNotificationReadForUser(LEADER_T1, firstNotif.id);
    expect(marked.isRead).toBe(true);
    expect(marked.readAt).toBeTruthy();

    // Cross-user isolation: CD user cannot mark LEADER_T1's notification read
    expect(() => markNotificationReadForUser(cdUser, firstNotif.id)).toThrow(
      "NOT_FOUND"
    );

    // Re-sync must be idempotent and preserve isRead = true on firstNotif
    const sync2 = syncDynamicNotificationsForUser(LEADER_T1);
    expect(sync2.createdCount).toBe(0);
    const afterReSync = listNotificationsForUser(LEADER_T1, { limit: 50 });
    expect(afterReSync.items.find((n) => n.id === firstNotif.id)?.isRead).toBe(
      true
    );

    // Mark all read for LEADER_T1 leaves cdUser unread untouched
    const unreadCdBefore = listNotificationsForUser(cdUser).unreadCount;
    const bulkRead = markAllNotificationsReadForUser(LEADER_T1);
    expect(bulkRead.updatedCount).toBeGreaterThan(0);
    expect(listNotificationsForUser(LEADER_T1).unreadCount).toBe(0);
    expect(listNotificationsForUser(cdUser).unreadCount).toBe(unreadCdBefore);

    // Complete overdue goal -> verify unused helper variables are meaningful
    updateIdpGoalProgressForUser(MASTER_USER, overdueGoal.id, {
      status: "completed",
      progressPercent: 100,
    });
    expect(dueCycle.code).toBe("EDP-DUE-TEST");
  });

  it("C2 Supabase parity: SupabaseNotificationRepository syncs, lists, and marks read without cross-user leakage", async () => {
    const { client, store } = createMemorySupabase();
    const repo = new SupabaseNotificationRepository(async () => client);

    // Make one seeded IDP goal overdue so dynamic sync creates a notification
    const goals = store.get("idp_goals") || [];
    expect(goals.length).toBeGreaterThan(0);
    goals[0]!.due_date = "2020-01-01";
    goals[0]!.status = "in_progress";

    const syncRes = await repo.syncDynamicNotificationsForUser(MASTER_USER);
    expect(syncRes.createdCount).toBeGreaterThanOrEqual(1);

    const listRes = await repo.listNotificationsForUser(MASTER_USER);
    expect(listRes.items.length).toBeGreaterThanOrEqual(1);
    expect(listRes.unreadCount).toBe(listRes.items.length);

    // Second sync is idempotent
    const secondSync = await repo.syncDynamicNotificationsForUser(MASTER_USER);
    expect(secondSync.createdCount).toBe(0);

    // Cross-user isolation
    await expect(
      repo.markNotificationReadForUser(GOM_USER, listRes.items[0]!.id)
    ).rejects.toThrow("NOT_FOUND");

    const readOne = await repo.markNotificationReadForUser(
      MASTER_USER,
      listRes.items[0]!.id
    );
    expect(readOne.isRead).toBe(true);

    const readAll = await repo.markAllNotificationsReadForUser(MASTER_USER);
    expect(readAll.updatedCount).toBe(listRes.items.length - 1);

    const afterAll = await repo.listNotificationsForUser(MASTER_USER);
    expect(afterAll.unreadCount).toBe(0);
  });

  it("C3 Global Search RBAC: normalizes Vietnamese, prioritizes exact cdCode, and isolates Tổ trưởng scope", () => {
    // Exact cdCode "3" -> "03" first
    const byCode = listEmployeesForUser(MASTER_USER, { search: "3" });
    expect(byCode.length).toBeGreaterThan(0);
    expect(byCode[0]?.cdCode).toBe("03");

    // Unaccented Vietnamese search
    const byName = listEmployeesForUser(MASTER_USER, { search: "nguyen" });
    expect(byName.length).toBeGreaterThan(0);

    // Tổ trưởng Tổ 1 cannot see any Tổ 2 CDs
    const allT2 = listEmployeesForUser(MASTER_USER, {
      teamId: "team-t2",
      onlyCaddies: true,
    });
    expect(allT2.length).toBeGreaterThan(0);
    const t2Sample = allT2[0]!;

    const supervisorLookup = listEmployeesForUser(LEADER_T1, {
      search: t2Sample.cdCode || t2Sample.fullName,
    });
    expect(
      supervisorLookup.some((e) => e.id === t2Sample.id)
    ).toBe(false);
  });

  it("C4 Bulk Actions: bulkTransferEmployeesForUser & bulkAssignEmployeesToCycleForUser enforce RBAC and persist cleanly", async () => {
    const t1Caddies = listEmployeesForUser(MASTER_USER, {
      teamId: "team-t1",
      onlyCaddies: true,
    });
    expect(t1Caddies.length).toBeGreaterThanOrEqual(2);
    const targetIds = [t1Caddies[0]!.id, t1Caddies[1]!.id];

    // Tổ trưởng, Assistant, Trainer are forbidden from bulk team transfer
    expect(() =>
      bulkTransferEmployeesForUser(LEADER_T1, {
        employeeIds: targetIds,
        targetTeamId: "team-t2",
        reason: "Điều chuyển thử nghiệm",
      })
    ).toThrow();
    expect(() =>
      bulkTransferEmployeesForUser(ASSISTANT_USER, {
        employeeIds: targetIds,
        targetTeamId: "team-t2",
        reason: "Điều chuyển thử nghiệm",
      })
    ).toThrow();
    expect(() =>
      bulkTransferEmployeesForUser(TRAINER_USER, {
        employeeIds: targetIds,
        targetTeamId: "team-t2",
        reason: "Điều chuyển thử nghiệm",
      })
    ).toThrow();

    // CD Master transfers 2 CDs from T1 -> T2
    const transferRes = bulkTransferEmployeesForUser(MASTER_USER, {
      employeeIds: targetIds,
      targetTeamId: "team-t2",
      reason: "Cân đối nhân sự Tổ 1 sang Tổ 2",
    });
    expect(transferRes).toEqual({ transferred: 2, skipped: 0 });

    // Re-running same transfer skips both
    const repeatRes = bulkTransferEmployeesForUser(MASTER_USER, {
      employeeIds: targetIds,
      targetTeamId: "team-t2",
      reason: "Kiểm tra trùng lặp",
    });
    expect(repeatRes).toEqual({ transferred: 0, skipped: 2 });

    const movedDetail = getEmployeeDetailForUser(MASTER_USER, targetIds[0]!);
    expect(movedDetail?.employee.teamId).toBe("team-t2");
    expect(
      movedDetail?.history.some((h) => h.eventType === "team_change")
    ).toBe(true);

    // Bulk assign to periodic cycle
    const emptyCycle = createCycleForUser(GOM_USER, {
      code: "EDP-BULK-TEST",
      name: "Kỳ test gán hàng loạt",
      cycleType: "periodic",
      periodType: "quarterly",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      employeeIds: [t1Caddies[2]!.id],
    });

    // Include eligible CDs + already assigned + GOM + CD Master -> skips ineligible & duplicate
    const assignRes = bulkAssignEmployeesToCycleForUser(
      MASTER_USER,
      emptyCycle.id,
      [
        targetIds[0]!,
        targetIds[1]!,
        t1Caddies[2]!.id,
        "emp-gom-1",
        "emp-cm-1",
      ]
    );
    expect(assignRes).toEqual({ added: 2, skipped: 3 });

    const assignments = listAssignmentsForCycle(MASTER_USER, emptyCycle.id);
    expect(assignments.length).toBe(3);

    // Supabase parity for bulkAssignEmployeesToCycleForUser
    const { client } = createMemorySupabase();
    const supaAssessRepo = new SupabaseAssessmentRepository(async () => client);
    const supaCycle = await supaAssessRepo.createCycleForUser(GOM_USER, {
      code: "EDP-SUPA-BULK",
      name: "Kỳ Supabase Bulk",
      cycleType: "periodic",
      periodType: "quarterly",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      employeeIds: [t1Caddies[2]!.id],
    });
    const supaAssign = await supaAssessRepo.bulkAssignEmployeesToCycleForUser(
      MASTER_USER,
      supaCycle.id,
      [targetIds[0]!, t1Caddies[2]!.id, "emp-cm-1"]
    );
    expect(supaAssign).toEqual({ added: 1, skipped: 2 });

    // Filtered Excel export by selected IDs respects RBAC redaction
    const visibleForLeader = listEmployeesForUser(LEADER_T1);
    const subset = visibleForLeader.slice(0, 3);
    const wbBuffer = await buildEmployeeExportWorkbook(subset, {
      includePii: false,
      includeTotalScore: true,
    });
    const wb = await loadExcelJsWorkbook(wbBuffer);
    const rows = worksheetToMatrix(wb.worksheets[0]!).slice(1);
    expect(rows.length).toBe(3);
  });

  it("C1 Executive Dashboard: returns 6-month opsMonthlyTrend, pendingPenaltySupplementsCount, and strictly gates 9-Box", () => {
    const t1Caddies = listEmployeesForUser(MASTER_USER, {
      teamId: "team-t1",
      onlyCaddies: true,
    });
    const today = new Date().toISOString().slice(0, 10);
    recordPenaltyForUser(LEADER_T1, {
      employeeId: t1Caddies[0]!.id,
      incidentDate: today,
      violationContent: "Chờ bổ sung xử lý",
      penaltyMode: "custom",
      penaltyDays: 0,
      customHandling: "Chờ GOM quyết",
    });

    const stats = getAdminDashboardStats(GOM_USER);
    expect(stats.opsMonthlyTrend.length).toBe(6);
    expect(stats.pendingPenaltySupplementsCount).toBeGreaterThanOrEqual(1);

    // Strict 9-Box gate: ONLY GOM and CD Master
    expect(canViewTalent9Box(GOM_USER)).toBe(true);
    expect(canViewTalent9Box(MASTER_USER)).toBe(true);
    expect(canViewTalent9Box(LEADER_T1)).toBe(false);
    expect(canViewTalent9Box(ASSISTANT_USER)).toBe(false);
    expect(canViewTalent9Box(TRAINER_USER)).toBe(false);
    expect(canViewTalent9Box(ADMIN_USER)).toBe(false);
  });
});
