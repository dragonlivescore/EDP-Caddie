import crypto from "node:crypto";
import type {
  FeeCaddieOptionItem,
  FeeDayEntriesQueryFilters,
  FeeDayEntriesResult,
  FeeGuestReportData,
  FeeGuestReportEntryItem,
  FeeGuestReportQueryFilters,
  FeeGuestReportRosterItem,
  FeePageBootstrapData,
  FeePeriodQueryFilters,
  SetFeePeriodStatusInput,
  SignFeeInput,
  UpdateFeeInput,
  VoidFeeInput,
} from "./interface";
import {
  BOOKING_NIGHT_FLAT_FEE_VALUE,
  FEE_CATEGORY_META,
  SELF_VOID_WINDOW_MINUTES,
  getFeePeriodByKey,
  getFeePeriodForDate,
  getTodayIsoVietnam,
  holesToFeeValue,
  isBookingFeeCategory,
  isNightFeeCategory,
  isWithinSelfSignWindow,
  isWithinSelfVoidWindow,
  parseStrictFeePeriodKey,
} from "./period";
import { computePersonalFeeRankFromEntries } from "./personal-rank";
import {
  appendAuditLog,
  loadSandboxDb,
  saveSandboxDb,
} from "@/lib/data/repository";
import { appendSystemAlertNotification } from "@/lib/notifications/system-alerts";
import type { SandboxDatabase } from "@/lib/data/seed-200";
import {
  canEditFeeRecord,
  canManageFeePeriods,
  canReadFeesForEmployee,
  canSignAnyFeeForEmployee,
  canSignSelfFee,
  canVoidFeeRecord,
} from "@/lib/rbac/permissions";
import {
  compareVietnamese,
  isValidIsoCalendarDate,
  normalizeCdCode,
  sortCdCodeAsc,
} from "@/lib/utils";
import type {
  Employee,
  FeeCaddiePeriodSummary,
  FeeCategory,
  FeeDailySummary,
  FeeEntry,
  FeeEntryView,
  FeeHoles,
  FeePeriodOverview,
  FeePeriodRecord,
  SessionUser,
  Team,
} from "@/types/domain";

