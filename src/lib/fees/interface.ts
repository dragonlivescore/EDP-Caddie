import type {
  FeeCategory,
  FeeEntryView,
  FeePeriodOverview,
  FeePeriodRecord,
  FeePeriodStatus,
  SessionUser,
} from "@/types/domain";

export interface FeePeriodQueryFilters {
  periodCode?: string;
  teamId?: string;
  category?: FeeCategory;
  employeeId?: string;
  includeVoided?: boolean;
}

export interface SignFeeInput {
  employeeId?: string;
  cdCode?: string;
  feeDate: string; // YYYY-MM-DD
  feeCategory: FeeCategory;
  holes: number;
  note?: string | null;
  guestName?: string | null;
  bdcLast4?: string | null;
  cartNumber?: string | null;
  clientRequestId?: string | null;
}

export interface VoidFeeInput {
  entryId: string;
  reason: string;
}

export interface SetFeePeriodStatusInput {
  periodCode: string;
  status: FeePeriodStatus;
  reason?: string | null;
}

export interface FeeRepository {
  readonly mode: "sandbox" | "supabase";

  getFeePeriodOverviewForUser(
    actor: SessionUser,
    filters?: FeePeriodQueryFilters
  ): Promise<FeePeriodOverview>;

  signFeeForUser(
    actor: SessionUser,
    input: SignFeeInput
  ): Promise<FeeEntryView>;

  voidFeeEntryForUser(
    actor: SessionUser,
    input: VoidFeeInput
  ): Promise<FeeEntryView>;

  setFeePeriodStatusForUser(
    actor: SessionUser,
    input: SetFeePeriodStatusInput
  ): Promise<FeePeriodRecord>;

  recordFeeExportAudit(
    actor: SessionUser,
    meta: { periodCode: string; teamId?: string | null; rowCount: number }
  ): Promise<void>;
}
