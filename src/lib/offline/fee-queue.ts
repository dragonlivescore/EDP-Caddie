import type { FeeCategory, FeeHoles } from "@/types/domain";
import { createClientRequestId } from "./ops-queue";

const OFFLINE_FEE_QUEUE_KEY_PREFIX = "dragon_edp_offline_fee_queue_v2:";
const LEGACY_OFFLINE_FEE_QUEUE_KEY = "dragon_edp_offline_fee_queue_v1";

function resolveFeeQueueKey(userId?: string | null): string {
  const trimmed = userId?.trim();
  return trimmed
    ? `${OFFLINE_FEE_QUEUE_KEY_PREFIX}${trimmed}`
    : LEGACY_OFFLINE_FEE_QUEUE_KEY;
}

const inFlightFeeFlush = new Map<
  string,
  Promise<{ synced: number; failed: number; remaining: number; authRequired?: boolean }>
>();

export interface OfflineFeePayload {
  employeeId?: string;
  cdCode?: string;
  feeDate: string;
  feeCategory: FeeCategory;
  holes: FeeHoles;
  note: string | null;
  guestName?: string | null;
  bdcLast4?: string | null;
  cartNumber?: string | null;
  clientRequestId: string;
}

export interface OfflineFeeItem {
  clientRequestId: string;
  employeeLabel: string;
  createdAt: string;
  payload: OfflineFeePayload;
}

export { createClientRequestId };

export function readOfflineFeeQueue(userId?: string | null): OfflineFeeItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(resolveFeeQueueKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineFeeItem[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineFeeQueue(
  items: OfflineFeeItem[],
  userId?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      resolveFeeQueueKey(userId),
      JSON.stringify(items)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineFeeItem(
  item: OfflineFeeItem,
  userId?: string | null
): OfflineFeeItem[] {
  const existing = readOfflineFeeQueue(userId);
  if (existing.some((x) => x.clientRequestId === item.clientRequestId)) {
    return existing;
  }
  const next = [...existing, item];
  writeOfflineFeeQueue(next, userId);
  return next;
}

export function removeOfflineFeeItem(
  clientRequestId: string,
  userId?: string | null
): OfflineFeeItem[] {
  const next = readOfflineFeeQueue(userId).filter(
    (x) => x.clientRequestId !== clientRequestId
  );
  writeOfflineFeeQueue(next, userId);
  return next;
}

export async function flushOfflineFeeQueue(
  fetchImpl: typeof fetch = fetch,
  userId?: string | null
): Promise<{
  synced: number;
  failed: number;
  remaining: number;
  authRequired?: boolean;
}> {
  const key = resolveFeeQueueKey(userId);
  const existingFlush = inFlightFeeFlush.get(key);
  if (existingFlush) {
    return existingFlush;
  }

  const task = (async () => {
    const queue = readOfflineFeeQueue(userId);
    if (queue.length === 0) {
      return { synced: 0, failed: 0, remaining: 0 };
    }

    let synced = 0;
    let failed = 0;
    let authRequired = false;

    for (let i = 0; i < queue.length; i += 1) {
      const item = queue[i];
      try {
        const res = await fetchImpl("/api/fees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item.payload),
        });

        if (res.ok) {
          removeOfflineFeeItem(item.clientRequestId, userId);
          synced += 1;
          continue;
        }

        // Phiên hết hạn / chưa đăng nhập hoặc bị chặn quyền: GIỮ NGUYÊN hàng đợi, dừng flush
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
          removeOfflineFeeItem(item.clientRequestId, userId);
          failed += 1;
          continue;
        }

        // 408, 429, 5xx: giữ nguyên để thử lại lần sau
        break;
      } catch {
        break;
      }
    }

    return {
      synced,
      failed,
      remaining: readOfflineFeeQueue(userId).length,
      ...(authRequired ? { authRequired: true } : {}),
    };
  })();

  inFlightFeeFlush.set(key, task);
  try {
    return await task;
  } finally {
    inFlightFeeFlush.delete(key);
  }
}
