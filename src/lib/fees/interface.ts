import type {
  FeeCategory,
  FeeEntryView,
  FeeHoles,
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

export interface FeeGuestReportQueryFilters {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  teamId?: string;
}

export interface FeeGuestReportRosterItem {
  employeeId: string;
  fullName: string;
  cdCode: string | null;
  employeeCode: string;
  teamCode: string | null;
  positionCode: string;
}

export interface FeeGuestReportEntryItem {
  id: string;
  employeeId: string;
  feeDate: string; // YYYY-MM-DD
  feeCategory: FeeCategory;
  holes: FeeHoles;
  feeValue: number;
  guestName: string | null;
  bdcLast4: string | null;
  cartNumber: string | null;
  note: string | null;
  recordedByName: string;
  createdAt: string;
}

export interface FeeGuestReportData {
  startDate: string;
  endDate: string;
  roster: FeeGuestReportRosterItem[];
  entries: FeeGuestReportEntryItem[];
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

  getDailyGuestReportForUser(
    actor: SessionUser,
    filters: FeeGuestReportQueryFilters
  ): Promise<FeeGuestReportData>;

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
