import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  LOCAL_AVATAR_URL_RE,
  assertSafeTargetDatabaseUrl,
  createPgClient,
  detectImageExtension,
  isDirectCliExecution,
  loadDotEnvIfPresent,
  maskDatabaseUrl,
  parseCliArgs,
  quoteIdent,
} from "./_pg-helpers.mjs";

const MAX_AVATAR_DOWNLOAD_BYTES = 5 * 1024 * 1024;
const AVATAR_FETCH_TIMEOUT_MS = 15_000;
const SUPABASE_AVATAR_URL_RE = /\/storage\/v1\/object\//i;

function isTrustedSupabaseStorageHost(rawUrl, configuredSupabaseUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (
    host.endsWith(".supabase.co") ||
    host.endsWith(".supabase.in") ||
    host.endsWith(".supabase.com")
  ) {
    return true;
  }
  if (configuredSupabaseUrl) {
    try {
      const expected = new URL(configuredSupabaseUrl);
      return expected.protocol === "https:" && parsed.origin === expected.origin;
    } catch {
      return false;
    }
  }
  return false;
}

export function isSupabaseAvatarUrl(url, configuredSupabaseUrl = null) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || LOCAL_AVATAR_URL_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (isTrustedSupabaseStorageHost(trimmed, configuredSupabaseUrl)) {
      return SUPABASE_AVATAR_URL_RE.test(parsed.pathname);
    }
    return false;
  } catch {
    return false;
  }
}

export function buildMigratedAvatarFilename(
  employeeId,
  bytes,
  ext,
  timestampMs = Date.now()
) {
  const safePrefix = String(employeeId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!safePrefix || !/^[a-zA-Z0-9_-]+$/.test(safePrefix)) {
    throw new Error(`Mã nhân sự không hợp lệ để lưu avatar: ${String(employeeId)}`);
  }
  const normalizedExt = String(ext || "").toLowerCase();
  if (!["jpg", "jpeg", "png", "webp"].includes(normalizedExt)) {
    throw new Error(`Đuôi ảnh không hợp lệ: ${normalizedExt}`);
  }
  const hash8 = crypto
    .createHash("sha256")
    .update(bytes)
    .digest("hex")
    .slice(0, 8);
  const ts = Math.trunc(Number(timestampMs));
  const filename = `${safePrefix}_${ts}_${hash8}.${normalizedExt}`;
  return {
    filename,
    url: `/api/avatars/${filename}?v=${ts}`,
  };
}

export function serializeValueForPg(value, colMeta) {
  if (value === null || value === undefined) return null;
  const dataType = (colMeta?.dataType || "").toLowerCase();
  if (dataType === "jsonb" || dataType === "json") {
    // Cả node-postgres mặc định lẫn PostgREST đều đã JSON.parse giá trị json/jsonb,
    // nên luôn JSON.stringify để bảo toàn cả JSON string scalar lẫn array/object.
    return JSON.stringify(value);
  }
  if (dataType === "array") {
    return value;
  }
  return value;
}

