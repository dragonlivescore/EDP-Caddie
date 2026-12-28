import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  assertSafeTargetDatabaseUrl,
  createPgClient,
  isDirectCliExecution,
  loadDotEnvIfPresent,
  maskDatabaseUrl,
  parseCliArgs,
} from "./_pg-helpers.mjs";

/**
 * So sánh thứ tự file migration theo tiền tố phiên bản trước dấu "_" đầu tiên.
 * Đảm bảo `0013_department_secretary_role.sql` luôn chạy TRƯỚC `001301_primary_team_assessment_rls.sql`,
 * và cả hai đều chạy TRƯỚC `0014_fee_signing_module.sql` (khớp thứ tự thực tế trên Supabase).
 */
export function compareMigrationVersion(fileA, fileB) {
  const prefixA = fileA.split("_")[0];
  const prefixB = fileB.split("_")[0];
  if (prefixA < prefixB) return -1;
  if (prefixA > prefixB) return 1;
  if (fileA < fileB) return -1;
  if (fileA > fileB) return 1;
  return 0;
}

export function collectMigrationFiles(rootDir = process.cwd()) {
  const groups = [
    { group: "supabase/migrations", dir: path.resolve(rootDir, "supabase", "migrations") },
    { group: "postgres", dir: path.resolve(rootDir, "postgres") },
  ];

  const collected = [];
  for (const { group, dir } of groups) {
    if (!fs.existsSync(dir)) {
      continue;
    }
    const entries = fs
      .readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".sql"))
      .sort(compareMigrationVersion);

    for (const filename of entries) {
      collected.push({
        key: `${group}/${filename}`,
        group,
        filename,
        fullPath: path.join(dir, filename),
      });
    }
  }

  return collected;
}

/**
 * Khối shim idempotent giúp chạy nguyên bản toàn bộ migration Supabase gốc
 * trên PostgreSQL 16 thuần (không có GoTrue/Storage/PostgREST), bảo toàn 100%
 * FOREIGN KEY, TRIGGER, CHECK CONSTRAINT, VIEW và INDEX.
 */
export function buildBareMetalShimSql() {
  return `
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "unaccent";

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (
  id UUID PRIMARY KEY,
  email TEXT
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULL::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT 'authenticated'::text;
$$;

CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (
  id TEXT PRIMARY KEY,
  name TEXT,
  public BOOLEAN DEFAULT false,
  file_size_limit BIGINT,
  allowed_mime_types TEXT[]
);

CREATE TABLE IF NOT EXISTS storage.objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id TEXT,
  name TEXT,
  owner UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  metadata JSONB
);

CREATE OR REPLACE FUNCTION storage.foldername(name TEXT)
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT string_to_array(regexp_replace(COALESCE(name, ''), '^/+', ''), '/');
$$;

CREATE SCHEMA IF NOT EXISTS app;
CREATE TABLE IF NOT EXISTS app._vps_schema_migrations (
  filename TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`.trim();
}

