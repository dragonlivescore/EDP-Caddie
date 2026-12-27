import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

import { cookies } from "next/headers";
import { POST as changePasswordPost } from "@/app/api/auth/change-password/route";
import {
  createCycleForUser,
  ensureMonthlyCycleForUser,
  findNextEditableMonthlyAssignmentForUser,
  getCalibrationOverviewForUser,
} from "@/lib/assessments/repository";
import { SupabaseAssessmentRepository } from "@/lib/assessments/supabase-repository";
import {
  extractSupabaseSessionTokensFromCookies,
} from "@/lib/auth/jwt-expiry";
import { resetAllLoginRateLimits } from "@/lib/auth/login-rate-limit";
import {
  loadAdminEmployeeDetailPageBootstrap,
  loadAdminIdpPageBootstrap,
  loadAdminOpsPageBootstrap,
  loadAdminTalentPageBootstrap,
  loadMyProfilePageBootstrap,
} from "@/lib/bootstrap/page-bootstrap";
import {
  resetSandboxDatabase,
  runWithDbSnapshot,
} from "@/lib/data/repository";
import { generateSandboxDatabase, type SandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAppealToRow,
  assessmentApprovalToRow,
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  assessmentEvidenceToRow,
  assessmentResponseToRow,
  attendanceMarkToRow,
  auditLogToRow,
  calibrationRecordToRow,
  cycleUnlockLogToRow,
  employeeHistoryEventToRow,
  employeeToRow,
  penaltyRecordToRow,
  privateDetailsToRow,
  profileChangeRequestToRow,
  reportingLineToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import { feeEntryToRow, feePeriodToRow } from "@/lib/fees/supabase-mappers";
import {
  generateGapBasedIdpsForCycle,
  listIdpHubForUser,
} from "@/lib/idp/repository";
import {
  courseEnrollmentToRow,
  idpGoalToRow,
  idpPlanToRow,
  idpProgressLogToRow,
  onboardingItemToRow,
  trainingCourseToRow,
  trainingSessionReportToRow,
  trainingSessionToRow,
} from "@/lib/idp/supabase-mappers";
import { syncDynamicNotificationsInDb } from "@/lib/notifications/repository";
import { notificationToRow } from "@/lib/notifications/supabase-mappers";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import { getSuccessionOverviewForUser } from "@/lib/talent/repository";
import {
  nineBoxAuditLogToRow,
  nineBoxPlacementToRow,
  potentialAssessmentToRow,
  successionPlanToRow,
} from "@/lib/talent/supabase-mappers";
import { getTodayIsoLocal } from "@/lib/utils";
import { middleware } from "@/middleware";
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

function makeJwt(expSeconds: number, iatSeconds?: number, sub = "usr-cd-01"): string {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" })
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      exp: expSeconds,
      ...(iatSeconds !== undefined ? { iat: iatSeconds } : {}),
    })
  ).toString("base64url");
  return `${header}.${payload}.sig`;
}

function makeSupabaseCookieValue(
  accessToken: string,
  refreshToken = "rt-1",
  expiresAt?: number
): string {
  const json = JSON.stringify({
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: "bearer",
    expires_in: 3600,
    ...(expiresAt ? { expires_at: expiresAt } : {}),
    user: {
      id: "usr-cd-01",
      email: "cd01@dgl.vn",
      aud: "authenticated",
      role: "authenticated",
    },
  });
  return `base64-${Buffer.from(json, "utf8").toString("base64url")}`;
}

