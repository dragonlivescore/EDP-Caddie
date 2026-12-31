import { loadSandboxDb } from "@/lib/data/repository";
import { getPgPool } from "@/lib/postgres/pool";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { FeePersonalRank } from "@/types/domain";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface RankableFeeEntry {
  employeeId: string;
  feeDate: string;
  feeValue: number;
  isVoided: boolean;
}

/**
 * Tính thứ hạng cá nhân (standard competition ranking: 1, 2, 2, 4...)
 * theo tổng fee (dailyTotal = sum feeValue của các lượt hợp lệ trong kỳ).
 * Trả về null nếu nhân sự chưa có fee nào (> 0) trong kỳ.
 */
export function computePersonalFeeRankFromEntries(
  entries: RankableFeeEntry[],
  startDate: string,
  endDate: string,
  employeeId: string
): FeePersonalRank | null {
  if (!employeeId) return null;
  const totals = new Map<string, number>();
  for (const entry of entries) {
    if (entry.isVoided) continue;
    if (entry.feeDate < startDate || entry.feeDate > endDate) continue;
    totals.set(
      entry.employeeId,
      round2((totals.get(entry.employeeId) ?? 0) + entry.feeValue)
    );
  }
  const myTotal = totals.get(employeeId) ?? 0;
  if (myTotal <= 0) return null;

  let higherCount = 0;
  let totalRanked = 0;
  for (const total of totals.values()) {
    if (total > 0) {
      totalRanked += 1;
      if (total > myTotal) {
        higherCount += 1;
      }
    }
  }
  return {
    rank: higherCount + 1,
    totalRanked,
  };
}

/**
 * Truy vấn nhẹ thứ hạng cá nhân trong kỳ [startDate, endDate] mà không trả về
 * thông tin hay số fee của bất kỳ CD nào khác (an toàn quyền riêng tư).
 */
export async function queryPersonalFeeRank(
  mode: "postgres" | "supabase" | "sandbox",
  startDate: string,
  endDate: string,
  employeeId: string
): Promise<FeePersonalRank | null> {
  if (!employeeId) return null;

  if (mode === "sandbox") {
    const db = loadSandboxDb();
    return computePersonalFeeRankFromEntries(
      db.feeEntries,
      startDate,
      endDate,
      employeeId
    );
  }

  if (!UUID_REGEX.test(employeeId)) {
    return null;
  }

  if (mode === "postgres") {
    try {
      const pool = getPgPool();
      const { rows } = await pool.query<{
        my_rank: number | null;
        total_ranked: number;
      }>(
        `
        WITH per_caddie AS (
          SELECT
            employee_id,
            ROUND(SUM(fee_value)::numeric, 2) AS total_fee
          FROM fee_entries
          WHERE is_voided = false
            AND fee_date >= $1::date
            AND fee_date <= $2::date
          GROUP BY employee_id
        ),
        my_row AS (
          SELECT total_fee
          FROM per_caddie
          WHERE employee_id = $3::uuid
        )
        SELECT
          CASE
            WHEN COALESCE((SELECT total_fee FROM my_row), 0) > 0 THEN
              (1 + (SELECT COUNT(*) FROM per_caddie WHERE total_fee > (SELECT total_fee FROM my_row)))::int
            ELSE NULL
          END AS my_rank,
          (SELECT COUNT(*) FROM per_caddie WHERE total_fee > 0)::int AS total_ranked
        `,
        [startDate, endDate, employeeId]
      );
      const row = rows[0];
      if (!row || !row.my_rank || row.my_rank <= 0) return null;
      return {
        rank: Number(row.my_rank),
        totalRanked: Number(row.total_ranked ?? 0),
      };
    } catch (err) {
      console.warn(
        "[fees/personal-rank] postgres query failed:",
        err instanceof Error ? err.message : err
      );
      return null;
    }
  }

  // Supabase mode
  try {
    const adminClient = createSupabaseAdminClient();
    if (!adminClient) return null;
    const totals = new Map<string, number>();
    const PAGE_SIZE = 1000;
    let from = 0;
    while (true) {
      const { data, error } = await adminClient
        .from("fee_entries")
        .select("employee_id, fee_value")
        .gte("fee_date", startDate)
        .lte("fee_date", endDate)
        .eq("is_voided", false)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) {
        console.warn(
          "[fees/personal-rank] supabase query failed:",
          error.message ?? error
        );
        return null;
      }
      const batch = Array.isArray(data) ? data : [];
      for (const row of batch) {
        const empId = String(
          (row as { employee_id?: unknown }).employee_id ?? ""
        );
        const val = Number((row as { fee_value?: unknown }).fee_value ?? 0);
        if (!empId || !Number.isFinite(val)) continue;
        totals.set(empId, round2((totals.get(empId) ?? 0) + val));
      }
      if (batch.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }
    const myTotal = totals.get(employeeId) ?? 0;
    if (myTotal <= 0) return null;

    let higherCount = 0;
    let totalRanked = 0;
    for (const total of totals.values()) {
      if (total > 0) {
        totalRanked += 1;
        if (total > myTotal) higherCount += 1;
      }
    }
    return {
      rank: higherCount + 1,
      totalRanked,
    };
  } catch (err) {
    console.warn(
      "[fees/personal-rank] supabase error:",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}
