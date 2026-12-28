import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  BCRYPT_HASH_SQL_RE,
  LOCAL_AVATAR_URL_RE,
  createPgClient,
  isDirectCliExecution,
  loadDotEnvIfPresent,
  maskDatabaseUrl,
  normalizeDecimalString,
  parseCliArgs,
  quoteIdent,
} from "./_pg-helpers.mjs";
import { isSupabaseAvatarUrl } from "./migrate-from-supabase.mjs";

export async function auditLocalAvatarFiles(avatarUrls, avatarDir) {
  const rootDir = path.resolve(avatarDir || ".edp-avatars");
  let localChecked = 0;
  let remainingSupabaseUrls = 0;
  const missingOrInvalidFiles = [];

  for (const rawUrl of avatarUrls) {
    if (typeof rawUrl !== "string") continue;
    const url = rawUrl.trim();
    if (!url) continue;

    if (isSupabaseAvatarUrl(url)) {
      remainingSupabaseUrls += 1;
      continue;
    }

    const match = url.match(LOCAL_AVATAR_URL_RE);
    if (!match) {
      if (url.startsWith("/api/avatars/")) {
        localChecked += 1;
        missingOrInvalidFiles.push({ url, reason: "invalid_format" });
      }
      continue;
    }

    localChecked += 1;
    const filename = match[1];
    const targetPath = path.resolve(rootDir, filename);
    const rel = path.relative(rootDir, targetPath);
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
      missingOrInvalidFiles.push({ url, reason: "traversal" });
      continue;
    }

    try {
      const stat = await fs.lstat(targetPath);
      if (stat.isSymbolicLink()) {
        missingOrInvalidFiles.push({ url, reason: "symlink" });
      } else if (!stat.isFile()) {
        missingOrInvalidFiles.push({ url, reason: "not_a_file" });
      } else if (stat.size <= 0) {
        missingOrInvalidFiles.push({ url, reason: "empty_file" });
      }
    } catch (err) {
      missingOrInvalidFiles.push({
        url,
        reason: err?.code === "ENOENT" ? "missing" : String(err?.code || err?.message),
      });
    }
  }

  return {
    localChecked,
    remainingSupabaseUrls,
    missingOrInvalidFiles,
  };
}

function normalizeStatusMap(statusMap) {
  const out = {};
  const keys = Object.keys(statusMap || {}).sort();
  for (const k of keys) {
    const v = statusMap[k] || {};
    out[k] = {
      count: Number(v.count || 0),
      selfSum: normalizeDecimalString(v.selfSum),
      managerSum: normalizeDecimalString(v.managerSum),
      calibratedSum: normalizeDecimalString(v.calibratedSum),
      finalSum: normalizeDecimalString(v.finalSum),
    };
  }
  return out;
}

/**
 * @param {any} sourceSnap
 * @param {any} targetSnap
 * @param {{ localChecked: number; remainingSupabaseUrls: number; missingOrInvalidFiles: Array<{ url: string; reason: string }> } | null} [avatarAudit]
 */
