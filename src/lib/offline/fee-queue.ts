import type { FeeCategory, FeeHoles } from "@/types/domain";
import { createClientRequestId } from "./ops-queue";

const OFFLINE_FEE_QUEUE_KEY = "dragon_edp_offline_fee_queue_v1";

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

export function readOfflineFeeQueue(): OfflineFeeItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_FEE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineFeeItem[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineFeeQueue(items: OfflineFeeItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OFFLINE_FEE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineFeeItem(item: OfflineFeeItem): OfflineFeeItem[] {
  const existing = readOfflineFeeQueue();
  if (existing.some((x) => x.clientRequestId === item.clientRequestId)) {
    return existing;
  }
  const next = [...existing, item];
  writeOfflineFeeQueue(next);
  return next;
}

export function removeOfflineFeeItem(
  clientRequestId: string
): OfflineFeeItem[] {
  const next = readOfflineFeeQueue().filter(
    (x) => x.clientRequestId !== clientRequestId
  );
  writeOfflineFeeQueue(next);
  return next;
}

export async function flushOfflineFeeQueue(
  fetchImpl: typeof fetch = fetch
): Promise<{ synced: number; failed: number; remaining: number }> {
  const queue = readOfflineFeeQueue();
  if (queue.length === 0) {
    return { synced: 0, failed: 0, remaining: 0 };
  }

  let synced = 0;
  let failed = 0;
  const remainingItems: OfflineFeeItem[] = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    try {
      const res = await fetchImpl("/api/fees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
      });

      if (res.ok) {
        synced += 1;
        continue;
      }

      if (
        res.status >= 400 &&
        res.status < 500 &&
        res.status !== 408 &&
        res.status !== 429
      ) {
        failed += 1;
        continue;
      }

      remainingItems.push(...queue.slice(i));
      break;
    } catch {
      remainingItems.push(...queue.slice(i));
      break;
    }
  }

  writeOfflineFeeQueue(remainingItems);
  return {
    synced,
    failed,
    remaining: remainingItems.length,
  };
}
