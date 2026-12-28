import type {
  AdminDashboardStats,
  EmployeeDetailResult,
  EmployeeFilterParams,
  OpsStatsFilterParams,
  PenaltyListFilterParams,
  PenaltyListResult,
  UpsertEmployeeInput,
  ValidatedExcelEmployeeRow,
} from "./repository-types";
import type {
  AttendanceMarkType,
  AttendanceMarkView,
  AuditLogEntry,
  Employee,
  EmployeeHistoryEvent,
  EmployeeViewModel,
  HistoryEventType,
  OpsStatisticsResult,
  PenaltyMode,
  PenaltyRecordView,
  PenaltyStatus,
  Position,
  ProfileChangeRequestStatus,
  ProfileChangeRequestView,
  ProfileSelfUpdatePayload,
  PublicCaddieCard,
  RoleCode,
  SessionUser,
  Team,
  UserAccount,
} from "@/types/domain";

export interface AppendAuditLogInput {
  actor: SessionUser | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  reason?: string | null;
}

export interface DataRepository {
  readonly mode: "postgres" | "supabase" | "sandbox";

  resetSandboxDatabase(actor: SessionUser): Promise<void>;
  appendAuditLog(params: AppendAuditLogInput): Promise<AuditLogEntry>;

  getOrgMetadata(): Promise<{
    teams: Team[];
    positions: Position[];
    careerPathPositions: Position[];
  }>;

  listPublicCaddies(): Promise<PublicCaddieCard[]>;

  listEmployeesForUser(
    user: SessionUser,
    filters?: EmployeeFilterParams
  ): Promise<EmployeeViewModel[]>;

  getEmployeeDetailForUser(
    user: SessionUser,
    employeeId: string
  ): Promise<EmployeeDetailResult | null>;

  createEmployeeForUser(
    user: SessionUser,
    input: UpsertEmployeeInput
  ): Promise<EmployeeViewModel>;

  updateEmployeeForUser(
    user: SessionUser,
    employeeId: string,
    input: Partial<UpsertEmployeeInput>,
    changeReason?: string
  ): Promise<EmployeeViewModel>;

  addEmployeeHistoryEventForUser(
    user: SessionUser,
    employeeId: string,
    payload: {
      eventType: HistoryEventType;
      eventDate: string;
      title: string;
      description?: string;
    }
  ): Promise<EmployeeHistoryEvent>;

  recordPenaltyForUser(
    user: SessionUser,
    input: {
      employeeId: string;
      incidentDate: string;
      violationContent: string;
      penaltyMode?: PenaltyMode;
      penaltyDays?: number;
      customHandling?: string | null;
      violationStatus?: PenaltyStatus;
      notes?: string | null;
      clientRequestId?: string | null;
    }
  ): Promise<PenaltyRecordView>;

  updatePenaltyStatusForUser(
    user: SessionUser,
    penaltyId: string,
    violationStatus: PenaltyStatus
  ): Promise<PenaltyRecordView>;

  listPenaltiesForUser(
    user: SessionUser,
    filters?: PenaltyListFilterParams
  ): Promise<PenaltyListResult>;

  addPenaltySupplementForUser(
    user: SessionUser,
    penaltyId: string,
    input: {
      supplementMode: PenaltyMode;
      additionalPenaltyDays?: number;
      customHandling?: string | null;
      reason: string;
    }
  ): Promise<PenaltyRecordView>;

  recordAttendanceMarkForUser(
    user: SessionUser,
    input: {
      employeeId: string;
      markType: AttendanceMarkType;
      markDate: string;
      swapPartnerEmployeeId?: string | null;
      note?: string | null;
      clientRequestId?: string | null;
    }
  ): Promise<AttendanceMarkView>;

  voidOpsRecordForUser(
    user: SessionUser,
    input: {
      kind: "penalty" | "attendance";
      recordId: string;
      reason: string;
    }
  ): Promise<void>;

  getOpsStatisticsForUser(
    user: SessionUser,
    filters?: OpsStatsFilterParams
  ): Promise<OpsStatisticsResult>;

  bulkImportEmployeesForUser(
    user: SessionUser,
    rows: ValidatedExcelEmployeeRow[],
    mode: "insert_only" | "upsert"
  ): Promise<{ inserted: number; updated: number }>;

  bulkSyncHireDatesForUser(
    user: SessionUser,
    updates: Array<{ employeeId: string; hireDate: string }>,
    reason?: string
  ): Promise<{ updated: number; unchanged: number }>;

  bulkTransferEmployeesForUser(
    user: SessionUser,
    input: { employeeIds: string[]; targetTeamId: string; reason: string }
  ): Promise<{ transferred: number; skipped: number }>;

  listUsersForAdmin(
    user: SessionUser
  ): Promise<Array<Omit<UserAccount, "passwordPlainDemo">>>;

  updateUserAccountForAdmin(
    actor: SessionUser,
    targetUserId: string,
    payload: {
      roles?: RoleCode[];
      scopedTeamIds?: string[];
      isActive?: boolean;
    },
    reason?: string
  ): Promise<Omit<UserAccount, "passwordPlainDemo">>;

  listAuditLogsForUser(
    user: SessionUser,
    filters?: {
      action?: string;
      search?: string;
      category?: "system" | "fees" | "all";
      limit?: number;
    }
  ): Promise<AuditLogEntry[]>;

  getAdminDashboardStats(user: SessionUser): Promise<AdminDashboardStats>;

  getRawEmployeesSnapshotForValidation(): Promise<Employee[]>;

  listProfileChangeRequestsForUser(
    user: SessionUser,
    filters?: { status?: ProfileChangeRequestStatus | "all"; employeeId?: string }
  ): Promise<ProfileChangeRequestView[]>;

  submitProfileChangeRequestForUser(
    user: SessionUser,
    input: {
      requestedFields: ProfileSelfUpdatePayload;
      note?: string | null;
    }
  ): Promise<ProfileChangeRequestView>;

  reviewProfileChangeRequestForUser(
    user: SessionUser,
    requestId: string,
    input: {
      action: "approve" | "reject";
      reviewNote?: string | null;
    }
  ): Promise<ProfileChangeRequestView>;
}