export function compareVerificationSnapshots(
  sourceSnap,
  targetSnap,
  avatarAudit = null
) {
  const checks = [];
  const tableDiffs = [];

  // 1. Row counts across all public.* base tables (0 tolerance)
  const allTables = Array.from(
    new Set([
      ...Object.keys(sourceSnap.tableCounts || {}),
      ...Object.keys(targetSnap.tableCounts || {}),
    ])
  ).sort();

  for (const table of allTables) {
    const srcCount = Number(sourceSnap.tableCounts?.[table] ?? -1);
    const tgtCount = Number(targetSnap.tableCounts?.[table] ?? -1);
    const match = srcCount >= 0 && tgtCount >= 0 && srcCount === tgtCount;
    tableDiffs.push({ table, sourceCount: srcCount, targetCount: tgtCount, match });
  }
  const mismatchedTables = tableDiffs.filter((t) => !t.match);
  checks.push({
    name: "table_row_counts",
    label: `Số dòng ${allTables.length} bảng public.*`,
    passed: allTables.length > 0 && mismatchedTables.length === 0,
    detail:
      mismatchedTables.length === 0
        ? `Khớp 100% (${allTables.length}/${allTables.length} bảng)`
        : `Lệch ${mismatchedTables.length} bảng: ${mismatchedTables
            .map((t) => `${t.table}(src=${t.sourceCount},tgt=${t.targetCount})`)
            .join(", ")}`,
  });

  // 2. Auth & password_hash integrity
  const tgtActive = Number(targetSnap.auth?.activeUsers ?? 0);
  const tgtActiveWithHash = Number(targetSnap.auth?.activeWithValidBcrypt ?? 0);
  const tgtTotalWithHash = Number(targetSnap.auth?.totalWithValidBcrypt ?? 0);
  const tgtDupEmails = Number(targetSnap.auth?.duplicateLowerEmails ?? 0);
  const missingActiveHashes = Math.max(0, tgtActive - tgtActiveWithHash);
  const hasSourceHashCount =
    sourceSnap.auth?.totalWithValidBcrypt !== null &&
    sourceSnap.auth?.totalWithValidBcrypt !== undefined;
  const srcTotalWithHash = hasSourceHashCount
    ? Number(sourceSnap.auth.totalWithValidBcrypt)
    : null;
  const hashCountMatchesSource =
    !hasSourceHashCount || tgtTotalWithHash === srcTotalWithHash;

  checks.push({
    name: "auth_password_hashes",
    label: "Mật khẩu bcrypt & email duy nhất",
    passed:
      missingActiveHashes === 0 && tgtDupEmails === 0 && hashCountMatchesSource,
    detail: [
      `active=${tgtActiveWithHash}/${tgtActive} hợp lệ`,
      hasSourceHashCount
        ? `bcrypt_total(src=${srcTotalWithHash},tgt=${tgtTotalWithHash})`
        : "bcrypt_total=bỏ qua nguồn REST",
      `dup_email=${tgtDupEmails}`,
    ].join(" | "),
  });

  // 3. Fee entries parity (non-voided)
  const srcFees = {
    count: Number(sourceSnap.fees?.activeCount ?? 0),
    holes: normalizeDecimalString(sourceSnap.fees?.activeHolesSum, 0),
    value: normalizeDecimalString(sourceSnap.fees?.activeFeeValueSum, 2),
  };
  const tgtFees = {
    count: Number(targetSnap.fees?.activeCount ?? 0),
    holes: normalizeDecimalString(targetSnap.fees?.activeHolesSum, 0),
    value: normalizeDecimalString(targetSnap.fees?.activeFeeValueSum, 2),
  };
  const feesMatch =
    srcFees.count === tgtFees.count &&
    srcFees.holes === tgtFees.holes &&
    srcFees.value === tgtFees.value;
  checks.push({
    name: "fee_entries_parity",
    label: "Fee ký hợp lệ (count, holes, fee_value)",
    passed: feesMatch,
    detail: `count(src=${srcFees.count},tgt=${tgtFees.count}) | holes(src=${srcFees.holes},tgt=${tgtFees.holes}) | value(src=${srcFees.value},tgt=${tgtFees.value})`,
  });

  // 4. Assessment assignments & responses parity
  const srcByStatus = normalizeStatusMap(sourceSnap.assessments?.byStatus);
  const tgtByStatus = normalizeStatusMap(targetSnap.assessments?.byStatus);
  const statusMatch = JSON.stringify(srcByStatus) === JSON.stringify(tgtByStatus);
  const srcResp = {
    total: Number(sourceSnap.assessments?.responsesTotal ?? 0),
    scored: Number(sourceSnap.assessments?.responsesScored ?? 0),
    scoreSum: normalizeDecimalString(sourceSnap.assessments?.responsesScoreSum, 2),
  };
  const tgtResp = {
    total: Number(targetSnap.assessments?.responsesTotal ?? 0),
    scored: Number(targetSnap.assessments?.responsesScored ?? 0),
    scoreSum: normalizeDecimalString(targetSnap.assessments?.responsesScoreSum, 2),
  };
  const respMatch =
    srcResp.total === tgtResp.total &&
    srcResp.scored === tgtResp.scored &&
    srcResp.scoreSum === tgtResp.scoreSum;

  checks.push({
    name: "assessments_parity",
    label: "Phiếu & điểm đánh giá (assignments + responses)",
    passed: statusMatch && respMatch,
    detail: [
      `status_matrix=${statusMatch ? "KHỚP" : "LỆCH"}`,
      `responses(src=${srcResp.total},tgt=${tgtResp.total})`,
      `scored(src=${srcResp.scored},tgt=${tgtResp.scored})`,
      `score_sum(src=${srcResp.scoreSum},tgt=${tgtResp.scoreSum})`,
    ].join(" | "),
  });

  // 5. Local avatar files on disk
  if (avatarAudit) {
    const avatarOk =
      avatarAudit.remainingSupabaseUrls === 0 &&
      avatarAudit.missingOrInvalidFiles.length === 0;
    checks.push({
      name: "avatar_files",
      label: "Ảnh chân dung local trên đĩa",
      passed: avatarOk,
      detail: `checked=${avatarAudit.localChecked} | remaining_supabase=${avatarAudit.remainingSupabaseUrls} | missing_or_invalid=${avatarAudit.missingOrInvalidFiles.length}`,
    });
  }

  const allPassed = checks.every((c) => c.passed);
  return {
    allPassed,
    checks,
    tableDiffs,
    summary: {
      totalTables: allTables.length,
      mismatchedTableCount: mismatchedTables.length,
      checksPassed: checks.filter((c) => c.passed).length,
      checksTotal: checks.length,
    },
  };
}

