import type { AttendanceMarkType, PenaltyMode, PenaltyStatus } from "@/types/domain";

const OFFLINE_OPS_QUEUE_KEY = "dragon_edp_offline_ops_queue_v1";
const CACHED_OPS_CADDIES_KEY = "dragon_edp_cached_ops_caddies_v1";

export interface OfflinePenaltyPayload {
  employeeId: string;
  incidentDate: string;
  violationContent: string;
  penaltyMode: PenaltyMode;
  penaltyDays: number;
  customHandling: string | null;
  violationStatus?: PenaltyStatus;
  notes: string | null;
  clientRequestId: string;
}

export interface OfflineAttendancePayload {
  employeeId: string;
  markType: AttendanceMarkType;
  markDate: string;
  swapPartnerEmployeeId: string | null;
  note: string | null;
  clientRequestId: string;
}

export type OfflineOpsItem =
  | {
      kind: "penalty";
      clientRequestId: string;
      employeeLabel: string;
      createdAt: string;
      payload: OfflinePenaltyPayload;
    }
  | {
      kind: "attendance";
      clientRequestId: string;
      employeeLabel: string;
      createdAt: string;
      payload: OfflineAttendancePayload;
    };

export interface CachedOpsCaddie {
  id: string;
  cdCode: string | null;
  fullName: string;
  teamName: string | null;
}

export function createClientRequestId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function readOfflineOpsQueue(): OfflineOpsItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_OPS_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineOpsItem[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineOpsQueue(items: OfflineOpsItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OFFLINE_OPS_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineOpsItem(item: OfflineOpsItem): OfflineOpsItem[] {
  const existing = readOfflineOpsQueue();
  if (existing.some((x) => x.clientRequestId === item.clientRequestId)) {
    return existing;
  }
  const next = [...existing, item];
  writeOfflineOpsQueue(next);
  return next;
}

export function removeOfflineOpsItem(
  clientRequestId: string
): OfflineOpsItem[] {
  const next = readOfflineOpsQueue().filter(
    (x) => x.clientRequestId !== clientRequestId
  );
  writeOfflineOpsQueue(next);
  return next;
}

export function clearOfflineOpsQueue(): void {
  writeOfflineOpsQueue([]);
}

export function saveCachedOpsCaddies(caddies: CachedOpsCaddie[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CACHED_OPS_CADDIES_KEY,
      JSON.stringify(caddies)
    );
  } catch {
    // Ignore storage errors
  }
}

export function readCachedOpsCaddies(): CachedOpsCaddie[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CACHED_OPS_CADDIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CachedOpsCaddie[]) : [];
  } catch {
    return [];
  }
}

export async function flushOfflineOpsQueue(
  fetchImpl: typeof fetch = fetch
): Promise<{ synced: number; failed: number; remaining: number }> {
  const queue = readOfflineOpsQueue();
  if (queue.length === 0) {
    return { synced: 0, failed: 0, remaining: 0 };
  }

  let synced = 0;
  let failed = 0;
  const remainingItems: OfflineOpsItem[] = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    const endpoint =
      item.kind === "penalty" ? "/api/ops/penalties" : "/api/ops/attendance";

    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
      });

      if (res.ok) {
        synced += 1;
        continue;
      }

      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        // Business validation error or duplicate that cannot succeed on retry: drop from queue
        failed += 1;
        continue;
      }

      // Transient server failure: keep this and subsequent items
      remainingItems.push(...queue.slice(i));
      break;
    } catch {
      // Still offline / network error: keep this and subsequent items
      remainingItems.push(...queue.slice(i));
      break;
    }
  }

  writeOfflineOpsQueue(remainingItems);
  return {
    synced,
    failed,
    remaining: remainingItems.length,
  };
}
