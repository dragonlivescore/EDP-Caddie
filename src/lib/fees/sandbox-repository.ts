import type {
  FeeDayEntriesQueryFilters,
  FeeDayEntriesResult,
  FeeGuestReportData,
  FeeGuestReportQueryFilters,
  FeePageBootstrapData,
  FeePeriodQueryFilters,
  FeeRepository,
  SetFeePeriodStatusInput,
  SignFeeInput,
  UpdateFeeInput,
  VoidFeeInput,
} from "./interface";
import {
  getDailyGuestReportForUser,
  getFeeDayEntriesForUser,
  getFeePageBootstrapForUser,
  getFeePeriodOverviewForUser,
  recordFeeExportAudit,
  setFeePeriodStatusForUser,
  signFeeForUser,
  updateFeeEntryForUser,
  voidFeeEntryForUser,
} from "./repository";
import type {
  FeeEntryView,
  FeePeriodOverview,
  FeePeriodRecord,
  SessionUser,
} from "@/types/domain";

export class SandboxFeeRepository implements FeeRepository {
  readonly mode = "sandbox" as const;

  async getFeePeriodOverviewForUser(
    actor: SessionUser,
    filters?: FeePeriodQueryFilters
  ): Promise<FeePeriodOverview> {
    return getFeePeriodOverviewForUser(actor, filters);
  }

  async getFeeDayEntriesForUser(
    actor: SessionUser,
    filters: FeeDayEntriesQueryFilters
  ): Promise<FeeDayEntriesResult> {
    return getFeeDayEntriesForUser(actor, filters);
  }

  async getFeePageBootstrapForUser(
    actor: SessionUser,
    periodCode?: string,
    selectedDate?: string | null
  ): Promise<FeePageBootstrapData> {
    return getFeePageBootstrapForUser(actor, periodCode, selectedDate);
  }

  async getDailyGuestReportForUser(
    actor: SessionUser,
    filters: FeeGuestReportQueryFilters
  ): Promise<FeeGuestReportData> {
    return getDailyGuestReportForUser(actor, filters);
  }

  async signFeeForUser(
    actor: SessionUser,
    input: SignFeeInput
  ): Promise<FeeEntryView> {
    return signFeeForUser(actor, input);
  }

  async voidFeeEntryForUser(
    actor: SessionUser,
    input: VoidFeeInput
  ): Promise<FeeEntryView> {
    return voidFeeEntryForUser(actor, input);
  }

  async updateFeeEntryForUser(
    actor: SessionUser,
    input: UpdateFeeInput
  ): Promise<FeeEntryView> {
    return updateFeeEntryForUser(actor, input);
  }

  async setFeePeriodStatusForUser(
    actor: SessionUser,
    input: SetFeePeriodStatusInput
  ): Promise<FeePeriodRecord> {
    return setFeePeriodStatusForUser(actor, input);
  }

  async recordFeeExportAudit(
    actor: SessionUser,
    meta: { periodCode: string; teamId?: string | null; rowCount: number }
  ): Promise<void> {
    recordFeeExportAudit(actor, meta);
  }
}