export function buildUpsertStatement(tableName, columns, pkColumns, rowCount) {
  if (!Array.isArray(columns) || columns.length === 0) {
    throw new Error(`Bảng ${tableName} không có cột để insert.`);
  }
  if (rowCount <= 0) {
    throw new Error(`Số dòng insert cho bảng ${tableName} phải > 0.`);
  }

  const quotedTable = `public.${quoteIdent(tableName)}`;
  const quotedCols = columns.map(quoteIdent).join(", ");
  const valueGroups = [];
  let paramIdx = 1;
  for (let r = 0; r < rowCount; r += 1) {
    const placeholders = [];
    for (let c = 0; c < columns.length; c += 1) {
      placeholders.push(`$${paramIdx}`);
      paramIdx += 1;
    }
    valueGroups.push(`(${placeholders.join(", ")})`);
  }

  let sql = `INSERT INTO ${quotedTable} (${quotedCols}) VALUES ${valueGroups.join(", ")}`;

  if (Array.isArray(pkColumns) && pkColumns.length > 0) {
    const pkSet = new Set(pkColumns);
    const conflictTarget = pkColumns.map(quoteIdent).join(", ");
    const nonPkCols = columns.filter((c) => !pkSet.has(c));
    if (nonPkCols.length === 0) {
      sql += ` ON CONFLICT (${conflictTarget}) DO NOTHING`;
    } else {
      const updates = nonPkCols.map((col) => {
        const q = quoteIdent(col);
        if (tableName === "users" && col === "password_hash") {
          return `${q} = COALESCE(EXCLUDED.${q}, ${quotedTable}.${q})`;
        }
        if (tableName === "users" && col === "session_version") {
          return `${q} = COALESCE(${quotedTable}.${q}, EXCLUDED.${q})`;
        }
        if (tableName === "employees" && col === "avatar_url") {
          return `${q} = CASE WHEN ${quotedTable}.${q} ~ '^/api/avatars/' THEN ${quotedTable}.${q} ELSE EXCLUDED.${q} END`;
        }
        return `${q} = EXCLUDED.${q}`;
      });
      sql += ` ON CONFLICT (${conflictTarget}) DO UPDATE SET ${updates.join(", ")}`;
    }
  }

  return sql;
}

async function discoverPublicTables(client) {
  const tablesRes = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);

  const tables = [];
  for (const row of tablesRes.rows) {
    const name = String(row.table_name);
    const colsRes = await client.query(
      `
      SELECT column_name, data_type, udt_name, is_generated
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
      `,
      [name]
    );
    const pkRes = await client.query(
      `
      SELECT kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
       AND tc.table_schema = kcu.table_schema
       AND tc.table_name = kcu.table_name
      WHERE tc.constraint_type = 'PRIMARY KEY'
        AND tc.table_schema = 'public'
        AND tc.table_name = $1
      ORDER BY kcu.ordinal_position
      `,
      [name]
    );
    const columns = colsRes.rows
      .filter((c) => String(c.is_generated || "NEVER").toUpperCase() === "NEVER")
      .map((c) => ({
        name: String(c.column_name),
        dataType: String(c.data_type),
        udtName: String(c.udt_name),
      }));
    const pkColumns = pkRes.rows.map((r) => String(r.column_name));
    tables.push({ name, columns, pkColumns });
  }
  return tables;
}

async function fetchAllRowsViaRest(supabase, tableName, pkColumns) {
  const pageSize = 1000;
  const maxPages = 200;
  const rows = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    let query = supabase.from(tableName).select("*").range(from, to);
    for (const col of pkColumns) {
      query = query.order(col, { ascending: true });
    }
    const { data, error } = await query;
    if (error) {
      throw new Error(`[REST] Lỗi đọc bảng public.${tableName}: ${error.message}`);
    }
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }
  throw new Error(
    `[REST] Bảng public.${tableName} vượt giới hạn phân trang an toàn (${maxPages * pageSize} dòng). Hãy dùng SUPABASE_DB_URL (direct pg).`
  );
}

function findDuplicateLowerEmails(usersRows) {
  const seen = new Map();
  const duplicates = [];
  for (const row of usersRows) {
    const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
    if (!email) continue;
    const count = (seen.get(email) || 0) + 1;
    seen.set(email, count);
    if (count === 2) {
      duplicates.push(email);
    }
  }
  return duplicates;
}

