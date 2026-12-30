import type {
  FeeCategory,
  FeeEntryView,
  FeeHoles,
  FeePeriodOverview,
  FeePeriodRecord,
  FeePeriodStatus,
  SessionUser,
  Team,
} from "@/types/domain";

export interface FeeCaddieOptionItem {
  id: string;
  cdCode: string | null;
  employeeCode: string;
  fullName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
}

/**
 * Dữ liệu bootstrap nhẹ cho SSR trang /admin/fees (1 snapshot Supabase duy nhất).
 * Lưu ý: `overview.byCaddie[i].gender` có thể là `null` trên đường bootstrap (không tải PII);
 * luồng xuất Excel 3 bảng luôn gọi `getFeePeriodOverviewForUser` đầy đủ.
 */
export interface FeePageBootstrapData {
  overview: FeePeriodOverview;
  teams: Team[];
  activeCaddies: FeeCaddieOptionItem[];
}

export interface FeePeriodQueryFilters {
  periodCode?: string;
  teamId?: string;
  category?: FeeCategory;
  employeeId?: string;
  includeVoided?: boolean;
  /**
   * Nếu truyền YYYY-MM-DD: chỉ trả về `entries` của đúng ngày đó (tối ưu payload & DB),
   * trong khi `totals`, `byDate`, `byCaddie` vẫn tổng hợp đủ toàn kỳ.
   * Nếu bỏ trống hoặc "all": trả toàn bộ `entries` trong kỳ.
   */
  selectedDate?: string | null;
}

export interface FeeDayEntriesQueryFilters {
  periodCode?: string;
  feeDate: string; // YYYY-MM-DD
  teamId?: string;
  employeeId?: string;
  includeVoided?: boolean;
}

export interface FeeDayEntriesResult {
  periodCode: string;
  selectedDate: string;
  entries: FeeEntryView[];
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

export interface UpdateFeeInput {
  entryId: string;
  feeDate: string; // YYYY-MM-DD
  feeCategory: FeeCategory;
  holes: number;
  note?: string | null;
  guestName?: string | null;
  bdcLast4?: string | null;
  cartNumber?: string | null;
}

export interface SetFeePeriodStatusInput {
  periodCode: string;
  status: FeePeriodStatus;
  reason?: string | null;
}

export interface FeeRepository {
  readonly mode: "postgres" | "supabase" | "sandbox";

  getFeePeriodOverviewForUser(
    actor: SessionUser,
    filters?: FeePeriodQueryFilters
  ): Promise<FeePeriodOverview>;

  getFeeDayEntriesForUser(
    actor: SessionUser,
    filters: FeeDayEntriesQueryFilters
  ): Promise<FeeDayEntriesResult>;

  getFeePageBootstrapForUser(
    actor: SessionUser,
    periodCode?: string,
    selectedDate?: string | null
  ): Promise<FeePageBootstrapData>;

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

  updateFeeEntryForUser(
    actor: SessionUser,
    input: UpdateFeeInput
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
