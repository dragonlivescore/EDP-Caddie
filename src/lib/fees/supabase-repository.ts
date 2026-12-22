import type {
  FeePeriodQueryFilters,
  FeeRepository,
  SetFeePeriodStatusInput,
  SignFeeInput,
  VoidFeeInput,
} from "./interface";
import {
  getFeePeriodOverviewForUser,
  recordFeeExportAudit,
  setFeePeriodStatusForUser,
  signFeeForUser,
  voidFeeEntryForUser,
} from "./repository";
import { feeEntryToRow, feePeriodToRow } from "./supabase-mappers";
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
  FeeEntryView,
  FeePeriodOverview,
  FeePeriodRecord,
  SessionUser,
} from "@/types/domain";

export class SupabaseFeeRepository implements FeeRepository {
  readonly mode = "supabase" as const;

  constructor(private readonly customClientFactory?: SupabaseClientFactory) {}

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
      privateDetails: true,
      fees: true,
    });

    const prevEntryById = new Map(
      snapshot.feeEntries.map((e) => [e.id, JSON.stringify(e)])
    );
    const prevPeriodById = new Map(
      snapshot.feePeriods.map((p) => [p.id, JSON.stringify(p)])
    );
    const prevAuditIds = new Set(snapshot.auditLogs.map((a) => a.id));

    const result = runWithDbSnapshot(snapshot, () => fn(snapshot));

    const newEntries = snapshot.feeEntries.filter(
      (e) => !prevEntryById.has(e.id)
    );
    await insertRows(client, "fee_entries", newEntries.map(feeEntryToRow));

    for (const entry of snapshot.feeEntries) {
      const prev = prevEntryById.get(entry.id);
      if (prev && prev !== JSON.stringify(entry)) {
        await updateRowById(client, "fee_entries", entry.id, {
          is_voided: entry.isVoided,
          void_reason: entry.voidReason,
          voided_by: entry.voidedBy,
          voided_at: entry.voidedAt,
          updated_at: entry.updatedAt,
        });
      }
    }

    const changedPeriods = snapshot.feePeriods.filter(
      (p) =>
        !prevPeriodById.has(p.id) ||
        prevPeriodById.get(p.id) !== JSON.stringify(p)
    );
    await upsertRows(
      client,
      "fee_periods",
      changedPeriods.map(feePeriodToRow),
      "period_code"
    );

    const newAudits = snapshot.auditLogs.filter((a) => !prevAuditIds.has(a.id));
    await insertRows(client, "audit_logs", newAudits.map(auditLogToRow));

    return result;
  }

  async getFeePeriodOverviewForUser(
    actor: SessionUser,
    filters?: FeePeriodQueryFilters
  ): Promise<FeePeriodOverview> {
    const client = await this.getClient();
    const snapshot = await loadSnapshotFromSupabase(client, {
      org: true,
      employees: true,
      privateDetails: true,
      fees: true,
    });
    return runWithDbSnapshot(snapshot, () =>
      getFeePeriodOverviewForUser(actor, filters)
    );
  }

  async signFeeForUser(
    actor: SessionUser,
    input: SignFeeInput
  ): Promise<FeeEntryView> {
    return this.runMutation(() => signFeeForUser(actor, input));
  }

  async voidFeeEntryForUser(
    actor: SessionUser,
    input: VoidFeeInput
  ): Promise<FeeEntryView> {
    return this.runMutation(() => voidFeeEntryForUser(actor, input));
  }

  async setFeePeriodStatusForUser(
    actor: SessionUser,
    input: SetFeePeriodStatusInput
  ): Promise<FeePeriodRecord> {
    return this.runMutation(() => setFeePeriodStatusForUser(actor, input));
  }

  async recordFeeExportAudit(
    actor: SessionUser,
    meta: { periodCode: string; teamId?: string | null; rowCount: number }
  ): Promise<void> {
    await this.runMutation(() => {
      recordFeeExportAudit(actor, meta);
    });
  }
}