const VALID_CATEGORIES = new Set<FeeCategory>([
  "daily",
  "booking",
  "night",
  "booking_night",
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function teamSortRank(teamCode: string | null): number {
  if (!teamCode) return 999;
  const m = teamCode.match(/^T(\d+)$/i);
  if (m) return Number(m[1]);
  if (teamCode.toUpperCase() === "OPS") return 90;
  if (teamCode.toUpperCase() === "TRN") return 91;
  return 200;
}

function isAssistantTeam(team: Team | null | undefined): boolean {
  if (!team) return false;
  return (
    team.teamType === "assistant_squad" ||
    team.code.toUpperCase() === "ASSISTANT_TEAM"
  );
}

function getAssistantUserIdSet(db: SandboxDatabase): Set<string> {
  const ids = new Set<string>(db.assistantUserIds ?? []);
  for (const u of db.users) {
    if (u.isActive !== false && u.roles.includes("caddy_assistant")) {
      ids.add(u.id);
    }
  }
  return ids;
}

function doesEmployeeMatchTeamFilter(
  emp: Employee,
  filterTeamId: string | undefined,
  teamMap: Map<string, Team>,
  posMap: Map<string, { code: string }>,
  assistantUserIds: Set<string>
): boolean {
  if (!filterTeamId) return true;
  if (emp.teamId === filterTeamId) return true;
  const selectedTeam = teamMap.get(filterTeamId);
  if (isAssistantTeam(selectedTeam)) {
    const pos = posMap.get(emp.positionId);
    if (pos?.code === "CADDIE_ASSISTANT") return true;
    if (emp.userId && assistantUserIds.has(emp.userId)) return true;
  }
  return false;
}

function positionContractSortRank(
  positionCode: string,
  contractType: string
): number {
  if (positionCode === "TEAM_LEADER") return 0;
  if (positionCode === "SECRETARY") return 1;
  if (positionCode === "CADDIE_ASSISTANT") return 2;
  if (positionCode === "CADDIE_TRAINER") return 3;
  if (contractType === "full_time") return 4;
  return 5;
}

function getEffectivePeriodRecord(
  db: SandboxDatabase,
  periodCode: string
): FeePeriodRecord {
  const resolved = getFeePeriodByKey(periodCode);
  const existing = db.feePeriods.find((p) => p.periodCode === resolved.periodCode);
  if (existing) return existing;
  return {
    id: `virtual-period-${resolved.periodCode}`,
    periodCode: resolved.periodCode,
    startDate: resolved.startDate,
    endDate: resolved.endDate,
    status: "open",
    lockedBy: null,
    lockedByName: null,
    lockedAt: null,
    unlockReason: null,
    updatedAt: new Date().toISOString(),
  };
}

function isDateInLockedPeriod(db: SandboxDatabase, feeDate: string): {
  locked: boolean;
  periodLabel: string;
  rangeLabel: string;
  periodCode: string;
} {
  const resolved = getFeePeriodForDate(feeDate);
  const record = db.feePeriods.find((p) => p.periodCode === resolved.periodCode);
  return {
    locked: record?.status === "locked",
    periodLabel: resolved.periodLabel,
    rangeLabel: resolved.rangeLabel,
    periodCode: resolved.periodCode,
  };
}

function toFeeEntryView(
  db: SandboxDatabase,
  actor: SessionUser,
  entry: FeeEntry,
  periodLocked: boolean,
  empMap?: Map<string, Employee>,
  teamMap?: Map<string, Team>
): FeeEntryView {
  const emp = empMap
    ? empMap.get(entry.employeeId)
    : db.employees.find((e) => e.id === entry.employeeId);
  const team = emp?.teamId
    ? (teamMap
        ? teamMap.get(emp.teamId) ?? null
        : db.teams.find((t) => t.id === emp.teamId) ?? null)
    : null;
  const canVoid =
    !periodLocked &&
    !entry.isVoided &&
    Boolean(emp && canVoidFeeRecord(actor, entry, emp));
  const canEdit =
    !periodLocked &&
    !entry.isVoided &&
    Boolean(emp && canEditFeeRecord(actor, entry, emp));

  return {
    ...entry,
    employeeCode: emp?.employeeCode ?? "",
    employeeName: emp?.fullName ?? "Nhân sự không xác định",
    employeeCdCode: emp?.cdCode ?? entry.cdCodeSnapshot,
    teamCode: team?.code ?? null,
    teamName: team?.name ?? null,
    canVoid,
    canEdit,
  };
}

export function getFeePeriodOverviewForUser(
  actor: SessionUser,
  filters?: FeePeriodQueryFilters
): FeePeriodOverview {
  const db = loadSandboxDb();
  const resolved = getFeePeriodByKey(filters?.periodCode);
  const periodRecord = getEffectivePeriodRecord(db, resolved.periodCode);
  const periodLocked = periodRecord.status === "locked";
  const todayIso = getTodayIsoVietnam();
  const includeVoided = filters?.includeVoided !== false;

  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const posMap = new Map(db.positions.map((p) => [p.id, p]));
  const piiMap = new Map(db.privateDetails.map((d) => [d.employeeId, d]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const assistantUserIds = getAssistantUserIdSet(db);
  const filteringAssistantTeam = Boolean(
    filters?.teamId && isAssistantTeam(teamMap.get(filters.teamId))
  );

  // All entries in this period visible to actor
  const visiblePeriodEntries = db.feeEntries.filter((entry) => {
    if (entry.feeDate < resolved.startDate || entry.feeDate > resolved.endDate) {
      return false;
    }
    const emp = empMap.get(entry.employeeId);
    if (!emp) return false;
    if (!canReadFeesForEmployee(actor, emp)) return false;
    if (
      !doesEmployeeMatchTeamFilter(
        emp,
        filters?.teamId,
        teamMap,
        posMap,
        assistantUserIds
      )
    ) {
      return false;
    }
    if (filters?.employeeId && emp.id !== filters.employeeId) return false;
    return true;
  });

  // Track which employees have at least one active entry in this period
  const employeesWithEntries = new Set<string>();
  const summaryMap = new Map<string, FeeCaddiePeriodSummary>();

  const ensureSummary = (emp: Employee): FeeCaddiePeriodSummary => {
    const existing = summaryMap.get(emp.id);
    if (existing) return existing;
    const team = emp.teamId ? teamMap.get(emp.teamId) ?? null : null;
    const pos = posMap.get(emp.positionId);
    const pii = piiMap.get(emp.id);
    const created: FeeCaddiePeriodSummary = {
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      cdCode: emp.cdCode,
      fullName: emp.fullName,
      teamId: emp.teamId,
      teamCode: team?.code ?? null,
      teamName: team?.name ?? null,
      gender: pii?.gender ?? null,
      positionCode: pos?.code ?? "CADDIE_C",
      positionName: pos?.name ?? "Caddie",
      contractType: emp.contractType,
      dailyByDate: {},
      bookingByDate: {},
      nightByDate: {},
      dailyTotal: 0,
      bookingTotal: 0,
      nightTotal: 0,
      grandTotal: 0,
      totalHoles: 0,
      entryCount: 0,
    };
    summaryMap.set(emp.id, created);
    return created;
  };

  let entryCount = 0;
  let totalHoles = 0;
  let totalFee = 0;
  let dailyEntries = 0;
  let dailyFee = 0;
  let bookingEntries = 0;
  let bookingFee = 0;
  let nightEntries = 0;
  let nightFee = 0;
  let todayEntries = 0;

  // Khởi tạo thống kê theo từng ngày trong kỳ (26 tháng trước -> 25 tháng chốt)
  const byDate: Record<string, FeeDailySummary> = {};
  const caddiesByDate = new Map<string, Set<string>>();
  for (const d of resolved.dates) {
    byDate[d.iso] = {
      feeDate: d.iso,
      caddieCount: 0,
      entryCount: 0,
      totalHoles: 0,
      dailyFee: 0,
      bookingEntries: 0,
      bookingFee: 0,
      nightEntries: 0,
      nightFee: 0,
    };
    caddiesByDate.set(d.iso, new Set<string>());
  }

  for (const entry of visiblePeriodEntries) {
    if (entry.isVoided) continue;
    const emp = empMap.get(entry.employeeId);
    if (!emp) continue;
    employeesWithEntries.add(emp.id);
    const summary = ensureSummary(emp);

    entryCount += 1;
    totalHoles += entry.holes;
    totalFee = round2(totalFee + entry.feeValue);
    if (entry.feeDate === todayIso) {
      todayEntries += 1;
    }

    const dayBucket = byDate[entry.feeDate];
    const dayCaddies = caddiesByDate.get(entry.feeDate);
    if (dayBucket && dayCaddies) {
      dayCaddies.add(emp.id);
      dayBucket.caddieCount = dayCaddies.size;
      dayBucket.entryCount += 1;
      dayBucket.totalHoles += entry.holes;
      dayBucket.dailyFee = round2(dayBucket.dailyFee + entry.feeValue);
    }

    summary.entryCount += 1;
    summary.totalHoles += entry.holes;
    summary.grandTotal = round2(summary.grandTotal + entry.feeValue);

    // Fee hàng ngày là mặc định tổng fee trong ngày (bao gồm cả lượt Booking và Đèn đêm)
    dailyEntries += 1;
    dailyFee = round2(dailyFee + entry.feeValue);
    summary.dailyByDate[entry.feeDate] = round2(
      (summary.dailyByDate[entry.feeDate] ?? 0) + entry.feeValue
    );
    summary.dailyTotal = round2(summary.dailyTotal + entry.feeValue);

    // Fee Booking & Fee Đèn đêm: mỗi lượt ký luôn tính cố định = 1 (1 lượt = 18h),
    // không nhân hệ số theo số hố (nếu đi 2 lượt trong ngày thì ký 2 lần).
    if (isBookingFeeCategory(entry.feeCategory)) {
      bookingEntries += 1;
      bookingFee = round2(bookingFee + BOOKING_NIGHT_FLAT_FEE_VALUE);
      if (dayBucket) {
        dayBucket.bookingEntries += 1;
        dayBucket.bookingFee = round2(
          dayBucket.bookingFee + BOOKING_NIGHT_FLAT_FEE_VALUE
        );
      }
      summary.bookingByDate[entry.feeDate] = round2(
        (summary.bookingByDate[entry.feeDate] ?? 0) +
          BOOKING_NIGHT_FLAT_FEE_VALUE
      );
      summary.bookingTotal = round2(
        summary.bookingTotal + BOOKING_NIGHT_FLAT_FEE_VALUE
      );
    }
    if (isNightFeeCategory(entry.feeCategory)) {
      nightEntries += 1;
      nightFee = round2(nightFee + BOOKING_NIGHT_FLAT_FEE_VALUE);
      if (dayBucket) {
        dayBucket.nightEntries += 1;
        dayBucket.nightFee = round2(
          dayBucket.nightFee + BOOKING_NIGHT_FLAT_FEE_VALUE
        );
      }
      summary.nightByDate[entry.feeDate] = round2(
        (summary.nightByDate[entry.feeDate] ?? 0) +
          BOOKING_NIGHT_FLAT_FEE_VALUE
      );
      summary.nightTotal = round2(
        summary.nightTotal + BOOKING_NIGHT_FLAT_FEE_VALUE
      );
    }
  }

  // Include all active visible CD employees (even if 0 fee so Excel sheet & roster are complete)
  for (const emp of db.employees) {
    if (!canReadFeesForEmployee(actor, emp)) continue;
    if (
      !doesEmployeeMatchTeamFilter(
        emp,
        filters?.teamId,
        teamMap,
        posMap,
        assistantUserIds
      )
    ) {
      continue;
    }
    if (filters?.employeeId && emp.id !== filters.employeeId) continue;
    const hasCd = Boolean(emp.cdCode && emp.cdCode.trim().length > 0);
    const isActive = emp.employmentStatus !== "resigned";
    const isRequestedSelf = Boolean(filters?.employeeId && emp.id === filters.employeeId);
    if (
      (hasCd && isActive) ||
      (filteringAssistantTeam && isActive) ||
      (isRequestedSelf && isActive) ||
      employeesWithEntries.has(emp.id)
    ) {
      ensureSummary(emp);
    }
  }

  const byCaddie = Array.from(summaryMap.values()).sort((a, b) => {
    const teamDiff = teamSortRank(a.teamCode) - teamSortRank(b.teamCode);
    if (teamDiff !== 0) return teamDiff;
    const roleDiff =
      positionContractSortRank(a.positionCode, a.contractType) -
      positionContractSortRank(b.positionCode, b.contractType);
    if (roleDiff !== 0) return roleDiff;
    const cdDiff = sortCdCodeAsc(a.cdCode, b.cdCode);
    if (cdDiff !== 0) return cdDiff;
    return compareVietnamese(a.fullName, b.fullName);
  });

  const rawSelectedDate = filters?.selectedDate?.trim() || null;
  const activeSelectedDate =
    rawSelectedDate &&
    rawSelectedDate !== "all" &&
    isValidIsoCalendarDate(rawSelectedDate)
      ? rawSelectedDate
      : null;

  const entries = visiblePeriodEntries
    .filter((entry) => {
      if (activeSelectedDate && entry.feeDate !== activeSelectedDate) {
        return false;
      }
      if (!includeVoided && entry.isVoided) return false;
      if (filters?.category && filters.category !== "daily") {
        if (
          filters.category === "booking" &&
          !isBookingFeeCategory(entry.feeCategory)
        ) {
          return false;
        }
        if (
          filters.category === "night" &&
          !isNightFeeCategory(entry.feeCategory)
        ) {
          return false;
        }
        if (
          filters.category === "booking_night" &&
          entry.feeCategory !== "booking_night"
        ) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (a.feeDate !== b.feeDate) return b.feeDate > a.feeDate ? 1 : -1;
      if (a.createdAt !== b.createdAt) return b.createdAt > a.createdAt ? 1 : -1;
      return 0;
    })
    .map((entry) => toFeeEntryView(db, actor, entry, periodLocked, empMap, teamMap));

  const myFeeRank =
    filters?.employeeId &&
    actor.employeeId &&
    filters.employeeId === actor.employeeId
      ? computePersonalFeeRankFromEntries(
          db.feeEntries,
          resolved.startDate,
          resolved.endDate,
          filters.employeeId
        )
      : undefined;

  return {
    periodCode: resolved.periodCode,
    periodLabel: resolved.periodLabel,
    startDate: resolved.startDate,
    endDate: resolved.endDate,
    rangeLabel: resolved.rangeLabel,
    dates: resolved.dates,
    periodRecord,
    totals: {
      entryCount,
      totalHoles,
      totalFee,
      dailyEntries,
      dailyFee,
      bookingEntries,
      bookingFee,
      nightEntries,
      nightFee,
      todayEntries,
    },
    byDate,
    selectedDate: activeSelectedDate,
    entries,
    byCaddie,
    myFeeRank,
  };
}

export function getFeeDayEntriesForUser(
  actor: SessionUser,
  filters: FeeDayEntriesQueryFilters
): FeeDayEntriesResult {
  const feeDate = (filters.feeDate ?? "").trim();
  if (!isValidIsoCalendarDate(feeDate)) {
    throw new Error("Ngày xem fee không hợp lệ (định dạng YYYY-MM-DD).");
  }
  const db = loadSandboxDb();
  const resolved = getFeePeriodForDate(feeDate);
  const periodRecord = getEffectivePeriodRecord(db, resolved.periodCode);
  const periodLocked = periodRecord.status === "locked";
  const includeVoided = filters.includeVoided !== false;

  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const posMap = new Map(db.positions.map((p) => [p.id, p]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const assistantUserIds = getAssistantUserIdSet(db);

  const entries = db.feeEntries
    .filter((entry) => {
      if (entry.feeDate !== feeDate) return false;
      if (!includeVoided && entry.isVoided) return false;
      const emp = empMap.get(entry.employeeId);
      if (!emp) return false;
      if (!canReadFeesForEmployee(actor, emp)) return false;
      if (
        !doesEmployeeMatchTeamFilter(
          emp,
          filters.teamId,
          teamMap,
          posMap,
          assistantUserIds
        )
      ) {
        return false;
      }
      if (filters.employeeId && emp.id !== filters.employeeId) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.createdAt !== b.createdAt) return b.createdAt > a.createdAt ? 1 : -1;
      return 0;
    })
    .map((entry) => toFeeEntryView(db, actor, entry, periodLocked, empMap, teamMap));

  return {
    periodCode: resolved.periodCode,
    selectedDate: feeDate,
    entries,
  };
}

export function getFeePageBootstrapForUser(
  actor: SessionUser,
  periodCode?: string,
  selectedDate?: string | null
): FeePageBootstrapData {
  const db = loadSandboxDb();
  const overview = getFeePeriodOverviewForUser(actor, {
    periodCode,
    selectedDate,
  });
  const empMap = new Map(db.employees.map((e) => [e.id, e]));

  const activeCaddies: FeeCaddieOptionItem[] = [];
  for (const row of overview.byCaddie) {
    const emp = empMap.get(row.employeeId);
    if (!emp || emp.employmentStatus === "resigned" || !row.cdCode) continue;
    activeCaddies.push({
      id: row.employeeId,
      cdCode: row.cdCode,
      employeeCode: row.employeeCode,
      fullName: row.fullName,
      teamId: row.teamId,
      teamCode: row.teamCode,
      teamName: row.teamName,
    });
  }

  const teams =
    actor.primaryRole === "caddy_supervisor" && actor.scopedTeamIds.length > 0
      ? db.teams.filter(
          (t) => actor.scopedTeamIds.includes(t.id) || isAssistantTeam(t)
        )
      : [...db.teams];

  return {
    overview,
    teams,
    activeCaddies,
  };
}

export function signFeeForUser(
  actor: SessionUser,
  input: SignFeeInput
): FeeEntryView {
  const db = loadSandboxDb();

  // Validate date & category & holes first
  const feeDate = (input.feeDate ?? "").trim();
  if (!isValidIsoCalendarDate(feeDate)) {
    throw new Error("Ngày phục vụ không hợp lệ (định dạng YYYY-MM-DD).");
  }
  if (!VALID_CATEGORIES.has(input.feeCategory)) {
    throw new Error("Loại fee không hợp lệ (chỉ chấp nhận Hàng ngày, Booking hoặc Đèn đêm).");
  }
  const feeValue = holesToFeeValue(Number(input.holes));
  const holes = Number(input.holes) as FeeHoles;

  const clientRequestId = input.clientRequestId?.trim() || null;

  // Resolve target employee
  let targetEmp: Employee | undefined;
  if (input.employeeId) {
    targetEmp = db.employees.find((e) => e.id === input.employeeId);
  } else if (input.cdCode && input.cdCode.trim().length > 0) {
    const norm = normalizeCdCode(input.cdCode);
    if (!norm) {
      throw new Error("Mã số CD không hợp lệ.");
    }
    targetEmp = db.employees.find(
      (e) => e.cdCode === norm && e.employmentStatus !== "resigned"
    );
    if (!targetEmp) {
      throw new Error(`Không tìm thấy Caddie đang hoạt động mang mã số CD "${norm}".`);
    }
  } else if (actor.employeeId) {
    targetEmp = db.employees.find((e) => e.id === actor.employeeId);
  }

  if (!targetEmp) {
    throw new Error("Không xác định được nhân sự cần ký fee.");
  }
  if (targetEmp.employmentStatus === "resigned") {
    throw new Error(
      `Nhân sự ${targetEmp.fullName} đã nghỉ việc, không thể ký fee mới.`
    );
  }

  // Permission enforcement (3-layer RBAC) BEFORE returning any idempotent duplicate
  const isSelf = Boolean(actor.employeeId && actor.employeeId === targetEmp.id);
  const hasSignAnyForTarget = canSignAnyFeeForEmployee(actor, targetEmp);

  if (!isSelf) {
    if (!hasSignAnyForTarget) {
      throw new Error(
        "FORBIDDEN: Bạn không có quyền ký fee cho nhân sự này."
      );
    }
  } else if (!hasSignAnyForTarget) {
    if (!canSignSelfFee(actor)) {
      throw new Error(
        "FORBIDDEN: Vai trò hiện tại của bạn (ví dụ Thư ký Bộ phận) chỉ có quyền xem/xuất file và không có quyền tự ký fee."
      );
    }
    const windowCheck = isWithinSelfSignWindow(feeDate);
    if (!windowCheck.ok) {
      throw new Error(windowCheck.reason ?? "Ngày ký fee nằm ngoài giới hạn cho phép.");
    }
  }

  // Idempotency via clientRequestId (AFTER RBAC checks so unauthorized roles never get a 201 replay)
  if (clientRequestId) {
    const duplicate = db.feeEntries.find(
      (e) => e.clientRequestId === clientRequestId
    );
    if (duplicate) {
      const dupEmp = db.employees.find((e) => e.id === duplicate.employeeId);
      if (
        dupEmp &&
        (duplicate.recordedBy === actor.id || canReadFeesForEmployee(actor, dupEmp))
      ) {
        const lockInfo = isDateInLockedPeriod(db, duplicate.feeDate);
        return toFeeEntryView(db, actor, duplicate, lockInfo.locked);
      }
    }
  }

  // Check period lock
  const lockInfo = isDateInLockedPeriod(db, feeDate);
  if (lockInfo.locked) {
    throw new Error(
      `Kỳ fee ${lockInfo.periodLabel} (${lockInfo.rangeLabel}) đã được khóa chốt, không thể ký bổ sung.`
    );
  }

  const bdcLast4Raw = input.bdcLast4?.trim() || "";
  if (bdcLast4Raw && !/^\d{1,4}$/.test(bdcLast4Raw)) {
    throw new Error("4 số cuối BDC chỉ gồm tối đa 4 chữ số.");
  }

  const now = new Date().toISOString();
  const entry: FeeEntry = {
    id: crypto.randomUUID(),
    employeeId: targetEmp.id,
    cdCodeSnapshot: targetEmp.cdCode,
    feeDate,
    feeCategory: input.feeCategory,
    holes,
    feeValue,
    note: input.note?.trim() ? input.note.trim().slice(0, 300) : null,
    guestName: input.guestName?.trim()
      ? input.guestName.trim().slice(0, 120)
      : null,
    bdcLast4: bdcLast4Raw || null,
    cartNumber: input.cartNumber?.trim()
      ? input.cartNumber.trim().slice(0, 32)
      : null,
    recordedBy: actor.id,
    recordedByName: actor.fullName,
    recordedByRole: actor.primaryRole,
    isVoided: false,
    voidReason: null,
    voidedBy: null,
    voidedAt: null,
    clientRequestId,
    createdAt: now,
    updatedAt: now,
  };

  db.feeEntries.unshift(entry);
  if (!isSelf && targetEmp.userId && targetEmp.userId !== actor.id) {
    const feeLabel = FEE_CATEGORY_META[entry.feeCategory].label;
    appendSystemAlertNotification(db, {
      recipientUserId: targetEmp.userId,
      actorUserId: actor.id,
      severity: "info",
      title: "Bạn vừa được ký fee hộ",
      message: `${actor.fullName} đã ký hộ ${feeLabel} (${entry.holes} hố · ${entry.feeValue} fee) ngày ${entry.feeDate}.${entry.note ? ` Ghi chú: ${entry.note}` : ""}`,
      linkUrl: "/my-profile",
      entityType: "fee_entry",
      entityId: entry.id,
      dedupeKey: `fee-proxy-sign:${entry.id}`,
    });
  }
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "FEE_ENTRY_SIGNED",
    entityType: "fee_entry",
    entityId: entry.id,
    newData: {
      employeeId: targetEmp.id,
      cdCode: targetEmp.cdCode,
      fullName: targetEmp.fullName,
      feeDate: entry.feeDate,
      feeCategory: entry.feeCategory,
      feeCategoryLabel: FEE_CATEGORY_META[entry.feeCategory].label,
      holes: entry.holes,
      feeValue: entry.feeValue,
      periodCode: lockInfo.periodCode,
      note: entry.note,
      guestName: entry.guestName ?? null,
      bdcLast4: entry.bdcLast4 ?? null,
      cartNumber: entry.cartNumber ?? null,
    },
    reason: isSelf ? "Caddie tự ký fee" : "Quản lý ký hộ fee",
  });

  return toFeeEntryView(db, actor, entry, false);
}

export function voidFeeEntryForUser(
  actor: SessionUser,
  input: VoidFeeInput
): FeeEntryView {
  const db = loadSandboxDb();
  const reason = (input.reason ?? "").trim();
  if (reason.length < 3) {
    throw new Error("Vui lòng nhập lý do hủy lượt ký fee (tối thiểu 3 ký tự).");
  }

  const entry = db.feeEntries.find((e) => e.id === input.entryId);
  if (!entry) {
    throw new Error("Không tìm thấy lượt ký fee cần hủy.");
  }
  if (entry.isVoided) {
    throw new Error("Lượt ký fee này đã được hủy trước đó.");
  }

  const emp = db.employees.find((e) => e.id === entry.employeeId);
  if (!emp || !canVoidFeeRecord(actor, entry, emp)) {
    const isOwnExpiredSelfSign =
      emp &&
      actor.employeeId === entry.employeeId &&
      entry.recordedBy === actor.id &&
      canSignSelfFee(actor) &&
      !isWithinSelfVoidWindow(entry.createdAt);
    if (isOwnExpiredSelfSign) {
      throw new Error(
        `FORBIDDEN: Đã quá thời hạn ${SELF_VOID_WINDOW_MINUTES} phút tự hủy nhầm lượt ký fee. Vui lòng báo Tổ trưởng hoặc Caddie Master để hỗ trợ hủy.`
      );
    }
    throw new Error(
      `FORBIDDEN: Bạn không có quyền hủy lượt ký fee này (CD chỉ tự hủy lượt do chính mình ký trong vòng ${SELF_VOID_WINDOW_MINUTES} phút; Tổ trưởng hủy trong tổ; CD Master / GOM hủy toàn bộ).`
    );
  }

  const lockInfo = isDateInLockedPeriod(db, entry.feeDate);
  if (lockInfo.locked) {
    throw new Error(
      `Kỳ fee ${lockInfo.periodLabel} đã được khóa chốt, không thể hủy lượt ký.`
    );
  }

  const isSelfVoid =
    Boolean(actor.employeeId && actor.employeeId === entry.employeeId) &&
    entry.recordedBy === actor.id &&
    !actor.roles.some((r) =>
      ["gom", "caddy_master", "system_admin", "caddy_supervisor"].includes(r)
    );

  const now = new Date().toISOString();
  entry.isVoided = true;
  entry.voidReason = reason.slice(0, 300);
  entry.voidedBy = actor.id;
  entry.voidedAt = now;
  entry.updatedAt = now;
  if (emp.userId && emp.userId !== actor.id) {
    const feeLabel = FEE_CATEGORY_META[entry.feeCategory].label;
    appendSystemAlertNotification(db, {
      recipientUserId: emp.userId,
      actorUserId: actor.id,
      severity: "warning",
      title: "Một lượt ký fee của bạn đã bị hủy",
      message: `${actor.fullName} đã hủy lượt ${feeLabel} (${entry.holes} hố) ngày ${entry.feeDate}. Lý do: ${entry.voidReason}`,
      linkUrl: "/my-profile",
      entityType: "fee_entry",
      entityId: entry.id,
      dedupeKey: `fee-void:${entry.id}`,
    });
  }
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "FEE_ENTRY_VOIDED",
    entityType: "fee_entry",
    entityId: entry.id,
    oldData: {
      employeeId: entry.employeeId,
      cdCode: entry.cdCodeSnapshot,
      feeDate: entry.feeDate,
      feeCategory: entry.feeCategory,
      holes: entry.holes,
      feeValue: entry.feeValue,
    },
    newData: {
      isVoided: true,
      voidReason: entry.voidReason,
      selfVoid: isSelfVoid,
    },
    reason: isSelfVoid
      ? `CD tự hủy nhầm trong ${SELF_VOID_WINDOW_MINUTES} phút: ${entry.voidReason}`
      : entry.voidReason,
  });

  return toFeeEntryView(db, actor, entry, false);
}

export function updateFeeEntryForUser(
  actor: SessionUser,
  input: UpdateFeeInput
): FeeEntryView {
  const db = loadSandboxDb();

  const feeDate = (input.feeDate ?? "").trim();
  if (!isValidIsoCalendarDate(feeDate)) {
    throw new Error("Ngày phục vụ không hợp lệ (định dạng YYYY-MM-DD).");
  }
  if (!VALID_CATEGORIES.has(input.feeCategory)) {
    throw new Error(
      "Loại fee không hợp lệ (chỉ chấp nhận Hàng ngày, Booking hoặc Đèn đêm)."
    );
  }
  const feeValue = holesToFeeValue(Number(input.holes));
  const holes = Number(input.holes) as FeeHoles;

  const bdcLast4Raw = input.bdcLast4?.trim() || "";
  if (bdcLast4Raw && !/^\d{1,4}$/.test(bdcLast4Raw)) {
    throw new Error("4 số cuối BDC chỉ gồm tối đa 4 chữ số.");
  }

  const entry = db.feeEntries.find((e) => e.id === input.entryId);
  if (!entry) {
    throw new Error("Không tìm thấy lượt ký fee cần chỉnh sửa.");
  }
  if (entry.isVoided) {
    throw new Error("Không thể chỉnh sửa lượt ký fee đã bị hủy.");
  }

  const emp = db.employees.find((e) => e.id === entry.employeeId);
  if (!emp || !canEditFeeRecord(actor, entry, emp)) {
    const isOwnExpiredSelfSign =
      emp &&
      actor.employeeId === entry.employeeId &&
      entry.recordedBy === actor.id &&
      canSignSelfFee(actor) &&
      !isWithinSelfVoidWindow(entry.createdAt);
    if (isOwnExpiredSelfSign) {
      throw new Error(
        `FORBIDDEN: Đã quá thời hạn ${SELF_VOID_WINDOW_MINUTES} phút tự sửa lượt ký fee. Vui lòng báo Tổ trưởng hoặc Caddie Master để hỗ trợ.`
      );
    }
    throw new Error(
      `FORBIDDEN: Bạn không có quyền chỉnh sửa lượt ký fee này (CD chỉ tự sửa lượt do chính mình ký trong vòng ${SELF_VOID_WINDOW_MINUTES} phút; Tổ trưởng sửa trong tổ; CD Master / GOM sửa toàn bộ).`
    );
  }

  const hasManagerEditPerm =
    actor.roles.includes("gom") ||
    actor.roles.includes("caddy_master") ||
    actor.roles.includes("system_admin") ||
    (actor.roles.includes("caddy_supervisor") &&
      canSignAnyFeeForEmployee(actor, emp));

  if (!hasManagerEditPerm) {
    const windowCheck = isWithinSelfSignWindow(feeDate);
    if (!windowCheck.ok) {
      throw new Error(
        windowCheck.reason ?? "Ngày phục vụ nằm ngoài giới hạn cho phép."
      );
    }
  }

  const oldLockInfo = isDateInLockedPeriod(db, entry.feeDate);
  if (oldLockInfo.locked) {
    throw new Error(
      `Kỳ fee ${oldLockInfo.periodLabel} đã được khóa chốt, không thể chỉnh sửa lượt ký.`
    );
  }

  const newLockInfo = isDateInLockedPeriod(db, feeDate);
  if (newLockInfo.locked) {
    throw new Error(
      `Kỳ fee ${newLockInfo.periodLabel} (${newLockInfo.rangeLabel}) đã được khóa chốt, không thể chuyển lượt ký sang ngày này.`
    );
  }

  const oldData = {
    employeeId: entry.employeeId,
    cdCode: entry.cdCodeSnapshot,
    feeDate: entry.feeDate,
    feeCategory: entry.feeCategory,
    holes: entry.holes,
    feeValue: entry.feeValue,
    note: entry.note ?? null,
    guestName: entry.guestName ?? null,
    bdcLast4: entry.bdcLast4 ?? null,
    cartNumber: entry.cartNumber ?? null,
  };

  const now = new Date().toISOString();
  entry.feeDate = feeDate;
  entry.feeCategory = input.feeCategory;
  entry.holes = holes;
  entry.feeValue = feeValue;
  entry.note = input.note?.trim() ? input.note.trim().slice(0, 300) : null;
  entry.guestName = input.guestName?.trim()
    ? input.guestName.trim().slice(0, 120)
    : null;
  entry.bdcLast4 = bdcLast4Raw || null;
  entry.cartNumber = input.cartNumber?.trim()
    ? input.cartNumber.trim().slice(0, 32)
    : null;
  entry.updatedAt = now;

  const isSelfEdit =
    Boolean(actor.employeeId && actor.employeeId === entry.employeeId) &&
    entry.recordedBy === actor.id &&
    !hasManagerEditPerm;

  if (emp.userId && emp.userId !== actor.id) {
    const feeLabel = FEE_CATEGORY_META[entry.feeCategory].label;
    appendSystemAlertNotification(db, {
      recipientUserId: emp.userId,
      actorUserId: actor.id,
      severity: "info",
      title: "Một lượt ký fee của bạn đã được chỉnh sửa",
      message: `${actor.fullName} đã chỉnh sửa lượt ${feeLabel} (${entry.holes} hố · ${entry.feeValue} fee) ngày ${entry.feeDate}.`,
      linkUrl: "/my-profile",
      entityType: "fee_entry",
      entityId: entry.id,
      dedupeKey: `fee-edit:${entry.id}:${now}`,
    });
  }
  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action: "FEE_ENTRY_UPDATED",
    entityType: "fee_entry",
    entityId: entry.id,
    oldData,
    newData: {
      employeeId: entry.employeeId,
      cdCode: entry.cdCodeSnapshot,
      feeDate: entry.feeDate,
      feeCategory: entry.feeCategory,
      feeCategoryLabel: FEE_CATEGORY_META[entry.feeCategory].label,
      holes: entry.holes,
      feeValue: entry.feeValue,
      periodCode: newLockInfo.periodCode,
      note: entry.note,
      guestName: entry.guestName ?? null,
      bdcLast4: entry.bdcLast4 ?? null,
      cartNumber: entry.cartNumber ?? null,
      selfEdit: isSelfEdit,
    },
    reason: isSelfEdit
      ? `CD tự sửa lượt ký trong ${SELF_VOID_WINDOW_MINUTES} phút`
      : "Quản lý chỉnh sửa lượt ký fee",
  });

  return toFeeEntryView(db, actor, entry, false);
}

