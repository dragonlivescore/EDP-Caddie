import { describe, expect, it } from "vitest";
import {
  createCycleForUser,
  getAssignmentDetailForUser,
  listAssignmentsForCycle,
  saveAssignmentEvaluationForUser,
} from "@/lib/assessments/repository";
import { resetSandboxDatabase } from "@/lib/data/repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  assessmentAssignmentToRow,
  assessmentCycleToRow,
  auditLogToRow,
  employeeToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import {
  buildCaddieProfilePdfBuffer,
  buildExecutiveReportPdfBuffer,
} from "@/lib/reports/simple-pdf";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import {
  getAssessmentDeltaForEmployee,
  getCaddieProfileReportDataForUser,
  getCareerPathForUser,
  getExecutiveReportDataForUser,
  getNineBoxOverviewForUser,
  getSuccessionOverviewForUser,
  moveNineBoxPlacementForUser,
  nominateSuccessionCandidateForUser,
  reviewSuccessionPlanForUser,
  savePotentialAssessmentForUser,
} from "@/lib/talent/repository";
import {
  nineBoxAuditLogToRow,
  nineBoxPlacementToRow,
  potentialAssessmentToRow,
  successionPlanToRow,
} from "@/lib/talent/supabase-mappers";
import { SupabaseTalentRepository } from "@/lib/talent/supabase-repository";
import type { SessionUser } from "@/types/domain";

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Phạm Minh Đức (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  employeeId: null,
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

const ASSISTANT_USER: SessionUser = {
  id: "usr-asst",
  email: "assistant@edpcaddie.vn",
  fullName: "Assistant",
  roles: ["caddy_assistant"],
  primaryRole: "caddy_assistant",
  scopedTeamIds: [],
  employeeId: "emp-as-1",
  mode: "sandbox",
};

const SYSADMIN_USER: SessionUser = {
  id: "usr-sysadmin",
  email: "sysadmin@edpcaddie.vn",
  fullName: "System Admin",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  employeeId: null,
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

function createFakeSupabaseForTalent() {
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
  tables.set(
    "assessment_cycles",
    seed.assessmentCycles.map(assessmentCycleToRow)
  );
  tables.set(
    "assessment_assignments",
    seed.assessmentAssignments.map(assessmentAssignmentToRow)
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
  tables.set(
    "succession_plans",
    seed.successionPlans.map(successionPlanToRow)
  );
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
      if (o?.onConflict) {
        this.conflictCols = o.onConflict.split(",").map((s) => s.trim());
      }
      return this;
    }
    delete() { this.op = "delete"; return this; }
    eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
    neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
    in(c: string, v: unknown[]) {
      const s = new Set(v);
      this.filters.push((r) => s.has(r[c]));
      return this;
    }
    is(c: string, v: unknown) {
      this.filters.push((r) => (r[c] ?? null) === v);
      return this;
    }
    gte() { return this; }
    lte() { return this; }
    order() { return this; }
    limit() { return this; }

    private exec(): SupabaseQueryResult<SqlRow[]> {
      const rows = this.rows();
      if (this.op === "insert") {
        const list = (
          Array.isArray(this.payload)
            ? this.payload
            : this.payload
              ? [this.payload]
              : []
        ).map((r) => structuredClone(r));
        rows.push(...list);
        return { data: list, error: null };
      }
      if (this.op === "upsert") {
        const list = Array.isArray(this.payload)
          ? this.payload
          : this.payload
            ? [this.payload]
            : [];
        for (const item of list) {
          const cloned = structuredClone(item);
          const idx = rows.findIndex((ex) =>
            this.conflictCols.every((c) => (ex[c] ?? null) === (cloned[c] ?? null))
          );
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
      return {
        data: rows
          .filter((r) => this.filters.every((fn) => fn(r)))
          .map((r) => structuredClone(r)),
        error: null,
      };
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

describe("Phase 5 Chặng 4 — Career Path [Q3], 9-Box [Q8], Succession, Delta View & PDF", () => {
  it("B1 & B5 [Q3]: Career path ladder stops strictly at CADDIE_MASTER (never GOM) and computes Delta View", () => {
    resetSandboxDatabase(MASTER_USER);

    const scoreCycleForCd01 = (
      code: string,
      startDate: string,
      endDate: string,
      score: 3 | 4
    ) => {
      const cycle = createCycleForUser(MASTER_USER, {
        code,
        name: `Kỳ ${code}`,
        cycleType: "periodic",
        periodType: "quarterly",
        startDate,
        endDate,
        initialStatus: "manager_review",
        employeeIds: ["emp-cd-01"],
      });
      const asg = listAssignmentsForCycle(MASTER_USER, cycle.id)[0];
      const detail = getAssignmentDetailForUser(LEADER_T1, asg.id);
      const responses = detail.framework.groups.flatMap((g) =>
        g.criteria.map((c) => ({
          criteriaId: c.id,
          score,
          isNa: false,
          comment: "Đánh giá định kỳ phục vụ tính Delta giữa các kỳ.",
        }))
      );
      saveAssignmentEvaluationForUser(LEADER_T1, asg.id, {
        responderType: "manager",
        responses,
        submit: true,
      });
    };

    scoreCycleForCd01("DELTA_Q3", "2026-07-01", "2026-09-30", 3);
    scoreCycleForCd01("DELTA_Q4", "2027-01-01", "2027-03-31", 4);

    const profile = getCareerPathForUser(CD01_USER, "emp-cd-01");
    expect(profile.steps).toHaveLength(7);
    expect(profile.steps[0].positionCode).toBe("CADDIE_C");
    expect(profile.steps[6].positionCode).toBe("CADDIE_MASTER");
    expect(profile.steps.some((s) => s.positionCode.includes("GOM"))).toBe(false);
    expect(profile.ceilingNote).toContain("Caddie Master");
    expect(profile.nextStepRequirements.length).toBeGreaterThan(0);

    const delta = getAssessmentDeltaForEmployee(MASTER_USER, "emp-cd-01");
    expect(delta.latestScore).toBe(4);
    expect(delta.previousScore).toBe(3);
    expect(delta.delta).toBe(1);
    expect(delta.direction).toBe("up");
  });

  it("B2 [Q8]: 9-Box, Succession & Executive Report are strictly restricted to GOM & CD Master", () => {
    resetSandboxDatabase(MASTER_USER);

    // Allowed for GOM and CD Master
    const gomOverview = getNineBoxOverviewForUser(GOM_USER);
    const masterOverview = getNineBoxOverviewForUser(MASTER_USER);
    expect(gomOverview.cards.length).toBeGreaterThan(0);
    expect(masterOverview.cards.length).toBe(gomOverview.cards.length);

    // Forbidden for all other roles
    for (const actor of [
      LEADER_T1,
      TRAINER_USER,
      ASSISTANT_USER,
      SYSADMIN_USER,
      CD01_USER,
    ]) {
      expect(() => getNineBoxOverviewForUser(actor)).toThrow(/FORBIDDEN/);
      expect(() => getSuccessionOverviewForUser(actor)).toThrow(/FORBIDDEN/);
      expect(() => getExecutiveReportDataForUser(actor)).toThrow(/FORBIDDEN/);
    }

    // Save potential & move placement with mandatory reason + audit trail
    const updatedCard = savePotentialAssessmentForUser(MASTER_USER, {
      employeeId: "emp-cd-01",
      criteriaScores: {
        POT1: 5,
        POT2: 5,
        POT3: 4,
        POT4: 5,
        POT5: 4,
        POT6: 5,
        POT7: 4,
        POT8: 5,
      },
      notes: "Thể hiện tố chất dẫn dắt tổ rất tốt",
    });
    expect(updatedCard.potentialScore).toBeGreaterThanOrEqual(4.5);
    expect(updatedCard.potentialBand).toBe("high");

    expect(() =>
      moveNineBoxPlacementForUser(MASTER_USER, {
        employeeId: "emp-cd-01",
        toBoxCode: "B9",
        reason: "abc",
      })
    ).toThrow(/Lý do điều chỉnh/);

    const moved = moveNineBoxPlacementForUser(MASTER_USER, {
      employeeId: "emp-cd-01",
      toBoxCode: "B9",
      reason: "Hội đồng hiệu chỉnh xác nhận giữ vững phong độ Top Star",
    });
    expect(moved.boxCode).toBe("B9");
    expect(moved.isManualOverride).toBe(true);

    const afterOverview = getNineBoxOverviewForUser(GOM_USER);
    expect(
      afterOverview.auditLogs.some(
        (l) => l.employeeId === "emp-cd-01" && l.toBoxCode === "B9"
      )
    ).toBe(true);
  });

  it("B3: Supports Succession nomination by CD Master, enforces GOM-only approval, and alerts zero-candidate slots", () => {
    resetSandboxDatabase(MASTER_USER);

    const initialSucc = getSuccessionOverviewForUser(MASTER_USER);
    expect(initialSucc.canApproveSuccession).toBe(false);
    expect(initialSucc.zeroCandidateCount).toBeGreaterThanOrEqual(1);

    const gomSucc = getSuccessionOverviewForUser(GOM_USER);
    expect(gomSucc.canApproveSuccession).toBe(true);

    const nominated = nominateSuccessionCandidateForUser(MASTER_USER, {
      targetPositionCode: "TEAM_LEADER",
      targetTeamId: "team-t2",
      candidateEmployeeId: "emp-cd-02",
      readiness: "ready_1_2_years",
      notes: "Có kinh nghiệm hỗ trợ Tổ 2 ổn định",
    });
    expect(nominated.status).toBe("nominated");

    // CD Master cannot final-approve
    expect(() =>
      reviewSuccessionPlanForUser(MASTER_USER, nominated.id, "approved", "Tự duyệt")
    ).toThrow(/Chỉ GOM|FORBIDDEN/);

    // GOM approves
    const approved = reviewSuccessionPlanForUser(
      GOM_USER,
      nominated.id,
      "approved",
      "GOM đồng ý đưa vào danh sách kế nhiệm chính thức"
    );
    expect(approved.status).toBe("approved");
    expect(approved.approvedBy).toBe(GOM_USER.id);
  });

  it("B4: Generates valid %PDF-1.4 buffers for Caddie Profile & Executive Reports", () => {
    resetSandboxDatabase(MASTER_USER);

    const caddieData = getCaddieProfileReportDataForUser(MASTER_USER, "emp-cd-01");
    const caddiePdf = buildCaddieProfilePdfBuffer(caddieData);
    const caddiePdfText = caddiePdf.toString("latin1");
    expect(caddiePdf.length).toBeGreaterThan(500);
    expect(caddiePdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(caddiePdfText).toContain("%%EOF");

    const execData = getExecutiveReportDataForUser(GOM_USER);
    const execPdf = buildExecutiveReportPdfBuffer(execData);
    const execPdfText = execPdf.toString("latin1");
    expect(execPdf.length).toBeGreaterThan(500);
    expect(execPdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(execPdfText).toContain("%%EOF");
  });

  it("persists Potential, 9-Box Moves & Succession via SupabaseTalentRepository", async () => {
    const { client, tables } = createFakeSupabaseForTalent();
    const repo = new SupabaseTalentRepository(async () => client);

    const overview = await repo.getNineBoxOverviewForUser(GOM_USER);
    expect(overview.cards.length).toBeGreaterThan(0);

    const card = await repo.savePotentialAssessmentForUser(MASTER_USER, {
      employeeId: "emp-cd-03",
      criteriaScores: {
        POT1: 5,
        POT2: 4,
        POT3: 5,
        POT4: 5,
        POT5: 4,
        POT6: 4,
        POT7: 4,
        POT8: 5,
      },
      notes: "Đánh giá tiềm năng Supabase test",
    });
    expect(card.potentialBand).toBe("high");
    expect(
      (tables.get("potential_assessments") ?? []).some(
        (r) => r.employee_id === "emp-cd-03"
      )
    ).toBe(true);

    const moved = await repo.moveNineBoxPlacementForUser(MASTER_USER, {
      employeeId: "emp-cd-03",
      toBoxCode: "B9",
      reason: "Điều chỉnh lên B9 sau buổi hiệu chỉnh với GOM",
    });
    expect(moved.boxCode).toBe("B9");
    expect(
      (tables.get("nine_box_audit_logs") ?? []).some(
        (r) => r.employee_id === "emp-cd-03" && r.to_box_code === "B9"
      )
    ).toBe(true);

    const plan = await repo.nominateSuccessionCandidateForUser(MASTER_USER, {
      targetPositionCode: "CADDIE_MASTER",
      candidateEmployeeId: "emp-cd-03",
      readiness: "ready_1_2_years",
      notes: "Đề xuất kế nhiệm thử nghiệm",
    });
    const reviewed = await repo.reviewSuccessionPlanForUser(
      GOM_USER,
      plan.id,
      "approved",
      "GOM phê duyệt qua Supabase repo"
    );
    expect(reviewed.status).toBe("approved");
    expect(
      (tables.get("succession_plans") ?? []).some(
        (r) => r.id === plan.id && r.status === "approved"
      )
    ).toBe(true);
    expect((tables.get("audit_logs") ?? []).length).toBeGreaterThan(0);
  });
});