async function collectPgSnapshot(client, { isTarget = false } = {}) {
  const tablesRes = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  const tableCounts = {};
  for (const row of tablesRes.rows) {
    const t = String(row.table_name);
    const cntRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM public.${quoteIdent(t)}`
    );
    tableCounts[t] = Number(cntRes.rows[0]?.cnt ?? 0);
  }

  const auth = {
    activeUsers: null,
    activeWithValidBcrypt: null,
    totalWithValidBcrypt: null,
    duplicateLowerEmails: 0,
  };

  if (isTarget) {
    const usersAuthRes = await client.query(
      `
      SELECT
        COUNT(*) FILTER (WHERE is_active = true)::int AS active_users,
        COUNT(*) FILTER (WHERE is_active = true AND password_hash ~ $1)::int AS active_valid,
        COUNT(*) FILTER (WHERE password_hash ~ $1)::int AS total_valid
      FROM public.users
      `,
      [BCRYPT_HASH_SQL_RE]
    );
    auth.activeUsers = Number(usersAuthRes.rows[0]?.active_users ?? 0);
    auth.activeWithValidBcrypt = Number(usersAuthRes.rows[0]?.active_valid ?? 0);
    auth.totalWithValidBcrypt = Number(usersAuthRes.rows[0]?.total_valid ?? 0);

    const dupRes = await client.query(`
      SELECT COUNT(*)::int AS dup_groups
      FROM (
        SELECT LOWER(email) FROM public.users GROUP BY LOWER(email) HAVING COUNT(*) > 1
      ) d
    `);
    auth.duplicateLowerEmails = Number(dupRes.rows[0]?.dup_groups ?? 0);
  } else {
    const srcAuthRes = await client.query(
      `
      SELECT
        COUNT(*) FILTER (WHERE pu.id IS NOT NULL AND au.encrypted_password ~ $1)::int AS total_valid,
        COUNT(*) FILTER (WHERE pu.id IS NULL)::int AS orphan_auth_users
      FROM auth.users au
      LEFT JOIN public.users pu ON pu.id = au.id
      `,
      [BCRYPT_HASH_SQL_RE]
    );
    auth.totalWithValidBcrypt = Number(srcAuthRes.rows[0]?.total_valid ?? 0);
    auth.orphanAuthUsers = Number(srcAuthRes.rows[0]?.orphan_auth_users ?? 0);
  }

  const feeRes = await client.query(`
    SELECT
      COUNT(*)::int AS cnt,
      COALESCE(SUM(holes), 0)::bigint AS holes_sum,
      COALESCE(SUM(fee_value), 0)::numeric(18,2) AS fee_value_sum
    FROM public.fee_entries
    WHERE is_voided = false
  `);
  const fees = {
    activeCount: Number(feeRes.rows[0]?.cnt ?? 0),
    activeHolesSum: feeRes.rows[0]?.holes_sum ?? 0,
    activeFeeValueSum: feeRes.rows[0]?.fee_value_sum ?? 0,
  };

  const asgRes = await client.query(`
    SELECT
      status,
      COUNT(*)::int AS cnt,
      COALESCE(SUM(self_total_score), 0)::numeric(18,2) AS self_sum,
      COALESCE(SUM(manager_total_score), 0)::numeric(18,2) AS mgr_sum,
      COALESCE(SUM(calibrated_total_score), 0)::numeric(18,2) AS cal_sum,
      COALESCE(SUM(final_total_score), 0)::numeric(18,2) AS final_sum
    FROM public.assessment_assignments
    GROUP BY status
    ORDER BY status
  `);
  const byStatus = {};
  for (const r of asgRes.rows) {
    byStatus[String(r.status)] = {
      count: Number(r.cnt),
      selfSum: r.self_sum,
      managerSum: r.mgr_sum,
      calibratedSum: r.cal_sum,
      finalSum: r.final_sum,
    };
  }

  const respRes = await client.query(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE score IS NOT NULL)::int AS scored,
      COALESCE(SUM(score), 0)::numeric(18,2) AS score_sum
    FROM public.assessment_responses
  `);

  let avatarUrls = [];
  if (isTarget) {
    const avRes = await client.query(`
      SELECT avatar_url
      FROM public.employees
      WHERE avatar_url IS NOT NULL AND btrim(avatar_url) <> ''
      ORDER BY id
    `);
    avatarUrls = avRes.rows.map((r) => String(r.avatar_url));
  }

  return {
    tableCounts,
    auth,
    fees,
    assessments: {
      byStatus,
      responsesTotal: Number(respRes.rows[0]?.total ?? 0),
      responsesScored: Number(respRes.rows[0]?.scored ?? 0),
      responsesScoreSum: respRes.rows[0]?.score_sum ?? 0,
    },
    avatarUrls,
  };
}

