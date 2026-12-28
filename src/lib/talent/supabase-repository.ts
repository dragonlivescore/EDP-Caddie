import type {
  CaddieProfileReportData,
  ExecutiveReportData,
  NineBoxOverviewResult,
  SuccessionOverviewResult,
  TalentRepository,
} from "./interface";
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
} from "./repository";
import {
  nineBoxAuditLogToRow,
  nineBoxPlacementToRow,
  potentialAssessmentToRow,
  successionPlanToRow,
} from "./supabase-mappers";
import { runWithDbSnapshot } from "@/lib/data/repository";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import { auditLogToRow } from "@/lib/data/supabase-mappers";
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
  AssessmentDeltaView,
  CareerPathProfile,
  NineBoxCardView,
  NineBoxCode,
  PotentialCriterionCode,
  SessionUser,
  SuccessionPlanView,
  SuccessionReadiness,
  SuccessionTargetPositionCode,
} from "@/types/domain";

export class SupabaseTalentRepository implements TalentRepository {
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

  private async runMutation<T>(fn: (snapshot: SandboxDatabase) => T): Promise<T> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      assessments: true,
      talent: true,
    });

    const prevPaById = new Map(
      snapshot.potentialAssessments.map((p) => [p.id, JSON.stringify(p)])
    );
    const prevNbById = new Map(
      snapshot.nineBoxPlacements.map((n) => [n.id, JSON.stringify(n)])
    );
    const prevLogIds = new Set(snapshot.nineBoxAuditLogs.map((l) => l.id));
    const prevSuccById = new Map(
      snapshot.successionPlans.map((s) => [s.id, JSON.stringify(s)])
    );
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () => fn(snapshot));

    const changedPas = snapshot.potentialAssessments.filter(
      (p) => !prevPaById.has(p.id) || prevPaById.get(p.id) !== JSON.stringify(p)
    );
    await upsertRows(
      client,
      "potential_assessments",
      changedPas.map(potentialAssessmentToRow),
      "employee_id,cycle_id"
    );

    const changedNbs = snapshot.nineBoxPlacements.filter(
      (n) => !prevNbById.has(n.id) || prevNbById.get(n.id) !== JSON.stringify(n)
    );
    await upsertRows(
      client,
      "nine_box_placements",
      changedNbs.map(nineBoxPlacementToRow),
      "employee_id,cycle_id"
    );

    const newLogs = snapshot.nineBoxAuditLogs.filter(
      (l) => !prevLogIds.has(l.id)
    );
    await insertRows(
      client,
      "nine_box_audit_logs",
      newLogs.map(nineBoxAuditLogToRow)
    );

    const newSucc = snapshot.successionPlans.filter(
      (s) => !prevSuccById.has(s.id)
    );
    await insertRows(
      client,
      "succession_plans",
      newSucc.map(successionPlanToRow)
    );
    for (const sp of snapshot.successionPlans) {
      const prev = prevSuccById.get(sp.id);
      if (prev && prev !== JSON.stringify(sp)) {
        await updateRowById(
          client,
          "succession_plans",
          sp.id,
          successionPlanToRow(sp)
        );
      }
    }

    const newAudits = snapshot.auditLogs.filter((a) => !prevAuditIds.has(a.id));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return result;
  }

  async getAssessmentDeltaForEmployee(
    actor: SessionUser,
    employeeId: string
  ): Promise<AssessmentDeltaView> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      skipDepartments: true,
      employees: true,
      assessmentsLight: true,
      assessmentsEmployeeId: employeeId,
    });
    return runWithDbSnapshot(snapshot, () =>
      getAssessmentDeltaForEmployee(actor, employeeId)
    );
  }

  async getCareerPathForUser(
    actor: SessionUser,
    employeeId: string
  ): Promise<CareerPathProfile> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      skipDepartments: true,
      employees: true,
      ops: true,
      opsFilter: {
        employeeId,
        skipAttendance: true,
      },
      assessmentsLight: true,
      assessmentsEmployeeId: employeeId,
      idpCoursesOnly: true,
      idpEmployeeId: employeeId,
    });
    return runWithDbSnapshot(snapshot, () =>
      getCareerPathForUser(actor, employeeId)
    );
  }

  async getNineBoxOverviewForUser(
    actor: SessionUser,
    filters?: { teamId?: string; grade?: string; search?: string }
  ): Promise<NineBoxOverviewResult> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      skipDepartments: true,
      employees: true,
      assessmentsLight: true,
      talent: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      getNineBoxOverviewForUser(actor, filters)
    );
  }

  async savePotentialAssessmentForUser(
    actor: SessionUser,
    input: {
      employeeId: string;
      cycleId?: string | null;
      criteriaScores: Record<PotentialCriterionCode, 1 | 2 | 3 | 4 | 5>;
      notes?: string | null;
    }
  ): Promise<NineBoxCardView> {
    return this.runMutation(() => savePotentialAssessmentForUser(actor, input));
  }

  async moveNineBoxPlacementForUser(
    actor: SessionUser,
    input: {
      employeeId: string;
      toBoxCode: NineBoxCode;
      reason: string;
    }
  ): Promise<NineBoxCardView> {
    return this.runMutation(() => moveNineBoxPlacementForUser(actor, input));
  }

  async getSuccessionOverviewForUser(
    actor: SessionUser
  ): Promise<SuccessionOverviewResult> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      skipDepartments: true,
      employees: true,
      assessmentsLight: true,
      talent: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      getSuccessionOverviewForUser(actor)
    );
  }

  async nominateSuccessionCandidateForUser(
    actor: SessionUser,
    input: {
      targetPositionCode: SuccessionTargetPositionCode;
      targetTeamId?: string | null;
      candidateEmployeeId: string;
      readiness: SuccessionReadiness;
      notes?: string | null;
    }
  ): Promise<SuccessionPlanView> {
    return this.runMutation(() =>
      nominateSuccessionCandidateForUser(actor, input)
    );
  }

  async reviewSuccessionPlanForUser(
    actor: SessionUser,
    planId: string,
    decision: "approved" | "rejected",
    note?: string
  ): Promise<SuccessionPlanView> {
    return this.runMutation(() =>
      reviewSuccessionPlanForUser(actor, planId, decision, note)
    );
  }

  async getCaddieProfileReportDataForUser(
    actor: SessionUser,
    employeeId: string
  ): Promise<CaddieProfileReportData> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      privateDetails: true,
      reportingLines: true,
      history: true,
      ops: true,
      assessments: true,
      idp: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      getCaddieProfileReportDataForUser(actor, employeeId)
    );
  }

  async getExecutiveReportDataForUser(
    actor: SessionUser
  ): Promise<ExecutiveReportData> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      skipDepartments: true,
      employees: true,
      assessmentsLight: true,
      talent: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      getExecutiveReportDataForUser(actor)
    );
  }
}
