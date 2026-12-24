import type {
  FeeCategory,
  FeeEntry,
  FeeHoles,
  FeePeriodRecord,
  FeePeriodStatus,
  RoleCode,
} from "@/types/domain";
import type { SqlRow } from "@/lib/data/supabase-mappers";

function str(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback;
}

function nullableStr(val: unknown): string | null {
  return typeof val === "string" && val.length > 0 ? val : null;
}

function num(val: unknown, fallback = 0): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function bool(val: unknown, fallback = false): boolean {
  return typeof val === "boolean" ? val : fallback;
}

export function rowToFeeEntry(row: SqlRow): FeeEntry {
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    cdCodeSnapshot: nullableStr(row.cd_code_snapshot),
    feeDate: str(row.fee_date).slice(0, 10),
    feeCategory: str(row.fee_category, "daily") as FeeCategory,
    holes: num(row.holes, 18) as FeeHoles,
    feeValue: num(row.fee_value, 1),
    note: nullableStr(row.note),
    guestName: nullableStr(row.guest_name),
    bdcLast4: nullableStr(row.bdc_last4),
    cartNumber: nullableStr(row.cart_number),
    recordedBy: nullableStr(row.recorded_by),
    recordedByName: str(row.recorded_by_name, "Hệ thống"),
    recordedByRole: str(row.recorded_by_role, "system") as RoleCode | "system",
    isVoided: bool(row.is_voided, false),
    voidReason: nullableStr(row.void_reason),
    voidedBy: nullableStr(row.voided_by),
    voidedAt: nullableStr(row.voided_at),
    clientRequestId: nullableStr(row.client_request_id),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function feeEntryToRow(entry: FeeEntry): SqlRow {
  return {
    id: entry.id,
    employee_id: entry.employeeId,
    cd_code_snapshot: entry.cdCodeSnapshot,
    fee_date: entry.feeDate,
    fee_category: entry.feeCategory,
    holes: entry.holes,
    fee_value: entry.feeValue,
    note: entry.note,
    guest_name: entry.guestName ?? null,
    bdc_last4: entry.bdcLast4 ?? null,
    cart_number: entry.cartNumber ?? null,
    recorded_by: entry.recordedBy,
    recorded_by_name: entry.recordedByName,
    recorded_by_role: entry.recordedByRole,
    is_voided: entry.isVoided,
    void_reason: entry.voidReason,
    voided_by: entry.voidedBy,
    voided_at: entry.voidedAt,
    client_request_id: entry.clientRequestId ?? null,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt,
  };
}

export function rowToFeePeriod(row: SqlRow): FeePeriodRecord {
  return {
    id: str(row.id),
    periodCode: str(row.period_code),
    startDate: str(row.start_date).slice(0, 10),
    endDate: str(row.end_date).slice(0, 10),
    status: str(row.status, "open") as FeePeriodStatus,
    lockedBy: nullableStr(row.locked_by),
    lockedByName: nullableStr(row.locked_by_name),
    lockedAt: nullableStr(row.locked_at),
    unlockReason: nullableStr(row.unlock_reason),
    updatedAt: str(row.updated_at),
  };
}

export function feePeriodToRow(period: FeePeriodRecord): SqlRow {
  return {
    id: period.id,
    period_code: period.periodCode,
    start_date: period.startDate,
    end_date: period.endDate,
    status: period.status,
    locked_by: period.lockedBy,
    locked_by_name: period.lockedByName,
    locked_at: period.lockedAt,
    unlock_reason: period.unlockReason,
    updated_at: period.updatedAt,
  };
}