async function fetchRestAll(supabase, table, select, orderCols) {
  const pageSize = 1000;
  const maxPages = 200;
  const rows = [];
  const cols = Array.isArray(orderCols) ? orderCols : orderCols ? [orderCols] : [];
  for (let page = 0; page < maxPages; page += 1) {
    let q = supabase.from(table).select(select).range(page * pageSize, (page + 1) * pageSize - 1);
    for (const col of cols) {
      q = q.order(col, { ascending: true });
    }
    const { data, error } = await q;
    if (error) throw new Error(`[verify REST] Lỗi đọc ${table}: ${error.message}`);
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }
  throw new Error(
    `[verify REST] Bảng ${table} vượt giới hạn phân trang an toàn (${maxPages * pageSize} dòng). Hãy dùng SUPABASE_DB_URL.`
  );
}

async function collectRestSnapshot(supabase, tableNames) {
  const tableCounts = {};
  for (const t of tableNames) {
    const { count, error } = await supabase
      .from(t)
      .select("*", { count: "exact", head: true });
    if (error) throw new Error(`[verify REST] Lỗi đếm ${t}: ${error.message}`);
    tableCounts[t] = Number(count ?? 0);
  }

  const feeRows = await fetchRestAll(supabase, "fee_entries", "id, holes, fee_value, is_voided", "id");
  let activeCount = 0;
  let activeHolesSum = 0;
  let activeFeeValueSum = 0;
  for (const r of feeRows) {
    if (r.is_voided === false) {
      activeCount += 1;
      activeHolesSum += Number(r.holes || 0);
      activeFeeValueSum += Number(r.fee_value || 0);
    }
  }

  const asgRows = await fetchRestAll(
    supabase,
    "assessment_assignments",
    "id, status, self_total_score, manager_total_score, calibrated_total_score, final_total_score",
    "id"
  );
  const byStatus = {};
  for (const r of asgRows) {
    const st = String(r.status);
    if (!byStatus[st]) {
      byStatus[st] = { count: 0, selfSum: 0, managerSum: 0, calibratedSum: 0, finalSum: 0 };
    }
    byStatus[st].count += 1;
    byStatus[st].selfSum += Number(r.self_total_score || 0);
    byStatus[st].managerSum += Number(r.manager_total_score || 0);
    byStatus[st].calibratedSum += Number(r.calibrated_total_score || 0);
    byStatus[st].finalSum += Number(r.final_total_score || 0);
  }

  const respRows = await fetchRestAll(supabase, "assessment_responses", "id, score", "id");
  let scored = 0;
  let scoreSum = 0;
  for (const r of respRows) {
    if (r.score !== null && r.score !== undefined) {
      scored += 1;
      scoreSum += Number(r.score);
    }
  }

  return {
    tableCounts,
    auth: { totalWithValidBcrypt: null },
    fees: { activeCount, activeHolesSum, activeFeeValueSum },
    assessments: {
      byStatus,
      responsesTotal: respRows.length,
      responsesScored: scored,
      responsesScoreSum: scoreSum,
    },
  };
}

