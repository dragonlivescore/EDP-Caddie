export const LOGIN_PAIR_MAX_FAILURES = 5;
export const LOGIN_ACCOUNT_MAX_FAILURES = 10;
export const LOGIN_IP_MAX_FAILURES = 100;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_RATE_LIMIT_BUCKETS = 5000;

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const globalRateLimit = globalThis as unknown as {
  __edpLoginRateLimit?: Map<string, RateLimitBucket>;
};

function getBuckets(): Map<string, RateLimitBucket> {
  if (!globalRateLimit.__edpLoginRateLimit) {
    globalRateLimit.__edpLoginRateLimit = new Map<string, RateLimitBucket>();
  }
  return globalRateLimit.__edpLoginRateLimit;
}

function getKeys(
  clientIp: string,
  identifier: string,
  canonicalAccount?: string
) {
  const normIp = clientIp.trim() || "unknown";
  const normId = identifier.trim().toLowerCase();
  const normCanonical = canonicalAccount?.trim().toLowerCase() || null;
  return {
    pairKey: `pair:${normIp}:${normId}`,
    ipKey: `ip:${normIp}`,
    accountKey: normCanonical ? `acct:${normCanonical}` : null,
  };
}

function getActiveBucket(
  buckets: Map<string, RateLimitBucket>,
  key: string,
  now: number
): RateLimitBucket | null {
  const existing = buckets.get(key);
  if (!existing) return null;
  if (existing.resetAt <= now) {
    buckets.delete(key);
    return null;
  }
  return existing;
}

function pruneExpiredBuckets(
  buckets: Map<string, RateLimitBucket>,
  now: number
): void {
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export function extractClientIp(request: Request): string {
  // Ưu tiên header đáng tin cậy từ Cloudflare Workers trước khi đọc proxy headers
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const parts = forwardedFor
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    // Lấy hop cuối cùng do reverse proxy thêm vào để tránh giả mạo IP đầu tiên
    const last = parts[parts.length - 1];
    if (last) return last;
  }
  return "unknown";
}

export function checkLoginRateLimit(params: {
  clientIp: string;
  identifier: string;
  canonicalAccount?: string;
  now?: number;
}): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const now = params.now ?? Date.now();
  const buckets = getBuckets();
  const { pairKey, ipKey, accountKey } = getKeys(
    params.clientIp,
    params.identifier,
    params.canonicalAccount
  );

  const pairBucket = getActiveBucket(buckets, pairKey, now);
  const ipBucket = getActiveBucket(buckets, ipKey, now);
  const acctBucket = accountKey ? getActiveBucket(buckets, accountKey, now) : null;

  const pairCount = pairBucket?.count ?? 0;
  const ipCount = ipBucket?.count ?? 0;
  const acctCount = acctBucket?.count ?? 0;

  const pairBlocked = pairCount >= LOGIN_PAIR_MAX_FAILURES;
  const ipBlocked = ipCount >= LOGIN_IP_MAX_FAILURES;
  const acctBlocked = Boolean(accountKey && acctCount >= LOGIN_ACCOUNT_MAX_FAILURES);

  if (pairBlocked || ipBlocked || acctBlocked) {
    const blockedResetAt = Math.max(
      pairBlocked && pairBucket ? pairBucket.resetAt : 0,
      ipBlocked && ipBucket ? ipBucket.resetAt : 0,
      acctBlocked && acctBucket ? acctBucket.resetAt : 0
    );
    const retryAfterSec = Math.max(
      1,
      Math.ceil((blockedResetAt - now) / 1000)
    );
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  const remaining = Math.min(
    LOGIN_PAIR_MAX_FAILURES - pairCount,
    LOGIN_IP_MAX_FAILURES - ipCount,
    accountKey ? LOGIN_ACCOUNT_MAX_FAILURES - acctCount : Infinity
  );
  return { allowed: true, retryAfterSec: 0, remaining };
}

export function recordLoginFailure(params: {
  clientIp: string;
  identifier: string;
  extraIdentifiers?: string[];
  canonicalAccount?: string;
  now?: number;
}): void {
  const now = params.now ?? Date.now();
  const buckets = getBuckets();

  if (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
    pruneExpiredBuckets(buckets, now);
    // Strict cap: nếu vẫn đầy sau khi dọn bản ghi hết hạn, loại bỏ dần các bản ghi cũ nhất
    while (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (!oldestKey) break;
      buckets.delete(oldestKey);
    }
  }

  const { pairKey, ipKey, accountKey } = getKeys(
    params.clientIp,
    params.identifier,
    params.canonicalAccount
  );
  const uniqueKeys = new Set<string>([pairKey, ipKey]);
  if (accountKey) uniqueKeys.add(accountKey);
  for (const extra of params.extraIdentifiers ?? []) {
    const extraPair = getKeys(params.clientIp, extra).pairKey;
    uniqueKeys.add(extraPair);
  }

  for (const key of uniqueKeys) {
    const existing = getActiveBucket(buckets, key, now);
    if (existing) {
      existing.count += 1;
    } else {
      buckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    }
  }
}

export function clearLoginFailureOnSuccess(params: {
  clientIp: string;
  identifier: string;
  extraIdentifiers?: string[];
  canonicalAccount?: string;
  now?: number;
}): void {
  const now = params.now ?? Date.now();
  const buckets = getBuckets();
  const { pairKey, ipKey, accountKey } = getKeys(
    params.clientIp,
    params.identifier,
    params.canonicalAccount
  );
  let hadPairFailure = Boolean(getActiveBucket(buckets, pairKey, now));
  buckets.delete(pairKey);
  for (const extra of params.extraIdentifiers ?? []) {
    const extraPair = getKeys(params.clientIp, extra).pairKey;
    if (getActiveBucket(buckets, extraPair, now)) hadPairFailure = true;
    buckets.delete(extraPair);
  }
  if (accountKey) {
    buckets.delete(accountKey);
  }
  if (hadPairFailure) {
    const ipBucket = getActiveBucket(buckets, ipKey, now);
    if (ipBucket) {
      ipBucket.count -= 1;
      if (ipBucket.count <= 0) {
        buckets.delete(ipKey);
      }
    }
  }
}

export function resetAllLoginRateLimits(): void {
  getBuckets().clear();
}