async function checkForeignKeyIntegrity(client) {
  const fkRes = await client.query(`
    SELECT
      con.conname AS constraint_name,
      src.relname AS source_table,
      ref.relname AS ref_table,
      ARRAY(
        SELECT a.attname::text
        FROM unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
        ORDER BY k.ord
      ) AS source_cols,
      ARRAY(
        SELECT a.attname::text
        FROM unnest(con.confkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.attnum
        ORDER BY k.ord
      ) AS ref_cols,
      rn.nspname AS ref_schema
    FROM pg_constraint con
    JOIN pg_class src ON src.oid = con.conrelid
    JOIN pg_class ref ON ref.oid = con.confrelid
    JOIN pg_namespace rn ON rn.oid = ref.relnamespace
    WHERE con.contype = 'f'
      AND con.connamespace = 'public'::regnamespace
    ORDER BY src.relname, con.conname
  `);

  const violations = [];
  for (const fk of fkRes.rows) {
    if (fk.ref_schema !== "public") continue;
    const srcCols = fk.source_cols;
    const refCols = fk.ref_cols;
    const notNullCond = srcCols
      .map((c) => `s.${quoteIdent(c)} IS NOT NULL`)
      .join(" AND ");
    const joinCond = srcCols
      .map((c, idx) => `r.${quoteIdent(refCols[idx])} = s.${quoteIdent(c)}`)
      .join(" AND ");
    const checkSql = `
      SELECT COUNT(*)::int AS cnt
      FROM public.${quoteIdent(fk.source_table)} s
      WHERE ${notNullCond}
        AND NOT EXISTS (
          SELECT 1 FROM public.${quoteIdent(fk.ref_table)} r WHERE ${joinCond}
        )
    `;
    const checkRes = await client.query(checkSql);
    const cnt = Number(checkRes.rows[0]?.cnt ?? 0);
    if (cnt > 0) {
      violations.push(
        `${fk.source_table}.${fk.constraint_name} -> ${fk.ref_table}: ${cnt} dòng mồ côi`
      );
    }
  }
  return violations;
}

async function syncEmployeeAvatars({
  targetClient,
  avatarDir,
  serviceRoleKey,
  configuredSupabaseUrl,
  logger = console,
}) {
  const res = await targetClient.query(
    `
    SELECT id, employee_code, avatar_url
    FROM public.employees
    WHERE avatar_url IS NOT NULL AND btrim(avatar_url) <> ''
    ORDER BY id
    `
  );

  const rootDir = path.resolve(avatarDir);
  await fs.mkdir(rootDir, { recursive: true });

  let downloaded = 0;
  let skippedLocal = 0;
  let skippedOther = 0;
  const failures = [];

  for (const row of res.rows) {
    const id = String(row.id);
    const url = String(row.avatar_url).trim();
    if (LOCAL_AVATAR_URL_RE.test(url)) {
      skippedLocal += 1;
      continue;
    }
    if (!isSupabaseAvatarUrl(url, configuredSupabaseUrl)) {
      skippedOther += 1;
      continue;
    }

    try {
      const fetchOpts = {
        redirect: "error",
        signal: AbortSignal.timeout(AVATAR_FETCH_TIMEOUT_MS),
      };
      let response = await fetch(url, fetchOpts);
      if (
        !response.ok &&
        serviceRoleKey &&
        isTrustedSupabaseStorageHost(url, configuredSupabaseUrl)
      ) {
        response = await fetch(url, {
          ...fetchOpts,
          headers: { Authorization: `Bearer ${serviceRoleKey}` },
        });
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      const contentLen = Number(response.headers.get("content-length") || 0);
      if (Number.isFinite(contentLen) && contentLen > MAX_AVATAR_DOWNLOAD_BYTES) {
        throw new Error(`Tệp ảnh vượt giới hạn 5 MB (${contentLen} bytes)`);
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength <= 0) {
        throw new Error("Tệp ảnh rỗng (0 byte)");
      }
      if (bytes.byteLength > MAX_AVATAR_DOWNLOAD_BYTES) {
        throw new Error(`Tệp ảnh vượt giới hạn 5 MB (${bytes.byteLength} bytes)`);
      }
      const ext = detectImageExtension(bytes);
      if (!ext) {
        throw new Error("Chữ ký tệp không phải JPG/PNG/WebP hợp lệ");
      }

      const { filename, url: localUrl } = buildMigratedAvatarFilename(id, bytes, ext);
      const targetPath = path.resolve(rootDir, filename);
      const rel = path.relative(rootDir, targetPath);
      if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
        throw new Error(`Đường dẫn avatar vượt phạm vi thư mục: ${filename}`);
      }
      const tempPath = path.resolve(rootDir, `.tmp_${filename}_${process.pid}`);
      try {
        await fs.writeFile(tempPath, bytes);
        await fs.rename(tempPath, targetPath);
      } catch (writeErr) {
        await fs.unlink(tempPath).catch(() => undefined);
        throw writeErr;
      }

      await targetClient.query(
        "UPDATE public.employees SET avatar_url = $1 WHERE id = $2",
        [localUrl, id]
      );
      downloaded += 1;
    } catch (err) {
      failures.push({
        employeeId: id,
        employeeCode: row.employee_code,
        url,
        error: err?.message || String(err),
      });
    }
  }

  logger.log(
    `[migrate] Avatar sync: đã tải=${downloaded} | bỏ qua (local)=${skippedLocal} | bỏ qua (URL khác)=${skippedOther} | lỗi=${failures.length}`
  );
  if (failures.length > 0) {
    for (const f of failures) {
      logger.error(`  - Avatar lỗi [${f.employeeCode || f.employeeId}]: ${f.error} (${f.url})`);
    }
  }
  return { downloaded, skippedLocal, skippedOther, failures };
}