function createTrackingSupabaseClient(
  seed: SandboxDatabase,
  options?: { strictCdRlsUserId?: string; strictCdEmployeeId?: string }
) {
  const tables = new Map<string, SqlRow[]>();
  tables.set(
    "departments",
    seed.departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description,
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
      description: p.description,
    }))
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
  tables.set("penalty_supplements", []);
  tables.set("attendance_marks", seed.attendanceMarks.map(attendanceMarkToRow));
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
      u.roles.map((role) => ({
        user_id: u.id,
        scope_team_id: u.scopedTeamIds[0] ?? null,
        roles: { code: role },
      }))
    )
  );
  tables.set("audit_logs", seed.auditLogs.map(auditLogToRow));
  tables.set(
    "competency_frameworks",
    seed.competencyFrameworks.map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      version_label: f.versionLabel,
      description: f.description,
      framework_scope: f.frameworkScope ?? "periodic",
      scoring_mode: f.scoringMode ?? "criteria_weighted",
      is_active: f.isActive,
      is_locked: f.isLocked,
      created_at: f.createdAt,
      updated_at: f.updatedAt,
    }))
  );
  tables.set(
    "competency_groups",
    seed.competencyFrameworks.flatMap((f) =>
      f.groups.map((g) => ({
        id: g.id,
        framework_id: f.id,
        code: g.code,
        name: g.name,
        description: g.description,
        weight_percent: g.weightPercent,
        display_order: g.displayOrder,
        is_bonus: Boolean(g.isBonus),
        is_active: g.isActive !== false,
        applicable_team_types: g.applicableTeamTypes ?? null,
      }))
    )
  );
  tables.set(
    "competency_criteria",
    seed.competencyFrameworks.flatMap((f) =>
      f.groups.flatMap((g) =>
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
    seed.competencyFrameworks.flatMap((f) =>
      f.groups.flatMap((g) =>
        g.criteria.flatMap((c) =>
          (c.behaviorIndicators ?? []).map((ind) => ({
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
  tables.set(
    "assessment_responses",
    seed.assessmentResponses.map(assessmentResponseToRow)
  );
  tables.set(
    "assessment_evidence",
    seed.assessmentEvidence.map(assessmentEvidenceToRow)
  );
  tables.set(
    "calibration_records",
    seed.calibrationRecords.map(calibrationRecordToRow)
  );
  tables.set(
    "assessment_approvals",
    seed.assessmentApprovals.map(assessmentApprovalToRow)
  );
  tables.set(
    "assessment_appeals",
    seed.assessmentAppeals.map(assessmentAppealToRow)
  );
  tables.set(
    "cycle_unlock_logs",
    seed.cycleUnlockLogs.map(cycleUnlockLogToRow)
  );
  tables.set("idp_plans", seed.idpPlans.map(idpPlanToRow));
  tables.set("idp_goals", seed.idpGoals.map(idpGoalToRow));
  tables.set("idp_progress_logs", seed.idpProgressLogs.map(idpProgressLogToRow));
  tables.set("training_courses", seed.trainingCourses.map(trainingCourseToRow));
  tables.set(
    "course_enrollments",
    seed.courseEnrollments.map(courseEnrollmentToRow)
  );
  tables.set(
    "training_sessions",
    seed.trainingSessions.map(trainingSessionToRow)
  );
  tables.set(
    "training_session_reports",
    seed.trainingSessionReports.map(trainingSessionReportToRow)
  );
  tables.set(
    "onboarding_checklists",
    seed.onboardingChecklists.map(onboardingItemToRow)
  );
  tables.set(
    "potential_assessments",
    seed.potentialAssessments.map(potentialAssessmentToRow)
  );
  tables.set(
    "nine_box_placements",
    seed.nineBoxPlacements.map(nineBoxPlacementToRow)
  );
  tables.set(
    "nine_box_audit_logs",
    seed.nineBoxAuditLogs.map(nineBoxAuditLogToRow)
  );
  tables.set("succession_plans", seed.successionPlans.map(successionPlanToRow));
  tables.set("notifications", seed.notifications.map(notificationToRow));
  tables.set(
    "profile_change_requests",
    seed.profileChangeRequests.map(profileChangeRequestToRow)
  );
  tables.set("fee_entries", seed.feeEntries.map(feeEntryToRow));
  tables.set("fee_periods", seed.feePeriods.map(feePeriodToRow));

  const queriedTables: string[] = [];

  class TrackingBuilder implements SupabaseQueryBuilder<SqlRow> {
    private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    private payload: SqlRow | SqlRow[] | null = null;
    private filters: Array<(row: SqlRow) => boolean> = [];
    private rangeWindow: { from: number; to: number } | null = null;

    constructor(private readonly table: string) {}

    select() {
      return this;
    }
    insert(values: SqlRow | SqlRow[]) {
      this.op = "insert";
      this.payload = values;
      return this;
    }
    update(values: SqlRow) {
      this.op = "update";
      this.payload = values;
      return this;
    }
    upsert(values: SqlRow | SqlRow[]) {
      this.op = "upsert";
      this.payload = values;
      return this;
    }
    delete() {
      this.op = "delete";
      return this;
    }
    eq(col: string, val: unknown) {
      this.filters.push((r) => r[col] === val);
      return this;
    }
    neq(col: string, val: unknown) {
      this.filters.push((r) => r[col] !== val);
      return this;
    }
    in(col: string, vals: unknown[]) {
      this.filters.push((r) => vals.includes(r[col]));
      return this;
    }
    is(col: string, val: unknown) {
      this.filters.push((r) => (r[col] ?? null) === val);
      return this;
    }
    gte(col: string, val: unknown) {
      this.filters.push((r) => String(r[col] ?? "") >= String(val ?? ""));
      return this;
    }
    lte(col: string, val: unknown) {
      this.filters.push((r) => String(r[col] ?? "") <= String(val ?? ""));
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }
    range(from: number, to: number) {
      this.rangeWindow = { from, to };
      return this;
    }

    private exec(): SupabaseQueryResult<SqlRow[]> {
      queriedTables.push(this.table);
      const current = tables.get(this.table) ?? [];

      if (this.op === "insert" || this.op === "upsert") {
        const items = Array.isArray(this.payload)
          ? this.payload
          : this.payload
            ? [this.payload]
            : [];
        if (
          options?.strictCdRlsUserId &&
          this.table === "notifications" &&
          items.some((r) => r.user_id !== options.strictCdRlsUserId)
        ) {
          return {
            data: null,
            error: {
              code: "42501",
              message: "new row violates row-level security policy for table notifications",
            },
          };
        }
        current.push(...items);
        tables.set(this.table, current);
        return { data: items, error: null };
      }

      let visible = current;
      if (options?.strictCdRlsUserId) {
        if (this.table === "users") {
          visible = visible.filter((r) => r.id === options.strictCdRlsUserId);
        } else if (
          this.table === "employee_private_details" &&
          options.strictCdEmployeeId
        ) {
          visible = visible.filter(
            (r) => r.employee_id === options.strictCdEmployeeId
          );
        }
      }

      const rows = visible.filter((r) => this.filters.every((fn) => fn(r)));
      if (this.rangeWindow) {
        return {
          data: rows.slice(this.rangeWindow.from, this.rangeWindow.to + 1),
          error: null,
        };
      }
      return { data: rows, error: null };
    }

    then<T1 = SupabaseQueryResult<SqlRow[]>, T2 = never>(
      onf?: ((v: SupabaseQueryResult<SqlRow[]>) => T1 | PromiseLike<T1>) | null,
      onr?: ((reason: unknown) => T2 | PromiseLike<T2>) | null
    ): PromiseLike<T1 | T2> {
      return Promise.resolve(this.exec()).then(onf, onr);
    }
    single() {
      const r = this.exec();
      return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error });
    }
    maybeSingle() {
      const r = this.exec();
      return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error });
    }
  }

  const client: SupabaseLikeClient = {
    from: (table: string) => new TrackingBuilder(table),
  };

  return { client, tables, queriedTables };
}

function convertDatabaseIdsToRealUuids(db: SandboxDatabase): {
  teamUuidByOldId: Map<string, string>;
  posUuidByOldId: Map<string, string>;
} {
  const teamUuidByOldId = new Map<string, string>();
  const posUuidByOldId = new Map<string, string>();

  for (const t of db.teams) {
    const uuid = crypto.randomUUID();
    teamUuidByOldId.set(t.id, uuid);
    t.id = uuid;
  }
  for (const p of db.positions) {
    const uuid = crypto.randomUUID();
    posUuidByOldId.set(p.id, uuid);
    p.id = uuid;
  }
  for (const e of db.employees) {
    if (e.teamId && teamUuidByOldId.has(e.teamId)) {
      e.teamId = teamUuidByOldId.get(e.teamId)!;
    }
    if (posUuidByOldId.has(e.positionId)) {
      e.positionId = posUuidByOldId.get(e.positionId)!;
    }
  }
  for (const u of db.users) {
    u.scopedTeamIds = u.scopedTeamIds.map(
      (tid) => teamUuidByOldId.get(tid) ?? tid
    );
  }
  for (const sp of db.successionPlans) {
    if (sp.targetTeamId && teamUuidByOldId.has(sp.targetTeamId)) {
      sp.targetTeamId = teamUuidByOldId.get(sp.targetTeamId)!;
    }
  }
  return { teamUuidByOldId, posUuidByOldId };
}

describe("Đợt 1 (P0-1..P0-5): Subrequests <50, UUID Calibration/IDP/Succession, View Security, Safari Cookie & Notifications", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...origEnv };
    resetSandboxDatabase(ADMIN_USER);
    resetAllLoginRateLimits();
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.restoreAllMocks();
  });

  it("P0-1: all 6 SSR pages stay safely well below Cloudflare Workers 50-subrequest hard limit", async () => {
    const seed = generateSandboxDatabase();
    runWithDbSnapshot(seed, () => {
      ensureMonthlyCycleForUser(GOM_USER, "2026-12");
    });

    // 1. /my-profile (previously ~115-120 subrequests -> now <= 26)
    const mpTrack = createTrackingSupabaseClient(seed);
    const mpData = await loadMyProfilePageBootstrap(CD01_USER, {
      customClientFactory: async () => mpTrack.client,
      edpEnabled: true,
      announcementsLoader: async () => {
        mpTrack.queriedTables.push("announcements");
        return [];
      },
    });
    expect(mpData.detail?.employee.id).toBe("emp-cd-01");
    expect(mpData.careerPath).not.toBeNull();
    expect(mpData.myIdpHub).not.toBeNull();
    expect(mpTrack.queriedTables.length).toBeLessThanOrEqual(27);

    // /my-profile edge case: System Admin with employeeId = null (1 query only)
    const adminMpTrack = createTrackingSupabaseClient(seed);
    const adminMpData = await loadMyProfilePageBootstrap(ADMIN_USER, {
      customClientFactory: async () => adminMpTrack.client,
      announcementsLoader: async () => {
        adminMpTrack.queriedTables.push("announcements");
        return [];
      },
    });
    expect(adminMpData.detail).toBeNull();
    expect(adminMpTrack.queriedTables).toEqual(["announcements"]);

    // 2. /admin/idp (previously ~99+ -> now <= 18)
    const idpTrack = createTrackingSupabaseClient(seed);
    const idpData = await loadAdminIdpPageBootstrap(GOM_USER, {
      customClientFactory: async () => idpTrack.client,
    });
    expect(idpData.frameworks.length).toBeGreaterThan(0);
    expect(idpData.cycles.length).toBeGreaterThan(0);
    expect(idpData.employees.length).toBeGreaterThan(0);
    expect(idpTrack.queriedTables.length).toBeLessThanOrEqual(18);
    expect(idpTrack.queriedTables).not.toContain("assessment_responses");
    expect(idpTrack.queriedTables).not.toContain("penalty_records");

    // 3. /admin/employees/[id] (previously ~66+ -> now <= 18)
    const empTrack = createTrackingSupabaseClient(seed);
    const empData = await loadAdminEmployeeDetailPageBootstrap(
      GOM_USER,
      "emp-cd-01",
      {
        customClientFactory: async () => empTrack.client,
        edpEnabled: true,
      }
    );
    expect(empData.detail?.employee.id).toBe("emp-cd-01");
    expect(empData.careerPath).not.toBeNull();
    expect(empTrack.queriedTables.length).toBeLessThanOrEqual(18);

    // 4. /admin/assessments/[id] on monthly cycle (previously ~51+ -> now <= 19)
    const monthlyCycle = seed.assessmentCycles.find(
      (c) => c.cycleType === "monthly"
    )!;
    const monthlyAsg = seed.assessmentAssignments.find(
      (a) => a.cycleId === monthlyCycle.id
    )!;
    const asgTrack = createTrackingSupabaseClient(seed);
    const asgRepo = new SupabaseAssessmentRepository(async () => asgTrack.client);
    const asgDetail = await asgRepo.getAssignmentDetailForUser(
      GOM_USER,
      monthlyAsg.id
    );
    const nextMonthly = await asgRepo.findNextEditableMonthlyAssignmentForUser(
      GOM_USER,
      asgDetail.cycle.id,
      monthlyAsg.id,
      asgDetail.cycle
    );
    expect(nextMonthly).not.toBeNull();
    expect(nextMonthly?.id).not.toBe(monthlyAsg.id);
    expect(asgTrack.queriedTables.length).toBeLessThanOrEqual(19);
    expect(asgTrack.queriedTables).not.toContain("training_courses");
    expect(asgTrack.queriedTables).not.toContain("idp_goals");

    // 5. /admin/talent (previously ~43 -> now <= 10)
    const talentTrack = createTrackingSupabaseClient(seed);
    const talentData = await loadAdminTalentPageBootstrap(GOM_USER, {
      customClientFactory: async () => talentTrack.client,
    });
    expect(talentData.nineBox.cards.length).toBeGreaterThan(0);
    expect(talentData.succession.slots.length).toBeGreaterThan(0);
    expect(talentTrack.queriedTables.length).toBeLessThanOrEqual(10);
    expect(talentTrack.queriedTables).not.toContain("assessment_responses");

    // 6. /admin/ops (previously ~23 -> now <= 8)
    const opsTrack = createTrackingSupabaseClient(seed);
    const opsData = await loadAdminOpsPageBootstrap(GOM_USER, {
      customClientFactory: async () => opsTrack.client,
    });
    expect(opsData.caddies.length).toBeGreaterThan(0);
    expect(opsData.teams.length).toBeGreaterThan(0);
    expect(opsTrack.queriedTables.length).toBeLessThanOrEqual(8);
    expect(opsTrack.queriedTables).not.toContain("employee_private_details");
  });

  it("P0-2: Calibration teamsSummary, IDP mentors/suggestions & Succession incumbents work with real UUIDs (no sandbox string IDs)", () => {
    const seed = generateSandboxDatabase();
    const { teamUuidByOldId, posUuidByOldId } = convertDatabaseIdsToRealUuids(seed);

    // Rename CD Master in UUID DB to prove no hardcoded fallback to 'Nguyễn Hoài Nam'
    const masterPosUuid = posUuidByOldId.get("pos-master")!;
    const trainerPosUuid = posUuidByOldId.get("pos-trainer")!;
    const leaderPosUuid = posUuidByOldId.get("pos-leader")!;
    const masterEmp = seed.employees.find((e) => e.positionId === masterPosUuid)!;
    masterEmp.fullName = "Phạm Quốc Bảo";

    // Also test a Team Leader who also has caddieGrade = 'A' and a squad whose leadEmployeeId is null
    const t1Uuid = teamUuidByOldId.get("team-t1")!;
    const t1 = seed.teams.find((t) => t.id === t1Uuid)!;
    const t1Leader = seed.employees.find(
      (e) => e.teamId === t1Uuid && e.positionId === leaderPosUuid
    )!;
    t1Leader.caddieGrade = "A";
    t1.leadEmployeeId = null;

    runWithDbSnapshot(seed, () => {
      // 1. Calibration teamsSummary must populate all UUID teams in canonical T1..T4.. order
      const anyCycle = seed.assessmentCycles[0]!;
      const cal = getCalibrationOverviewForUser(GOM_USER, anyCycle.id);
      expect(cal.teams.length).toBeGreaterThanOrEqual(4);
      expect(cal.teams.slice(0, 4).map((t) => t.teamCode)).toEqual([
        "T1",
        "T2",
        "T3",
        "T4",
      ]);
      expect(cal.teams[0]?.teamId).toBe(t1Uuid);

      // 2. IDP mentor options must include UUID-positioned Trainer, Team Leader & CD Master with real position titles
      const idpHub = listIdpHubForUser(GOM_USER);
      const mentorIds = new Set(idpHub.mentors.map((m) => m.id));
      const activeTrainers = seed.employees.filter(
        (e) => e.employmentStatus === "active" && e.positionId === trainerPosUuid
      );
      expect(activeTrainers.length).toBeGreaterThan(0);
      for (const tr of activeTrainers) {
        expect(mentorIds.has(tr.id)).toBe(true);
      }
      expect(mentorIds.has(masterEmp.id)).toBe(true);
      expect(mentorIds.has(t1Leader.id)).toBe(true);
      const leaderOption = idpHub.mentors.find((m) => m.id === t1Leader.id)!;
      expect(leaderOption.roleLabel).toContain("Tổ trưởng");

      // Suggest mentor falls back to UUID CADDIE_TRAINER when squad has no leadEmployeeId and no Grade A caddies
      for (const emp of seed.employees) {
        if (emp.teamId === t1Uuid) emp.caddieGrade = "C";
      }
      const gapRes = generateGapBasedIdpsForCycle(GOM_USER, anyCycle.id, {
        gapThreshold: 4.9,
      });
      expect(gapRes.goalsCreated).toBeGreaterThan(0);
      const t1Goal = seed.idpGoals.find((g) => {
        const emp = seed.employees.find((e) => e.id === g.employeeId);
        return emp?.teamId === t1Uuid && g.mentorEmployeeId !== null;
      });
      expect(t1Goal).toBeDefined();
      expect(
        activeTrainers.some((tr) => tr.id === t1Goal?.mentorEmployeeId)
      ).toBe(true);

      // 3. Succession resolves real UUID CD Master ('Phạm Quốc Bảo'), Team Leader fallback when leadEmployeeId is null,
      // and returns null (never hardcoded 'Nguyễn Hoài Nam') when CD Master slot is vacant
      const succ = getSuccessionOverviewForUser(GOM_USER);
      const masterSlot = succ.slots.find(
        (s) => s.targetPositionCode === "CADDIE_MASTER"
      )!;
      expect(masterSlot.incumbentName).toBe("Phạm Quốc Bảo");
      const t1Slot = succ.slots.find((s) => s.targetTeamId === t1Uuid)!;
      expect(t1Slot.incumbentName).toBe(t1Leader.fullName);

      masterEmp.employmentStatus = "resigned";
      const vacantSucc = getSuccessionOverviewForUser(GOM_USER);
      const vacantMasterSlot = vacantSucc.slots.find(
        (s) => s.targetPositionCode === "CADDIE_MASTER"
      )!;
      expect(vacantMasterSlot.incumbentName).toBeNull();

      // 4. Creating a cycle excludes UUID GOM, CADDIE_MASTER, SECRETARY
      const newCycle = createCycleForUser(GOM_USER, {
        code: "UUID-CHECK-2026",
        name: "Kỳ kiểm thử UUID",
        periodType: "semi_annual",
        startDate: "2026-07-01",
        endDate: "2026-12-31",
      });
      const excludedPosCodes = new Set(["GOM", "CADDIE_MASTER", "SECRETARY"]);
      const assignedEmpIds = new Set(
        seed.assessmentAssignments
          .filter((a) => a.cycleId === newCycle.id)
          .map((a) => a.employeeId)
      );
      for (const emp of seed.employees) {
        const pos = seed.positions.find((p) => p.id === emp.positionId);
        if (pos && excludedPosCodes.has(pos.code)) {
          expect(assignedEmpIds.has(emp.id)).toBe(false);
        }
      }
    });
  });

  it("P0-3 & P0-5 SQL: migration 0032 enforces security_invoker + anon revoke on public_caddies_v and creates SECURITY DEFINER profile notification trigger", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/0032_p0_security_view_and_profile_notifications.sql"
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");

    expect(sql).toMatch(
      /ALTER\s+VIEW\s+public\.public_caddies_v[\s\S]*SET\s*\(\s*security_invoker\s*=\s*true/i
    );
    expect(sql).toMatch(
      /REVOKE\s+ALL\s+ON\s+public\.public_caddies_v\s+FROM\s+PUBLIC,\s*anon,\s*authenticated;/i
    );
    expect(sql).toMatch(
      /GRANT\s+SELECT\s+ON\s+public\.public_caddies_v\s+TO\s+authenticated/i
    );
    expect(sql).not.toMatch(
      /GRANT\s+SELECT\s+ON\s+public\.public_caddies_v\s+TO[^;]*\banon\b/i
    );

    expect(sql).toContain("CREATE OR REPLACE FUNCTION app.notify_new_profile_change_request()");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, app");
    expect(sql).toContain("ON CONFLICT (user_id, dedupe_key) DO NOTHING");
    expect(sql).toContain("AFTER INSERT ON public.profile_change_requests");
  });

  it("P0-4: middleware skips network calls on HTML page navigation when JWT is fresh, and compacts refreshed session into 1 single cookie when expired", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";

    // 1. Fresh JWT on HTML navigation (/my-profile) -> 0 network calls!
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const nowSec = Math.floor(Date.now() / 1000);
    const freshJwt = makeJwt(nowSec + 3600, nowSec);
    const freshPageRes = await middleware(
      new NextRequest("https://caddie.dragonlivescore.com/my-profile", {
        headers: {
          cookie: `sb-example-auth-token=${makeSupabaseCookieValue(freshJwt)}`,
        },
      })
    );
    expect(freshPageRes.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();

    // 2. Expired chunked (.0 + .1) cookie on /my-profile -> refreshes once & compacts back to 1 cookie (<2500 chars)
    const expiredJwt = makeJwt(nowSec - 120, nowSec - 3720);
    const rotatedJwt = makeJwt(nowSec + 3600, nowSec);
    const bulkyExpiredCookie = makeSupabaseCookieValue(expiredJwt, "rt-old");
    const half = Math.floor(bulkyExpiredCookie.length / 2);

    let tokenCalls = 0;
    let getUserCalls = 0;
    fetchSpy.mockImplementation(async (input) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      if (urlStr.includes("/auth/v1/token")) {
        tokenCalls += 1;
        return new Response(
          JSON.stringify({
            access_token: rotatedJwt,
            refresh_token: "rt-new-single",
            token_type: "bearer",
            expires_in: 3600,
            expires_at: nowSec + 3600,
            user: {
              id: "usr-cd-01",
              email: "cd01@dgl.vn",
              aud: "authenticated",
              role: "authenticated",
              user_metadata: { blob: "m".repeat(3000) },
              identities: [{ id: "id-1", identity_data: { extra: "i".repeat(3000) } }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/auth/v1/user")) {
        getUserCalls += 1;
      }
      return new Response("{}", { status: 200 });
    });

    const expiredReq = new NextRequest(
      "https://caddie.dragonlivescore.com/my-profile",
      {
        headers: {
          cookie: `sb-example-auth-token.0=${bulkyExpiredCookie.slice(0, half)}; sb-example-auth-token.1=${bulkyExpiredCookie.slice(half)}`,
        },
      }
    );
    const refreshedRes = await middleware(expiredReq);
    expect(refreshedRes.status).toBe(200);
    expect(tokenCalls).toBe(1);
    expect(getUserCalls).toBe(0);

    const singleCookie = refreshedRes.cookies.get("sb-example-auth-token");
    expect(singleCookie?.value).toContain("base64-");
    expect(singleCookie!.value.length).toBeLessThan(2500);
    expect(refreshedRes.cookies.get("sb-example-auth-token.0")?.maxAge).toBe(0);
    expect(refreshedRes.cookies.get("sb-example-auth-token.1")?.maxAge).toBe(0);

    // Forwarded request cookies to downstream RSC must have fresh single cookie and NO empty .0/.1 chunks
    const forwardedCookieHeader = refreshedRes.headers.get(
      "x-middleware-request-cookie"
    );
    if (forwardedCookieHeader) {
      expect(forwardedCookieHeader).not.toContain("sb-example-auth-token.0");
      expect(forwardedCookieHeader).toContain("sb-example-auth-token=");
    }

    // 3. Permanent session_not_found redirects protected page to /login and clears stale cookies
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: "session_not_found", message: "Session not found" }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    );
    const deadRes = await middleware(
      new NextRequest("https://caddie.dragonlivescore.com/my-profile", {
        headers: {
          cookie: `sb-example-auth-token=${makeSupabaseCookieValue(expiredJwt, "rt-dead")}`,
        },
      })
    );
    expect(deadRes.status).toBe(307);
    expect(deadRes.headers.get("location")).toContain("/login?next=%2Fmy-profile");
    expect(deadRes.cookies.get("sb-example-auth-token")?.maxAge).toBe(0);
  });

  it("P0-4: POST /api/auth/change-password sets compacted single-chunk Set-Cookie, expires stale .0/.1 chunks, and revokes ephemeral/other sessions", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";
    env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_service_role_test";

    const cdUuid = "00000000-0000-4000-8000-000000000001";
    const nowSec = Math.floor(Date.now() / 1000);
    const currentJwt = makeJwt(nowSec + 1800, nowSec - 1800, cdUuid);
    const newJwt = makeJwt(nowSec + 3600, nowSec, cdUuid);
    const currentCookieVal = makeSupabaseCookieValue(
      currentJwt,
      "rt-before",
      nowSec + 1800
    );

    vi.mocked(cookies).mockResolvedValue({
      getAll: () => [{ name: "sb-example-auth-token", value: currentCookieVal }],
      get: (name: string) =>
        name === "sb-example-auth-token"
          ? { name, value: currentCookieVal }
          : undefined,
      set: vi.fn(),
    } as unknown as Awaited<ReturnType<typeof cookies>>);

    const logoutScopes: string[] = [];
    let signInCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const urlStr =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const method = (
        init?.method ||
        (typeof input === "object" && "method" in input ? input.method : "GET")
      ).toUpperCase();

      if (urlStr.includes("/auth/v1/user") && method === "GET") {
        return new Response(
          JSON.stringify({ id: cdUuid, email: "cd01@dgl.vn" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/rest/v1/users") && method === "GET") {
        return new Response(
          JSON.stringify({
            id: cdUuid,
            email: "cd01@dgl.vn",
            full_name: "CD 01",
            is_active: true,
            must_change_password: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/rest/v1/user_roles") && method === "GET") {
        return new Response(
          JSON.stringify([
            { scope_team_id: "team-t1", roles: { code: "caddy_employee" } },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/rest/v1/employees") && method === "GET") {
        return new Response(
          JSON.stringify({ id: "emp-cd-01", cd_code: "01", team_id: "team-t1" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/auth/v1/token") && method === "POST") {
        signInCalls += 1;
        const isVerify = signInCalls === 1;
        return new Response(
          JSON.stringify({
            access_token: isVerify
              ? makeJwt(nowSec + 600, nowSec, cdUuid)
              : newJwt,
            refresh_token: isVerify ? "rt-verify-ephemeral" : "rt-after-change",
            token_type: "bearer",
            expires_in: 3600,
            expires_at: nowSec + 3600,
            user: {
              id: cdUuid,
              email: "cd01@dgl.vn",
              aud: "authenticated",
              role: "authenticated",
              user_metadata: { huge: "u".repeat(3000) },
              identities: [{ id: "id-1", identity_data: { huge: "k".repeat(3000) } }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/auth/v1/logout") && method === "POST") {
        const parsed = new URL(urlStr);
        logoutScopes.push(parsed.searchParams.get("scope") || "");
        return new Response(null, { status: 204 });
      }
      if (urlStr.includes(`/auth/v1/admin/users/${cdUuid}`) && method === "PUT") {
        return new Response(
          JSON.stringify({ user: { id: cdUuid, email: "cd01@dgl.vn" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("/rest/v1/users") && method === "PATCH") {
        return new Response(null, { status: 204 });
      }
      if (urlStr.includes("/rest/v1/audit_logs") && method === "POST") {
        return new Response(JSON.stringify([{}]), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const req = new Request(
      "https://caddie.dragonlivescore.com/api/auth/change-password",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie:
            "sb-example-auth-token.0=stale0; sb-example-auth-token.1=stale1",
        },
        body: JSON.stringify({
          currentPassword: "OldPassword1",
          newPassword: "NewDragon2027",
          confirmPassword: "NewDragon2027",
        }),
      }
    );

    const res = await changePasswordPost(req);
    const bodyJson = (await res.clone().json()) as {
      ok?: boolean;
      error?: string;
      redirectTo?: string;
    };
    expect({ status: res.status, body: bodyJson }).toMatchObject({
      status: 200,
      body: { ok: true, redirectTo: "/my-profile" },
    });
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(logoutScopes).toEqual(["local", "others"]);

    const setSingle = res.cookies.get("sb-example-auth-token");
    expect(setSingle?.value).toContain("base64-");
    expect(setSingle!.value.length).toBeLessThan(2500);
    expect(res.cookies.get("sb-example-auth-token.0")?.maxAge).toBe(0);
    expect(res.cookies.get("sb-example-auth-token.1")?.maxAge).toBe(0);

    const parsedTokens = extractSupabaseSessionTokensFromCookies([
      { name: "sb-example-auth-token", value: setSingle!.value },
    ]);
    expect(parsedTokens.accessToken).toBe(newJwt);
    expect(parsedTokens.refreshToken).toBe("rt-after-change");
  });

  it("P0-5: monthly cycle never pushes false self-assessment due notifications to CDs, and CD profile self-edit preserves previous_fields & allows clearing PII under strict RLS", async () => {
    const seed = generateSandboxDatabase();
    const today = getTodayIsoLocal();

    runWithDbSnapshot(seed, () => {
      const monthly = ensureMonthlyCycleForUser(GOM_USER, "2026-12");
      const monthlyRaw = seed.assessmentCycles.find((c) => c.id === monthly.id)!;
      monthlyRaw.status = "manager_review";
      monthlyRaw.endDate = today;
      monthlyRaw.managerReviewDeadline = today;

      // Force CD01's monthly assignment to not_started within due horizon
      const cdMonthlyAsg = seed.assessmentAssignments.find(
        (a) => a.cycleId === monthly.id && a.employeeId === CD01_USER.employeeId
      )!;
      cdMonthlyAsg.status = "not_started";

      // Create a periodic cycle also due today where CD01 is not_started
      const periodic = createCycleForUser(GOM_USER, {
        code: "PERIODIC-DUE-TEST",
        name: "Đánh giá định kỳ cuối năm",
        periodType: "annual",
        startDate: today,
        endDate: today,
        selfReviewDeadline: today,
        initialStatus: "self_review",
      });
      const cdPeriodicAsg = seed.assessmentAssignments.find(
        (a) => a.cycleId === periodic.id && a.employeeId === CD01_USER.employeeId
      )!;

      seed.notifications = [];
      syncDynamicNotificationsInDb(seed, CD01_USER);

      const selfDueDedupeKeys = seed.notifications
        .filter((n) => n.userId === CD01_USER.id)
        .map((n) => n.dedupeKey);

      expect(selfDueDedupeKeys).not.toContain(
        `assessment_due_self:${cdMonthlyAsg.id}`
      );
      expect(selfDueDedupeKeys).toContain(
        `assessment_due_self:${cdPeriodicAsg.id}`
      );
    });

    // Strict RLS test for CD submitting profile change request (updating phone & clearing address)
    const cdPii = seed.privateDetails.find(
      (p) => p.employeeId === CD01_USER.employeeId
    )!;
    cdPii.phone = "0901112222";
    cdPii.address = "Số 10 Đồ Sơn, Hải Phòng";

    const rlsMock = createTrackingSupabaseClient(seed, {
      strictCdRlsUserId: CD01_USER.id,
      strictCdEmployeeId: CD01_USER.employeeId!,
    });
    const supaRepo = new SupabaseDataRepository(async () => rlsMock.client);

    const createdReq = await supaRepo.submitProfileChangeRequestForUser(
      CD01_USER,
      {
        requestedFields: {
          phone: "0989998888",
          address: "",
        },
        note: "Đổi SĐT và xóa địa chỉ cũ",
      }
    );

    expect(createdReq.previousFields.phone).toBe("0901112222");
    expect(createdReq.requestedFields.phone).toBe("0989998888");
    expect(createdReq.previousFields.address).toBe("Số 10 Đồ Sơn, Hải Phòng");
    expect(createdReq.requestedFields.address).toBeNull();
  });
});
