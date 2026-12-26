import type { AppendAuditLogInput, DataRepository } from "./interface";
import {
  addEmployeeHistoryEventForUser,
  addPenaltySupplementForUser,
  appendAuditLog,
  bulkImportEmployeesForUser,
  bulkSyncHireDatesForUser,
  bulkTransferEmployeesForUser,
  createEmployeeForUser,
  getAdminDashboardStats,
  getEmployeeDetailForUser,
  getOpsStatisticsForUser,
  getOrgMetadata,
  getRawEmployeesSnapshotForValidation,
  listAuditLogsForUser,
  listEmployeesForUser,
  listPenaltiesForUser,
  listProfileChangeRequestsForUser,
  listPublicCaddies,
  listUsersForAdmin,
  recordAttendanceMarkForUser,
  recordPenaltyForUser,
  resetSandboxDatabase,
  reviewProfileChangeRequestForUser,
  submitProfileChangeRequestForUser,
  updateEmployeeForUser,
  updatePenaltyStatusForUser,
  updateUserAccountForAdmin,
  voidOpsRecordForUser,
} from "./repository";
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

export class SandboxDataRepository implements DataRepository {
  readonly mode = "sandbox" as const;

  async resetSandboxDatabase(actor: SessionUser): Promise<void> {
    resetSandboxDatabase(actor);
  }

  async appendAuditLog(params: AppendAuditLogInput): Promise<AuditLogEntry> {
    return appendAuditLog(params);
  }

  async getOrgMetadata(): Promise<{
    teams: Team[];
    positions: Position[];
    careerPathPositions: Position[];
  }> {
    return getOrgMetadata();
  }

  async listPublicCaddies(): Promise<PublicCaddieCard[]> {
    return listPublicCaddies();
  }

  async listEmployeesForUser(
    user: SessionUser,
    filters?: EmployeeFilterParams
  ): Promise<EmployeeViewModel[]> {
    return listEmployeesForUser(user, filters);
  }

  async getEmployeeDetailForUser(
    user: SessionUser,
    employeeId: string
  ): Promise<EmployeeDetailResult | null> {
    return getEmployeeDetailForUser(user, employeeId);
  }

  async createEmployeeForUser(
    user: SessionUser,
    input: UpsertEmployeeInput
  ): Promise<EmployeeViewModel> {
    return createEmployeeForUser(user, input);
  }

  async updateEmployeeForUser(
    user: SessionUser,
    employeeId: string,
    input: Partial<UpsertEmployeeInput>,
    changeReason?: string
  ): Promise<EmployeeViewModel> {
    return updateEmployeeForUser(user, employeeId, input, changeReason);
  }

  async addEmployeeHistoryEventForUser(
    user: SessionUser,
    employeeId: string,
    payload: {
      eventType: HistoryEventType;
      eventDate: string;
      title: string;
      description?: string;
    }
  ): Promise<EmployeeHistoryEvent> {
    return addEmployeeHistoryEventForUser(user, employeeId, payload);
  }

  async recordPenaltyForUser(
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
  ): Promise<PenaltyRecordView> {
    return recordPenaltyForUser(user, input);
  }

  async updatePenaltyStatusForUser(
    user: SessionUser,
    penaltyId: string,
    violationStatus: PenaltyStatus
  ): Promise<PenaltyRecordView> {
    return updatePenaltyStatusForUser(user, penaltyId, violationStatus);
  }

  async listPenaltiesForUser(
    user: SessionUser,
    filters?: PenaltyListFilterParams
  ): Promise<PenaltyListResult> {
    return listPenaltiesForUser(user, filters);
  }

  async addPenaltySupplementForUser(
    user: SessionUser,
    penaltyId: string,
    input: {
      supplementMode: PenaltyMode;
      additionalPenaltyDays?: number;
      customHandling?: string | null;
      reason: string;
    }
  ): Promise<PenaltyRecordView> {
    return addPenaltySupplementForUser(user, penaltyId, input);
  }

  async recordAttendanceMarkForUser(
    user: SessionUser,
    input: {
      employeeId: string;
      markType: AttendanceMarkType;
      markDate: string;
      swapPartnerEmployeeId?: string | null;
      note?: string | null;
      clientRequestId?: string | null;
    }
  ): Promise<AttendanceMarkView> {
    return recordAttendanceMarkForUser(user, input);
  }

  async voidOpsRecordForUser(
    user: SessionUser,
    input: {
      kind: "penalty" | "attendance";
      recordId: string;
      reason: string;
    }
  ): Promise<void> {
    voidOpsRecordForUser(user, input);
  }

  async getOpsStatisticsForUser(
    user: SessionUser,
    filters?: OpsStatsFilterParams
  ): Promise<OpsStatisticsResult> {
    return getOpsStatisticsForUser(user, filters);
  }

  async bulkImportEmployeesForUser(
    user: SessionUser,
    rows: ValidatedExcelEmployeeRow[],
    mode: "insert_only" | "upsert"
  ): Promise<{ inserted: number; updated: number }> {
    return bulkImportEmployeesForUser(user, rows, mode);
  }

  async bulkSyncHireDatesForUser(
    user: SessionUser,
    updates: Array<{ employeeId: string; hireDate: string }>,
    reason?: string
  ): Promise<{ updated: number; unchanged: number }> {
    return bulkSyncHireDatesForUser(user, updates, reason);
  }

  async bulkTransferEmployeesForUser(
    user: SessionUser,
    input: { employeeIds: string[]; targetTeamId: string; reason: string }
  ): Promise<{ transferred: number; skipped: number }> {
    return bulkTransferEmployeesForUser(user, input);
  }

  async listUsersForAdmin(
    user: SessionUser
  ): Promise<Array<Omit<UserAccount, "passwordPlainDemo">>> {
    return listUsersForAdmin(user);
  }

  async updateUserAccountForAdmin(
    actor: SessionUser,
    targetUserId: string,
    payload: {
      roles?: RoleCode[];
      scopedTeamIds?: string[];
      isActive?: boolean;
    },
    reason?: string
  ): Promise<Omit<UserAccount, "passwordPlainDemo">> {
    return updateUserAccountForAdmin(actor, targetUserId, payload, reason);
  }

  async listAuditLogsForUser(
    user: SessionUser,
    filters?: {
      action?: string;
      search?: string;
      category?: "system" | "fees" | "all";
      limit?: number;
    }
  ): Promise<AuditLogEntry[]> {
    return listAuditLogsForUser(user, filters);
  }

  async getAdminDashboardStats(
    user: SessionUser
  ): Promise<AdminDashboardStats> {
    return getAdminDashboardStats(user);
  }

  async getRawEmployeesSnapshotForValidation(): Promise<Employee[]> {
    return getRawEmployeesSnapshotForValidation();
  }

  async listProfileChangeRequestsForUser(
    user: SessionUser,
    filters?: { status?: ProfileChangeRequestStatus | "all"; employeeId?: string }
  ): Promise<ProfileChangeRequestView[]> {
    return listProfileChangeRequestsForUser(user, filters);
  }

  async submitProfileChangeRequestForUser(
    user: SessionUser,
    input: {
      requestedFields: ProfileSelfUpdatePayload;
      note?: string | null;
    }
  ): Promise<ProfileChangeRequestView> {
    return submitProfileChangeRequestForUser(user, input);
  }

  async reviewProfileChangeRequestForUser(
    user: SessionUser,
    requestId: string,
    input: {
      action: "approve" | "reject";
      reviewNote?: string | null;
    }
  ): Promise<ProfileChangeRequestView> {
    return reviewProfileChangeRequestForUser(user, requestId, input);
  }
}
