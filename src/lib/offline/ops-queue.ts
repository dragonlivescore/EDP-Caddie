import type { AttendanceMarkType, PenaltyMode, PenaltyStatus } from "@/types/domain";

const OFFLINE_OPS_QUEUE_KEY_PREFIX = "dragon_edp_offline_ops_queue_v2:";
const LEGACY_OFFLINE_OPS_QUEUE_KEY = "dragon_edp_offline_ops_queue_v1";
const CACHED_OPS_CADDIES_KEY = "dragon_edp_cached_ops_caddies_v1";
const RECENT_SEARCHES_KEY = "edp_caddie_recent_searches_v1";

function resolveOpsQueueKey(userId?: string | null): string {
  const trimmed = userId?.trim();
  return trimmed
    ? `${OFFLINE_OPS_QUEUE_KEY_PREFIX}${trimmed}`
    : LEGACY_OFFLINE_OPS_QUEUE_KEY;
}

const inFlightOpsFlush = new Map<
  string,
  Promise<{ synced: number; failed: number; remaining: number; authRequired?: boolean }>
>();

import { AUTH_SESSION_STORAGE_KEY } from "@/lib/auth/jwt-expiry";

export function clearTransientUserCachesOnLogout(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    window.localStorage.removeItem(CACHED_OPS_CADDIES_KEY);
    window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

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

export function readOfflineOpsQueue(userId?: string | null): OfflineOpsItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(resolveOpsQueueKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineOpsItem[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineOpsQueue(
  items: OfflineOpsItem[],
  userId?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      resolveOpsQueueKey(userId),
      JSON.stringify(items)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineOpsItem(
  item: OfflineOpsItem,
  userId?: string | null
): OfflineOpsItem[] {
  const existing = readOfflineOpsQueue(userId);
  if (existing.some((x) => x.clientRequestId === item.clientRequestId)) {
    return existing;
  }
  const next = [...existing, item];
  writeOfflineOpsQueue(next, userId);
  return next;
}

export function removeOfflineOpsItem(
  clientRequestId: string,
  userId?: string | null
): OfflineOpsItem[] {
  const next = readOfflineOpsQueue(userId).filter(
    (x) => x.clientRequestId !== clientRequestId
  );
  writeOfflineOpsQueue(next, userId);
  return next;
}

export function clearOfflineOpsQueue(userId?: string | null): void {
  writeOfflineOpsQueue([], userId);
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
  fetchImpl: typeof fetch = fetch,
  userId?: string | null
): Promise<{
  synced: number;
  failed: number;
  remaining: number;
  authRequired?: boolean;
}> {
  const key = resolveOpsQueueKey(userId);
  const existingFlush = inFlightOpsFlush.get(key);
  if (existingFlush) {
    return existingFlush;
  }

  const task = (async () => {
    const queue = readOfflineOpsQueue(userId);
    if (queue.length === 0) {
      return { synced: 0, failed: 0, remaining: 0 };
    }

    let synced = 0;
    let failed = 0;
    let authRequired = false;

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
          removeOfflineOpsItem(item.clientRequestId, userId);
          synced += 1;
          continue;
        }

        // Phiên hết hạn / chưa đăng nhập hoặc bị chặn quyền: GIỮ NGUYÊN hàng đợi
        if (res.status === 401 || res.status === 403) {
          authRequired = true;
          break;
        }

        if (
          res.status >= 400 &&
          res.status < 500 &&
          res.status !== 408 &&
          res.status !== 429
        ) {
          removeOfflineOpsItem(item.clientRequestId, userId);
          failed += 1;
          continue;
        }

        // Transient server failure: keep this and subsequent items
        break;
      } catch {
        // Still offline / network error: keep this and subsequent items
        break;
      }
    }

    return {
      synced,
      failed,
      remaining: readOfflineOpsQueue(userId).length,
      ...(authRequired ? { authRequired: true } : {}),
    };
  })();

  inFlightOpsFlush.set(key, task);
  try {
    return await task;
  } finally {
    inFlightOpsFlush.delete(key);
  }
}
