import type { FeeEntryView } from "@/types/domain";

export type FeeAnomalyReason = "duplicate_suspected" | "excess_holes";

export interface FeeEntryAnomaly {
  entryId: string;
  reasons: FeeAnomalyReason[];
  duplicateDiffMinutes?: number;
  dailyTotalHoles?: number;
}

export interface FeeAnomalyReport {
  byEntryId: Record<string, FeeEntryAnomaly>;
  flaggedEntryIds: string[];
  duplicateCount: number;
  excessHolesDaysCount: number;
  totalFlaggedEntries: number;
}

const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
const EXCESS_HOLES_THRESHOLD = 36;

export function detectFeeAnomalies(entries: FeeEntryView[]): FeeAnomalyReport {
  const active = entries.filter((e) => !e.isVoided);
  const byEntryId: Record<string, FeeEntryAnomaly> = {};

  const addReason = (
    entryId: string,
    reason: FeeAnomalyReason,
    extra?: { duplicateDiffMinutes?: number; dailyTotalHoles?: number }
  ) => {
    const existing = byEntryId[entryId] ?? { entryId, reasons: [] };
    if (!existing.reasons.includes(reason)) {
      existing.reasons.push(reason);
    }
    if (extra?.duplicateDiffMinutes !== undefined) {
      if (
        existing.duplicateDiffMinutes === undefined ||
        extra.duplicateDiffMinutes < existing.duplicateDiffMinutes
      ) {
        existing.duplicateDiffMinutes = extra.duplicateDiffMinutes;
      }
    }
    if (extra?.dailyTotalHoles !== undefined) {
      existing.dailyTotalHoles = extra.dailyTotalHoles;
    }
    byEntryId[entryId] = existing;
  };

  // 1) Nghi ký trùng: cùng CD + cùng ngày + cùng số hố + createdAt cách nhau <= 10 phút
  const dupGroups = new Map<string, FeeEntryView[]>();
  for (const entry of active) {
    const key = `${entry.employeeId}|${entry.feeDate}|${entry.holes}`;
    const list = dupGroups.get(key) ?? [];
    list.push(entry);
    dupGroups.set(key, list);
  }

  let duplicateCount = 0;
  for (const group of dupGroups.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => {
      const ta = Date.parse(a.createdAt);
      const tb = Date.parse(b.createdAt);
      if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
      return ta - tb;
    });
    const flaggedInGroup = new Set<string>();
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const prevMs = Date.parse(prev.createdAt);
      const currMs = Date.parse(curr.createdAt);
      if (Number.isNaN(prevMs) || Number.isNaN(currMs)) continue;
      const diffMs = currMs - prevMs;
      if (diffMs >= 0 && diffMs <= DUPLICATE_WINDOW_MS) {
        const diffMin = Math.round(diffMs / 60000);
        addReason(prev.id, "duplicate_suspected", {
          duplicateDiffMinutes: diffMin,
        });
        addReason(curr.id, "duplicate_suspected", {
          duplicateDiffMinutes: diffMin,
        });
        flaggedInGroup.add(prev.id);
        flaggedInGroup.add(curr.id);
      }
    }
    duplicateCount += flaggedInGroup.size;
  }

  // 2) Bất thường > 36 hố/ngày
  const dayGroups = new Map<string, { totalHoles: number; entries: FeeEntryView[] }>();
  for (const entry of active) {
    const key = `${entry.employeeId}|${entry.feeDate}`;
    const existing = dayGroups.get(key) ?? { totalHoles: 0, entries: [] };
    existing.totalHoles += entry.holes;
    existing.entries.push(entry);
    dayGroups.set(key, existing);
  }

  let excessHolesDaysCount = 0;
  for (const group of dayGroups.values()) {
    if (group.totalHoles > EXCESS_HOLES_THRESHOLD) {
      excessHolesDaysCount += 1;
      for (const entry of group.entries) {
        addReason(entry.id, "excess_holes", {
          dailyTotalHoles: group.totalHoles,
        });
      }
    }
  }

  const flaggedEntryIds = Object.keys(byEntryId);
  return {
    byEntryId,
    flaggedEntryIds,
    duplicateCount,
    excessHolesDaysCount,
    totalFlaggedEntries: flaggedEntryIds.length,
  };
}