function formatVerificationReport(report) {
  const lines = [
    "",
    "=== BÁO CÁO ĐỐI SOÁT DI CHUYỂN SUPABASE -> POSTGRESQL ===",
    ...report.checks.map(
      (c) => `[${c.passed ? "PASS" : "FAIL"}] ${c.label}: ${c.detail}`
    ),
    "",
    "--- Chi tiết số dòng từng bảng ---",
    ...report.tableDiffs.map(
      (t) =>
        `  [${t.match ? "PASS" : "FAIL"}] public.${t.table.padEnd(28)} src=${String(t.sourceCount).padStart(6)} | tgt=${String(t.targetCount).padStart(6)}`
    ),
    "",
    report.allPassed
      ? `KẾT LUẬN: PASS 100% (${report.summary.checksPassed}/${report.summary.checksTotal} hạng mục, ${report.summary.totalTables} bảng khớp tuyệt đối)`
      : `KẾT LUẬN: FAIL (${report.summary.checksPassed}/${report.summary.checksTotal} hạng mục đạt, ${report.summary.mismatchedTableCount} bảng lệch)`,
  ];
  return lines.join("\n");
}

export async function verifyMigration({
  sourceDbUrl,
  supabaseUrl,
  serviceRoleKey,
  targetDatabaseUrl,
  avatarDir,
  skipAvatars = false,
  logger = console,
} = {}) {
  if (!targetDatabaseUrl?.trim()) {
    throw new Error("[verify-migration] Thiếu TARGET_DATABASE_URL (hoặc DATABASE_URL / --target).");
  }
  const hasDirectSource = Boolean(sourceDbUrl?.trim());
  const hasRestSource = Boolean(supabaseUrl?.trim() && serviceRoleKey?.trim());
  if (!hasDirectSource && !hasRestSource) {
    throw new Error(
      "[verify-migration] Thiếu nguồn đối soát. Cần SUPABASE_DB_URL HOẶC NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  logger.log(`[verify-migration] Đích: ${maskDatabaseUrl(targetDatabaseUrl)}`);
  const targetClient = createPgClient(targetDatabaseUrl.trim());
  await targetClient.connect();

  let sourceClient = null;
  try {
    const targetSnap = await collectPgSnapshot(targetClient, { isTarget: true });
    let sourceSnap;
    if (hasDirectSource) {
      logger.log(`[verify-migration] Nguồn (direct pg): ${maskDatabaseUrl(sourceDbUrl)}`);
      sourceClient = createPgClient(sourceDbUrl.trim(), { sslAuto: true });
      await sourceClient.connect();
      sourceSnap = await collectPgSnapshot(sourceClient, { isTarget: false });
    } else {
      logger.warn(
        "[verify-migration] Nguồn (REST fallback): Không thể kiểm tra auth.users.encrypted_password từ nguồn REST."
      );
      const supabase = createClient(supabaseUrl.trim(), serviceRoleKey.trim(), {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      sourceSnap = await collectRestSnapshot(
        supabase,
        Object.keys(targetSnap.tableCounts).sort()
      );
    }

    const avatarAudit = skipAvatars
      ? null
      : await auditLocalAvatarFiles(
          targetSnap.avatarUrls,
          avatarDir || process.env.AVATAR_STORAGE_DIR || ".edp-avatars"
        );

    const report = compareVerificationSnapshots(sourceSnap, targetSnap, avatarAudit);
    logger.log(formatVerificationReport(report));
    if (avatarAudit && avatarAudit.missingOrInvalidFiles.length > 0) {
      for (const f of avatarAudit.missingOrInvalidFiles.slice(0, 20)) {
        logger.error(`  - Avatar lỗi: ${f.url} (${f.reason})`);
      }
    }
    return report;
  } finally {
    await sourceClient?.end().catch(() => undefined);
    await targetClient.end().catch(() => undefined);
  }
}

function printHelp() {
  console.log(`
EDP Caddie — Đối soát 100% số dòng, mật khẩu bcrypt, fee, đánh giá & ảnh avatar

Cách dùng:
  node scripts/vps/verify-migration.mjs [tùy chọn]

Biến môi trường:
  SUPABASE_DB_URL                (Ưu tiên) Nguồn Supabase Postgres trực tiếp
  NEXT_PUBLIC_SUPABASE_URL       (Dự phòng) Nguồn Supabase REST
  SUPABASE_SERVICE_ROLE_KEY      (Dự phòng) Service Role key cho REST
  TARGET_DATABASE_URL            Postgres đích (hoặc DATABASE_URL)
  AVATAR_STORAGE_DIR             Thư mục avatar local (mặc định: .edp-avatars)

Tùy chọn:
  --source <url>      Ghi đè SUPABASE_DB_URL
  --target <url>      Ghi đè TARGET_DATABASE_URL
  --avatar-dir <dir>  Ghi đè AVATAR_STORAGE_DIR
  --skip-avatars      Bỏ qua kiểm tra file ảnh avatar trên đĩa
  --env-file <path>   Nạp biến môi trường từ file .env
  -h, --help          Hiện hướng dẫn này

Mã thoát:
  0 = PASS 100% | 1 = Có bất kỳ sai lệch nào (dù chỉ 1 dòng)
`.trim());
}

async function main() {
  const { flags } = parseCliArgs(process.argv.slice(2));
  if (flags.help) {
    printHelp();
    return;
  }
  if (typeof flags["env-file"] === "string") {
    loadDotEnvIfPresent(flags["env-file"]);
  }

  const report = await verifyMigration({
    sourceDbUrl:
      (typeof flags.source === "string" ? flags.source : undefined) ||
      process.env.SUPABASE_DB_URL,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    targetDatabaseUrl:
      (typeof flags.target === "string" ? flags.target : undefined) ||
      process.env.TARGET_DATABASE_URL ||
      process.env.DATABASE_URL,
    avatarDir:
      (typeof flags["avatar-dir"] === "string" ? flags["avatar-dir"] : undefined) ||
      process.env.AVATAR_STORAGE_DIR ||
      ".edp-avatars",
    skipAvatars: Boolean(flags["skip-avatars"]),
  });

  if (!report.allPassed) {
    process.exit(1);
  }
}

if (isDirectCliExecution(import.meta.url)) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