export function setFeePeriodStatusForUser(
  actor: SessionUser,
  input: SetFeePeriodStatusInput
): FeePeriodRecord {
  if (!canManageFeePeriods(actor)) {
    throw new Error(
      "FORBIDDEN: Chỉ CD Master, GOM hoặc Quản trị hệ thống mới có quyền khóa/mở khóa kỳ chốt fee."
    );
  }
  const resolved = parseStrictFeePeriodKey(input.periodCode);
  const reason = (input.reason ?? "").trim();
  if (input.status === "open" && reason.length < 3) {
    throw new Error(
      "Vui lòng nhập lý do mở khóa kỳ fee (tối thiểu 3 ký tự)."
    );
  }

  const db = loadSandboxDb();
  const now = new Date().toISOString();
  let record = db.feePeriods.find((p) => p.periodCode === resolved.periodCode);
  const oldStatus = record?.status ?? "open";

  if (!record) {
    record = {
      id: crypto.randomUUID(),
      periodCode: resolved.periodCode,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
      status: input.status,
      lockedBy: input.status === "locked" ? actor.id : null,
      lockedByName: input.status === "locked" ? actor.fullName : null,
      lockedAt: input.status === "locked" ? now : null,
      unlockReason: input.status === "open" ? reason : null,
      updatedAt: now,
    };
    db.feePeriods.push(record);
  } else {
    record.status = input.status;
    record.updatedAt = now;
    if (input.status === "locked") {
      record.lockedBy = actor.id;
      record.lockedByName = actor.fullName;
      record.lockedAt = now;
    } else {
      record.unlockReason = reason;
    }
  }

  saveSandboxDb(db);

  appendAuditLog({
    actor,
    action:
      input.status === "locked" ? "FEE_PERIOD_LOCKED" : "FEE_PERIOD_UNLOCKED",
    entityType: "fee_period",
    entityId: record.id,
    oldData: { periodCode: record.periodCode, status: oldStatus },
    newData: {
      periodCode: record.periodCode,
      status: record.status,
      rangeLabel: resolved.rangeLabel,
    },
    reason:
      reason ||
      (input.status === "locked"
        ? `Khóa chốt kỳ fee ${resolved.periodLabel}`
        : null),
  });

  return record;
}