function validateSqlDollarQuotes(sql, fileKey) {
  const matches = sql.match(/\$\$|\$[a-zA-Z_][a-zA-Z0-9_]*\$/g) || [];
  const counts = new Map();
  for (const tag of matches) {
    counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  for (const [tag, count] of counts.entries()) {
    if (count % 2 !== 0) {
      throw new Error(
        `[${fileKey}] Phát hiện thẻ dollar-quote "${tag}" không cân bằng (${count} lần).`
      );
    }
  }
}

export async function applySchema({
  targetDatabaseUrl,
  rootDir = process.cwd(),
  dryRun = false,
  logger = console,
} = {}) {
  const files = collectMigrationFiles(rootDir);
  if (files.length === 0) {
    throw new Error("Không tìm thấy file migration .sql nào trong supabase/migrations/ hoặc postgres/.");
  }

  const loaded = files.map((file) => {
    const sql = fs.readFileSync(file.fullPath, "utf8");
    if (!sql.trim()) {
      throw new Error(`File migration rỗng: ${file.key}`);
    }
    validateSqlDollarQuotes(sql, file.key);
    const sha256 = crypto.createHash("sha256").update(sql).digest("hex");
    return { ...file, sql, sha256 };
  });

  if (dryRun) {
    logger.log(`[apply-schema] DRY RUN — Đã kiểm tra ${loaded.length} file SQL (bao gồm shim auth/storage/app):`);
    loaded.forEach((f, idx) => {
      logger.log(`  [${String(idx + 1).padStart(2, "0")}/${loaded.length}] ${f.key} (sha256:${f.sha256.slice(0, 8)})`);
    });
    logger.log("[apply-schema] DRY RUN hoàn tất — Không kết nối database.");
    return { total: loaded.length, applied: 0, skipped: 0, dryRun: true, files: loaded.map((f) => f.key) };
  }

  const safeUrl = assertSafeTargetDatabaseUrl(targetDatabaseUrl, "apply-schema");
  logger.log(`[apply-schema] Kết nối Postgres đích: ${maskDatabaseUrl(safeUrl)}`);
  const client = createPgClient(safeUrl);
  await client.connect();

  let applied = 0;
  let skipped = 0;
  try {
    logger.log("[apply-schema] Khởi tạo bare-metal shim (pgcrypto, unaccent, roles, auth, storage, app)...");
    await client.query(buildBareMetalShimSql());

    const existingRes = await client.query(
      "SELECT filename, sha256 FROM app._vps_schema_migrations"
    );
    const existingMap = new Map(
      existingRes.rows.map((r) => [String(r.filename), String(r.sha256)])
    );

    for (let i = 0; i < loaded.length; i += 1) {
      const file = loaded[i];
      const prefix = `[${String(i + 1).padStart(2, "0")}/${loaded.length}] ${file.key}`;
      const prevHash = existingMap.get(file.key);
      if (prevHash) {
        if (prevHash !== file.sha256) {
          logger.warn(`  ${prefix} — SKIP (đã chạy trước đó, CẢNH BÁO sha256 thay đổi: ${prevHash.slice(0, 8)} -> ${file.sha256.slice(0, 8)})`);
        } else {
          logger.log(`  ${prefix} — SKIP (đã áp dụng)`);
        }
        skipped += 1;
        continue;
      }

      logger.log(`  ${prefix} — APPLY...`);
      await client.query("BEGIN");
      try {
        await client.query(file.sql);
        await client.query(
          "INSERT INTO app._vps_schema_migrations (filename, sha256) VALUES ($1, $2)",
          [file.key, file.sha256]
        );
        await client.query("COMMIT");
        applied += 1;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        const detail = err?.detail ? ` | Detail: ${err.detail}` : "";
        const pos = err?.position ? ` | Position: ${err.position}` : "";
        throw new Error(
          `[apply-schema] Lỗi khi áp dụng ${file.key}: ${err?.message || String(err)}${detail}${pos}`
        );
      }
    }

    logger.log(`[apply-schema] PASS — Tổng: ${loaded.length} | Mới áp dụng: ${applied} | Bỏ qua: ${skipped}`);
    return { total: loaded.length, applied, skipped, dryRun: false, files: loaded.map((f) => f.key) };
  } finally {
    await client.end().catch(() => undefined);
  }
}

function printHelp() {
  console.log(`
EDP Caddie — Áp dụng schema lên PostgreSQL 16 thuần (VPS / Local)

Cách dùng:
  node scripts/vps/apply-schema.mjs [tùy chọn]

Tùy chọn:
  --target <url>     Chuỗi kết nối Postgres đích (mặc định: TARGET_DATABASE_URL hoặc DATABASE_URL)
  --env-file <path>  Nạp thêm biến môi trường từ file .env trước khi chạy
  --dry-run          Chỉ liệt kê & kiểm tra cú pháp cơ bản 35 file SQL, không kết nối DB
  -h, --help         Hiện hướng dẫn này

Lưu ý an toàn:
  Script tự động TỪ CHỐI nếu --target / TARGET_DATABASE_URL trỏ tới Supabase Cloud (*.supabase.co).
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
  const targetDatabaseUrl =
    (typeof flags.target === "string" ? flags.target : undefined) ||
    process.env.TARGET_DATABASE_URL ||
    process.env.DATABASE_URL;

  await applySchema({
    targetDatabaseUrl,
    dryRun: Boolean(flags["dry-run"]),
  });
}

if (isDirectCliExecution(import.meta.url)) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