export async function migrateFromSupabase({
  sourceDbUrl,
  supabaseUrl,
  serviceRoleKey,
  targetDatabaseUrl,
  avatarDir,
  mode,
  cleanTarget = false,
  skipAvatars = false,
  dryRun = false,
  logger = console,
} = {}) {
  const safeTargetUrl = assertSafeTargetDatabaseUrl(
    targetDatabaseUrl,
    "migrate-from-supabase"
  );

  const resolvedMode =
    mode === "direct" || mode === "rest"
      ? mode
      : sourceDbUrl?.trim()
        ? "direct"
        : supabaseUrl?.trim() && serviceRoleKey?.trim()
          ? "rest"
          : null;

  if (!resolvedMode) {
    throw new Error(
      "[migrate-from-supabase] Thiếu thông tin nguồn. Cần SUPABASE_DB_URL (ưu tiên — copy cả mật khẩu bcrypt) HOẶC cặp NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  if (resolvedMode === "direct" && !sourceDbUrl?.trim()) {
    throw new Error("[migrate-from-supabase] --mode direct yêu cầu SUPABASE_DB_URL (hoặc --source).");
  }
  if (resolvedMode === "rest" && (!supabaseUrl?.trim() || !serviceRoleKey?.trim())) {
    throw new Error(
      "[migrate-from-supabase] --mode rest yêu cầu NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  if (resolvedMode === "rest") {
    logger.warn(
      "[migrate-from-supabase] CẢNH BÁO: Chế độ REST không lấy được auth.users.encrypted_password. Đêm cắt chuyển chính thức BẮT BUỘC dùng SUPABASE_DB_URL để giữ nguyên 100% mật khẩu nhân sự!"
    );
  }

  if (dryRun) {
    logger.log(`[migrate-from-supabase] DRY RUN — Chế độ nguồn: ${resolvedMode}`);
    logger.log(`  Đích: ${maskDatabaseUrl(safeTargetUrl)}`);
    logger.log(`  Nguồn: ${resolvedMode === "direct" ? maskDatabaseUrl(sourceDbUrl) : supabaseUrl}`);
    logger.log(`  Clean target: ${cleanTarget ? "CÓ" : "KHÔNG"} | Sync avatars: ${skipAvatars ? "KHÔNG" : `CÓ (${path.resolve(avatarDir || ".edp-avatars")})`}`);
    return { dryRun: true, mode: resolvedMode };
  }

  const targetClient = createPgClient(safeTargetUrl);
  await targetClient.connect();

  let sourceClient = null;
  let supabaseRest = null;
  try {
    if (resolvedMode === "direct") {
      sourceClient = createPgClient(sourceDbUrl.trim(), { sslAuto: true });
      await sourceClient.connect();
    } else {
      supabaseRest = createClient(supabaseUrl.trim(), serviceRoleKey.trim(), {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }

    const targetTables = await discoverPublicTables(targetClient);
    if (targetTables.length === 0) {
      throw new Error(
        "[migrate-from-supabase] DB đích chưa có bảng nào trong schema public. Hãy chạy apply-schema.mjs trước."
      );
    }

    let sourceTableSet = null;
    const authById = new Map();
    if (sourceClient) {
      const srcTablesRes = await sourceClient.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
      );
      sourceTableSet = new Set(srcTablesRes.rows.map((r) => String(r.table_name)));

      const authRes = await sourceClient.query(
        `SELECT id, email, encrypted_password, created_at FROM auth.users`
      );
      for (const row of authRes.rows) {
        authById.set(String(row.id), {
          email: row.email,
          encryptedPassword: row.encrypted_password ?? null,
          createdAt: row.created_at ?? null,
        });
      }
      logger.log(`[migrate] Đã đọc ${authById.size} tài khoản từ auth.users nguồn.`);
    }

    const tableStats = [];
    await targetClient.query("BEGIN");
    try {
      try {
        await targetClient.query("SET LOCAL session_replication_role = 'replica'");
      } catch (roleErr) {
        if (roleErr?.code === "42501") {
          throw new Error(
            "[migrate-from-supabase] Tài khoản Postgres đích không có quyền SET session_replication_role = 'replica'. Hãy chạy bằng superuser postgres hoặc cấp quyền tạm thời."
          );
        }
        throw roleErr;
      }

      if (cleanTarget) {
        const truncateList = targetTables
          .map((t) => `public.${quoteIdent(t.name)}`)
          .join(", ");
        logger.log(`[migrate] --clean-target: TRUNCATE ${targetTables.length} bảng đích...`);
        await targetClient.query(`TRUNCATE TABLE ${truncateList} RESTART IDENTITY CASCADE`);
      }

      for (const table of targetTables) {
        if (sourceTableSet && !sourceTableSet.has(table.name)) {
          logger.log(`  - public.${table.name}: SKIP (không có ở DB nguồn)`);
          continue;
        }

        let rows;
        let srcColSet = null;
        if (sourceClient) {
          const srcColsRes = await sourceClient.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
            [table.name]
          );
          srcColSet = new Set(srcColsRes.rows.map((c) => String(c.column_name)));
          const dataRes = await sourceClient.query(
            `SELECT * FROM public.${quoteIdent(table.name)}`
          );
          rows = dataRes.rows;
        } else {
          rows = await fetchAllRowsViaRest(supabaseRest, table.name, table.pkColumns);
          if (rows.length > 0) {
            srcColSet = new Set(Object.keys(rows[0]));
          }
        }

        if (rows.length === 0) {
          tableStats.push({ table: table.name, count: 0 });
          continue;
        }

        if (table.name === "users") {
          const dups = findDuplicateLowerEmails(rows);
          if (dups.length > 0) {
            throw new Error(
              `[migrate-from-supabase] Phát hiện email trùng lặp không phân biệt hoa/thường trong public.users: ${dups.join(", ")}. Hãy xử lý trước khi tạo UNIQUE INDEX idx_users_email_lower.`
            );
          }
        }

        // Chỉ insert các cột tồn tại ở nguồn (plus password_hash/session_version cho public.users ở direct mode)
        const insertColumns = table.columns.filter((col) => {
          if (table.name === "users" && resolvedMode === "direct") {
            if (col.name === "password_hash" || col.name === "session_version") {
              return true;
            }
          }
          return !srcColSet || srcColSet.has(col.name);
        });

        const colNames = insertColumns.map((c) => c.name);
        const batchSize = Math.max(
          1,
          Math.min(200, Math.floor(25000 / Math.max(1, colNames.length)))
        );

        for (let i = 0; i < rows.length; i += batchSize) {
          const chunk = rows.slice(i, i + batchSize);
          const params = [];
          for (const rawRow of chunk) {
            const row =
              table.name === "users" && resolvedMode === "direct"
                ? {
                    ...rawRow,
                    password_hash:
                      authById.get(String(rawRow.id))?.encryptedPassword ??
                      rawRow.password_hash ??
                      null,
                    session_version:
                      typeof rawRow.session_version === "number"
                        ? rawRow.session_version
                        : 1,
                  }
                : rawRow;

            for (const col of insertColumns) {
              params.push(serializeValueForPg(row[col.name], col));
            }
          }

          const sql = buildUpsertStatement(
            table.name,
            colNames,
            table.pkColumns,
            chunk.length
          );
          await targetClient.query(sql, params);
        }

        tableStats.push({ table: table.name, count: rows.length });
        logger.log(`  - public.${table.name}: ${rows.length} dòng`);
      }

      await targetClient.query("SET LOCAL session_replication_role = 'origin'");
      const fkViolations = await checkForeignKeyIntegrity(targetClient);
      if (fkViolations.length > 0) {
        throw new Error(
          `[migrate-from-supabase] Kiểm tra khóa ngoại sau nạp thất bại:\n  - ${fkViolations.join("\n  - ")}`
        );
      }

      await targetClient.query("COMMIT");
      logger.log(`[migrate] Transaction dữ liệu COMMIT thành công (${tableStats.length} bảng, 0 lỗi FK).`);
    } catch (txErr) {
      await targetClient.query("ROLLBACK").catch(() => undefined);
      throw txErr;
    }

    let avatarResult = { downloaded: 0, skippedLocal: 0, skippedOther: 0, failures: [] };
    if (!skipAvatars) {
      avatarResult = await syncEmployeeAvatars({
        targetClient,
        avatarDir: avatarDir || process.env.AVATAR_STORAGE_DIR || ".edp-avatars",
        serviceRoleKey: serviceRoleKey?.trim() || null,
        configuredSupabaseUrl: supabaseUrl?.trim() || null,
        logger,
      });
    }

    if (avatarResult.failures.length > 0) {
      throw new Error(
        `[migrate-from-supabase] Có ${avatarResult.failures.length} ảnh avatar tải thất bại. Vui lòng kiểm tra log và chạy lại script.`
      );
    }

    return {
      dryRun: false,
      mode: resolvedMode,
      tables: tableStats,
      avatars: avatarResult,
    };
  } finally {
    await sourceClient?.end().catch(() => undefined);
    await targetClient.end().catch(() => undefined);
  }
}

function printHelp() {
  console.log(`
EDP Caddie — Di chuyển dữ liệu, mật khẩu bcrypt & ảnh avatar từ Supabase sang PostgreSQL đích

Cách dùng:
  node scripts/vps/migrate-from-supabase.mjs [tùy chọn]

Biến môi trường:
  SUPABASE_DB_URL                (Ưu tiên) Chuỗi kết nối Postgres nguồn của Supabase (copy cả auth.users.encrypted_password)
  NEXT_PUBLIC_SUPABASE_URL       (Dự phòng) URL Supabase REST khi không có SUPABASE_DB_URL
  SUPABASE_SERVICE_ROLE_KEY      (Dự phòng) Service Role key để đọc bảng & tải avatar bảo vệ
  TARGET_DATABASE_URL            Chuỗi kết nối Postgres đích (hoặc dùng DATABASE_URL)
  AVATAR_STORAGE_DIR             Thư mục lưu ảnh chân dung (mặc định: .edp-avatars)

Tùy chọn:
  --source <url>      Ghi đè SUPABASE_DB_URL
  --target <url>      Ghi đè TARGET_DATABASE_URL
  --avatar-dir <dir>  Ghi đè AVATAR_STORAGE_DIR
  --mode <direct|rest> Ép chế độ nguồn (mặc định tự động chọn direct nếu có SUPABASE_DB_URL)
  --clean-target      TRUNCATE toàn bộ bảng public.* ở DB đích trước khi nạp (chặn tuyệt đối nếu URL đích là Supabase)
  --skip-avatars      Bỏ qua bước tải & đồng bộ ảnh avatar
  --dry-run           Chỉ kiểm tra cấu hình & in kế hoạch, không ghi DB
  --env-file <path>   Nạp biến môi trường từ file .env
  -h, --help          Hiện hướng dẫn này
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

  await migrateFromSupabase({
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
    mode: typeof flags.mode === "string" ? flags.mode : undefined,
    cleanTarget: Boolean(flags["clean-target"]),
    skipAvatars: Boolean(flags["skip-avatars"]),
    dryRun: Boolean(flags["dry-run"]),
  });
}

if (isDirectCliExecution(import.meta.url)) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