export function recordFeeExportAudit(
  actor: SessionUser,
  meta: { periodCode: string; teamId?: string | null; rowCount: number }
): void {
  appendAuditLog({
    actor,
    action: "EXPORT_EXCEL_FEES",
    entityType: "fee_period",
    entityId: meta.periodCode,
    newData: {
      periodCode: meta.periodCode,
      teamId: meta.teamId ?? null,
      rowCount: meta.rowCount,
    },
    reason: `Xuất file Excel Ký fee (${meta.periodCode})`,
  });
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_GUEST_REPORT_DAYS = 93;

export function validateGuestReportDateRange(
  startDate: string,
  endDate: string
): { startDate: string; endDate: string } {
  const s = (startDate ?? "").trim();
  const e = (endDate ?? "").trim();
  if (!ISO_DATE_RE.test(s) || !ISO_DATE_RE.test(e)) {
    throw new Error("Khoảng ngày không hợp lệ (định dạng YYYY-MM-DD).");
  }
  const sDate = new Date(`${s}T00:00:00Z`);
  const eDate = new Date(`${e}T00:00:00Z`);
  if (
    Number.isNaN(sDate.getTime()) ||
    Number.isNaN(eDate.getTime()) ||
    sDate.toISOString().slice(0, 10) !== s ||
    eDate.toISOString().slice(0, 10) !== e
  ) {
    throw new Error("Ngày bắt đầu hoặc ngày kết thúc không tồn tại.");
  }
  if (s > e) {
    throw new Error("Ngày bắt đầu không được lớn hơn ngày kết thúc.");
  }
  const spanDays =
    Math.floor((eDate.getTime() - sDate.getTime()) / 86_400_000) + 1;
  if (spanDays > MAX_GUEST_REPORT_DAYS) {
    throw new Error(
      `Khoảng thời gian xuất tối đa ${MAX_GUEST_REPORT_DAYS} ngày mỗi lần.`
    );
  }
  return { startDate: s, endDate: e };
}

export function getDailyGuestReportForUser(
  actor: SessionUser,
  filters: FeeGuestReportQueryFilters
): FeeGuestReportData {
  const { startDate, endDate } = validateGuestReportDateRange(
    filters.startDate,
    filters.endDate
  );
  const db = loadSandboxDb();
  const teamMap = new Map(db.teams.map((t) => [t.id, t]));
  const posMap = new Map(db.positions.map((p) => [p.id, p]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const assistantUserIds = getAssistantUserIdSet(db);

  const visibleEntries = db.feeEntries
    .filter((entry) => {
      if (entry.isVoided) return false;
      if (entry.feeDate < startDate || entry.feeDate > endDate) return false;
      const emp = empMap.get(entry.employeeId);
      if (!emp) return false;
      if (!canReadFeesForEmployee(actor, emp)) return false;
      if (
        !doesEmployeeMatchTeamFilter(
          emp,
          filters.teamId,
          teamMap,
          posMap,
          assistantUserIds
        )
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.feeDate !== b.feeDate) return a.feeDate > b.feeDate ? 1 : -1;
      if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt ? 1 : -1;
      return 0;
    });

  const employeesWithEntries = new Set(visibleEntries.map((e) => e.employeeId));
  const rosterCandidates: Array<
    FeeGuestReportRosterItem & { contractType: string }
  > = [];

  for (const emp of db.employees) {
    if (!canReadFeesForEmployee(actor, emp)) continue;
    if (
      !doesEmployeeMatchTeamFilter(
        emp,
        filters.teamId,
        teamMap,
        posMap,
        assistantUserIds
      )
    ) {
      continue;
    }
    const hasCd = Boolean(emp.cdCode && emp.cdCode.trim().length > 0);
    const isActive = emp.employmentStatus !== "resigned";
    if ((hasCd && isActive) || employeesWithEntries.has(emp.id)) {
      const team = emp.teamId ? teamMap.get(emp.teamId) ?? null : null;
      const pos = posMap.get(emp.positionId);
      rosterCandidates.push({
        employeeId: emp.id,
        fullName: emp.fullName,
        cdCode: emp.cdCode,
        employeeCode: emp.employeeCode,
        teamCode: team?.code ?? null,
        positionCode: pos?.code ?? "CADDIE_C",
        contractType: emp.contractType,
      });
    }
  }

  rosterCandidates.sort((a, b) => {
    const teamDiff = teamSortRank(a.teamCode) - teamSortRank(b.teamCode);
    if (teamDiff !== 0) return teamDiff;
    const roleDiff =
      positionContractSortRank(a.positionCode, a.contractType) -
      positionContractSortRank(b.positionCode, b.contractType);
    if (roleDiff !== 0) return roleDiff;
    const cdDiff = sortCdCodeAsc(a.cdCode, b.cdCode);
    if (cdDiff !== 0) return cdDiff;
    return compareVietnamese(a.fullName, b.fullName);
  });

  const roster: FeeGuestReportRosterItem[] = rosterCandidates.map(
    ({ contractType: _contractType, ...rest }) => rest
  );

  const entries: FeeGuestReportEntryItem[] = visibleEntries.map((entry) => ({
    id: entry.id,
    employeeId: entry.employeeId,
    feeDate: entry.feeDate,
    feeCategory: entry.feeCategory,
    holes: entry.holes,
    feeValue: entry.feeValue,
    guestName: entry.guestName ?? null,
    bdcLast4: entry.bdcLast4 ?? null,
    cartNumber: entry.cartNumber ?? null,
    note: entry.note,
    recordedByName: entry.recordedByName,
    createdAt: entry.createdAt,
  }));

  return {
    startDate,
    endDate,
    roster,
    entries,
  };
}
