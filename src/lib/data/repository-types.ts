import type {
  CaddieGrade,
  ContractType,
  EmployeeHistoryEvent,
  EmployeeViewModel,
  EmploymentStatus,
  LanguageSkill,
  OpsStatisticsResult,
  PenaltyRecordView,
  PenaltyStatus,
  ReportingLine,
} from "@/types/domain";

export interface EmployeeFilterParams {
  search?: string;
  teamId?: string;
  contractType?: ContractType | "all";
  caddieGrade?: CaddieGrade | "all";
  status?: EmploymentStatus | "all";
  onlyCaddies?: boolean;
}

export interface UpsertEmployeeInput {
  employeeCode?: string;
  cdCode?: string | null;
  fullName: string;
  avatarUrl?: string | null;
  hireDate: string;
  teamId: string | null;
  positionId: string;
  contractType: ContractType;
  contractEndDate?: string | null;
  contractLabel?: string | null;
  caddieGrade: CaddieGrade | null;
  employmentStatus: EmploymentStatus;
  educationLevel?: string | null;
  languages?: LanguageSkill[];
  personalityTags?: string[];
  isPublicListed?: boolean;
  privateDetails?: {
    dateOfBirth?: string | null;
    gender?: string | null;
    phone?: string | null;
    personalEmail?: string | null;
    nationalIdMasked?: string | null;
    address?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    adminNotes?: string | null;
  };
}

export interface OpsStatsFilterParams {
  month?: string;
  fromDate?: string;
  toDate?: string;
  teamId?: string;
  employeeId?: string;
  search?: string;
  includeVoided?: boolean;
}

export interface PenaltyListFilterParams {
  search?: string;
  status?: PenaltyStatus | "all";
  teamId?: string;
  employeeId?: string;
  month?: string;
  fromDate?: string;
  toDate?: string;
  includeVoided?: boolean;
}

export interface PenaltyStatusCounts {
  all: number;
  pending: number;
  resolved: number;
  report_submitted: number;
  report_missing: number;
}

export interface PenaltyListResult {
  items: PenaltyRecordView[];
  total: number;
  totalPenaltyDays: number;
  statusCounts: PenaltyStatusCounts;
  fromDate: string | null;
  toDate: string | null;
}

export interface ValidatedExcelEmployeeRow {
  rowNumber: number;
  employeeCode: string;
  cdCode: string | null;
  fullName: string;
  hireDate: string;
  teamId: string | null;
  positionId: string;
  contractType: ContractType;
  caddieGrade: CaddieGrade | null;
  employmentStatus: EmploymentStatus;
  languages: LanguageSkill[];
  personalityTags: string[];
  phone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  isPublicListed: boolean;
}

export interface EmployeeDetailResult {
  employee: EmployeeViewModel;
  history: EmployeeHistoryEvent[];
  reportingLines: Array<
    ReportingLine & { managerName: string; managerCode: string }
  >;
  directReportsCount: number;
}

export interface AdminDashboardStats {
  totalVisibleEmployees: number;
  totalVisibleCaddies: number;
  activeCaddies: number;
  probationCaddies: number;
  fullTime: number;
  partTime: number;
  byTeam: Array<{
    teamId: string | null;
    code: string;
    name: string;
    total: number;
    gradeA: number;
    gradeB: number;
    gradeC: number;
    fullTime: number;
    partTime: number;
    avgScore: number | null;
    penaltyCount: number;
    totalPenaltyDays: number;
    leaveCount: number;
    shiftSwapCount: number;
    caddieChangeCount: number;
    guestRequestedChangeCount: number;
    selfRequestedChangeCount: number;
  }>;
  byGrade: Array<{
    grade: CaddieGrade;
    count: number;
  }>;
  opsCurrentMonth: OpsStatisticsResult["totals"] & {
    monthKey: string;
    monthLabel: string;
    todayPenalties: number;
    todayLeaves: number;
    todaySwaps: number;
    todayCaddieChanges: number;
  };
  opsMonthlyTrend: OpsStatisticsResult["monthlyTrend"];
  pendingPenaltySupplementsCount: number;
  topAlertCaddies: OpsStatisticsResult["byCaddie"];
  birthdaysThisMonth: {
    monthNumber: number;
    totalWithDob: number;
    missingDobCount: number;
    items: Array<{
      employeeId: string;
      cdCode: string | null;
      employeeCode: string;
      fullName: string;
      teamName: string | null;
      day: number;
      month: number;
      isToday: boolean;
    }>;
  };
  contractsExpiring: {
    expiredCount: number;
    expiringSoonCount: number;
    upcomingCount: number;
    totalWithEndDate: number;
    items: Array<{
      employeeId: string;
      cdCode: string | null;
      employeeCode: string;
      fullName: string;
      teamName: string | null;
      contractLabel: string | null;
      contractEndDate: string;
      daysLeft: number;
      status: "expired" | "expiring_soon" | "upcoming";
    }>;
  };
  recentAuditCount: number | null;
}
