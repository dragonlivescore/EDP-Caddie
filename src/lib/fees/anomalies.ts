import type { FeeEntryView } from "@/types/domain";

export type FeeAnomalyReason = "duplicate_bdc" | "high_daily_fee";

export interface FeeEntryAnomaly {
  entryId: string;
  reasons: FeeAnomalyReason[];
  bdcLast4?: string;
  duplicateBdcCount?: number;
  dailyTotalFee?: number;
  dailyTotalHoles?: number;
}

export interface FeeAnomalyReport {
  byEntryId: Record<string, FeeEntryAnomaly>;
  flaggedEntryIds: string[];
  duplicateBdcCount: number;
  duplicateBdcGroupsCount: number;
  highDailyFeeDaysCount: number;
  totalFlaggedEntries: number;
}

export const HIGH_DAILY_FEE_THRESHOLD = 3;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function detectFeeAnomalies(entries: FeeEntryView[]): FeeAnomalyReport {
  const active = entries.filter((e) => !e.isVoided);
  const byEntryId: Record<string, FeeEntryAnomaly> = {};

  const addReason = (
    entryId: string,
    reason: FeeAnomalyReason,
    extra?: {
      bdcLast4?: string;
      duplicateBdcCount?: number;
      dailyTotalFee?: number;
      dailyTotalHoles?: number;
    }
  ) => {
    const existing = byEntryId[entryId] ?? { entryId, reasons: [] };
    if (!existing.reasons.includes(reason)) {
      existing.reasons.push(reason);
    }
    if (extra?.bdcLast4 !== undefined) {
      existing.bdcLast4 = extra.bdcLast4;
    }
    if (extra?.duplicateBdcCount !== undefined) {
      existing.duplicateBdcCount = extra.duplicateBdcCount;
    }
    if (extra?.dailyTotalFee !== undefined) {
      existing.dailyTotalFee = extra.dailyTotalFee;
    }
    if (extra?.dailyTotalHoles !== undefined) {
      existing.dailyTotalHoles = extra.dailyTotalHoles;
    }
    byEntryId[entryId] = existing;
  };

  // 1) Trùng số BDC trong cùng ngày (bdcLast4 khác rỗng xuất hiện >= 2 lượt hợp lệ cùng feeDate)
  const bdcGroups = new Map<string, { bdc: string; entries: FeeEntryView[] }>();
  for (const entry of active) {
    const bdc = (entry.bdcLast4 ?? "").trim();
    if (!bdc) continue;
    const key = `${entry.feeDate}|${bdc}`;
    const existing = bdcGroups.get(key) ?? { bdc, entries: [] };
    existing.entries.push(entry);
    bdcGroups.set(key, existing);
  }

  let duplicateBdcCount = 0;
  let duplicateBdcGroupsCount = 0;
  for (const group of bdcGroups.values()) {
    if (group.entries.length < 2) continue;
    duplicateBdcGroupsCount += 1;
    duplicateBdcCount += group.entries.length;
    for (const entry of group.entries) {
      addReason(entry.id, "duplicate_bdc", {
        bdcLast4: group.bdc,
        duplicateBdcCount: group.entries.length,
      });
    }
  }

  // 2) Ký >= 3 fee/ngày (tương đương >= 54 hố/ngày — trường hợp hiếm, cần đối soát)
  const dayGroups = new Map<
    string,
    { totalFee: number; totalHoles: number; entries: FeeEntryView[] }
  >();
  for (const entry of active) {
    const key = `${entry.employeeId}|${entry.feeDate}`;
    const existing = dayGroups.get(key) ?? {
      totalFee: 0,
      totalHoles: 0,
      entries: [],
    };
    existing.totalFee = round2(existing.totalFee + entry.feeValue);
    existing.totalHoles += entry.holes;
    existing.entries.push(entry);
    dayGroups.set(key, existing);
  }

  let highDailyFeeDaysCount = 0;
  for (const group of dayGroups.values()) {
    if (group.totalFee >= HIGH_DAILY_FEE_THRESHOLD) {
      highDailyFeeDaysCount += 1;
      for (const entry of group.entries) {
        addReason(entry.id, "high_daily_fee", {
          dailyTotalFee: group.totalFee,
          dailyTotalHoles: group.totalHoles,
        });
      }
    }
  }

  const flaggedEntryIds = Object.keys(byEntryId);
  return {
    byEntryId,
    flaggedEntryIds,
    duplicateBdcCount,
    duplicateBdcGroupsCount,
    highDailyFeeDaysCount,
    totalFlaggedEntries: flaggedEntryIds.length,
  };
}
