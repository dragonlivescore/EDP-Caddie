import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  extractLocalAvatarFilename,
  SAFE_AVATAR_FILENAME_RE,
} from "@/lib/storage/avatar-storage";
import {
  BCRYPT_HASH_JS_RE,
  assertSafeTargetDatabaseUrl,
  detectImageExtension,
  isSupabaseHostedUrl,
} from "../../../../scripts/vps/_pg-helpers.mjs";
import {
  buildBareMetalShimSql,
  collectMigrationFiles,
  compareMigrationVersion,
} from "../../../../scripts/vps/apply-schema.mjs";
import {
  buildMigratedAvatarFilename,
  buildUpsertStatement,
  isSupabaseAvatarUrl,
  serializeValueForPg,
} from "../../../../scripts/vps/migrate-from-supabase.mjs";
import {
  auditLocalAvatarFiles,
  compareVerificationSnapshots,
} from "../../../../scripts/vps/verify-migration.mjs";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("Task 6 — _pg-helpers & apply-schema.mjs", () => {
  it("orders 0013 before 001301 before 0014 and collects all 36 SQL files with postgres/0033 last", () => {
    expect(
      compareMigrationVersion(
        "0013_department_secretary_role.sql",
        "001301_primary_team_assessment_rls.sql"
      )
    ).toBeLessThan(0);
    expect(
      compareMigrationVersion(
        "001301_primary_team_assessment_rls.sql",
        "0014_fee_signing_module.sql"
      )
    ).toBeLessThan(0);

    const files = collectMigrationFiles(process.cwd());
    expect(files.length).toBe(36);

    const idx0013 = files.findIndex(
      (f: { filename: string }) => f.filename === "0013_department_secretary_role.sql"
    );
    const idx001301 = files.findIndex(
      (f: { filename: string }) => f.filename === "001301_primary_team_assessment_rls.sql"
    );
    const idx0014 = files.findIndex(
      (f: { filename: string }) => f.filename === "0014_fee_signing_module.sql"
    );
    expect(idx0013).toBeGreaterThan(-1);
    expect(idx0013).toBeLessThan(idx001301);
    expect(idx001301).toBeLessThan(idx0014);
    expect(files[files.length - 1].key).toBe(
      "postgres/0033_standalone_postgres_auth.sql"
    );
  });

  it("generates bare-metal shim SQL covering extensions, roles, auth, storage, and tracking table", () => {
    const sql = buildBareMetalShimSql();
    for (const token of [
      'CREATE EXTENSION IF NOT EXISTS "pgcrypto"',
      'CREATE EXTENSION IF NOT EXISTS "unaccent"',
      "CREATE ROLE anon NOLOGIN",
      "CREATE ROLE authenticated NOLOGIN",
      "CREATE ROLE service_role NOLOGIN",
      "CREATE TABLE IF NOT EXISTS auth.users",
      "CREATE OR REPLACE FUNCTION auth.uid()",
      "CREATE OR REPLACE FUNCTION auth.role()",
      "CREATE TABLE IF NOT EXISTS storage.buckets",
      "CREATE TABLE IF NOT EXISTS storage.objects",
      "CREATE OR REPLACE FUNCTION storage.foldername(",
      "CREATE TABLE IF NOT EXISTS app._vps_schema_migrations",
    ]) {
      expect(sql).toContain(token);
    }
  });

  it("blocks Supabase Cloud URLs (including trailing dot, query host, and multi-host) and accepts local/VPS Postgres URLs", () => {
    expect(
      isSupabaseHostedUrl("postgres://postgres:pw@db.kksscrjcujyuhkcjjosb.supabase.co:5432/postgres")
    ).toBe(true);
    expect(
      isSupabaseHostedUrl("postgres://postgres:pw@db.kksscrjcujyuhkcjjosb.supabase.co.:5432/postgres")
    ).toBe(true);
    expect(
      isSupabaseHostedUrl("postgres://postgres.abc:pw@aws-0-ap-southeast-1.pooler.supabase.com.:6543/postgres")
    ).toBe(true);
    expect(
      isSupabaseHostedUrl("postgres://u:p@localhost:5432/postgres?host=db.abc.supabase.co")
    ).toBe(true);
    expect(
      isSupabaseHostedUrl("postgres://u:p@db.abc.supabase.co,127.0.0.1:5432/postgres")
    ).toBe(true);
    expect(
      () =>
        assertSafeTargetDatabaseUrl(
          "postgres://postgres:pw@db.kksscrjcujyuhkcjjosb.supabase.co:5432/postgres",
          "test"
        )
    ).toThrow(/Supabase Cloud/);
    expect(
      assertSafeTargetDatabaseUrl("postgres://edp:pw@127.0.0.1:5432/edp_caddie", "test")
    ).toBe("postgres://edp:pw@127.0.0.1:5432/edp_caddie");
  });

  it("enforces full 53-char bcrypt body in BCRYPT_HASH_JS_RE", () => {
    const valid = "$2a$10$" + "a".repeat(53);
    expect(BCRYPT_HASH_JS_RE.test(valid)).toBe(true);
    expect(BCRYPT_HASH_JS_RE.test("$2a$10$bad")).toBe(false);
    expect(BCRYPT_HASH_JS_RE.test("$2a$16$" + "a".repeat(53))).toBe(false);
  });
});

describe("Task 6 — migrate-from-supabase.mjs helpers", () => {
  it("serializes JSONB values (including string scalars) as JSON strings while keeping Postgres ARRAY values native", () => {
    const langs = [{ language: "English", level: "B1" }];
    expect(serializeValueForPg(langs, { dataType: "jsonb" })).toBe(
      JSON.stringify(langs)
    );
    expect(serializeValueForPg({ a: 1 }, { dataType: "json" })).toBe('{"a":1}');
    expect(serializeValueForPg("hello", { dataType: "jsonb" })).toBe('"hello"');
    expect(serializeValueForPg('["ok"]', { dataType: "jsonb" })).toBe(
      JSON.stringify('["ok"]')
    );

    const tags = ["friendly", "punctual"];
    expect(serializeValueForPg(tags, { dataType: "ARRAY" })).toBe(tags);
    expect(serializeValueForPg(null, { dataType: "jsonb" })).toBeNull();
  });

  it("builds parameterized upsert SQL safely for single PK, composite PK, PK-only, and public.users", () => {
    expect(
      buildUpsertStatement("employees", ["id", "full_name"], ["id"], 2)
    ).toBe(
      'INSERT INTO public."employees" ("id", "full_name") VALUES ($1, $2), ($3, $4) ON CONFLICT ("id") DO UPDATE SET "full_name" = EXCLUDED."full_name"'
    );

    expect(
      buildUpsertStatement("role_permissions", ["role_id", "permission_id"], ["role_id", "permission_id"], 1)
    ).toBe(
      'INSERT INTO public."role_permissions" ("role_id", "permission_id") VALUES ($1, $2) ON CONFLICT ("role_id", "permission_id") DO NOTHING'
    );

    const empsSql = buildUpsertStatement(
      "employees",
      ["id", "full_name", "avatar_url"],
      ["id"],
      1
    );
    expect(empsSql).toContain(
      `CASE WHEN public."employees"."avatar_url" ~ '^/api/avatars/' THEN public."employees"."avatar_url" ELSE EXCLUDED."avatar_url" END`
    );

    const usersSql = buildUpsertStatement(
      "users",
      ["id", "email", "password_hash", "session_version"],
      ["id"],
      1
    );
    expect(usersSql).toContain(
      '"password_hash" = COALESCE(EXCLUDED."password_hash", public."users"."password_hash")'
    );
    expect(usersSql).toContain(
      '"session_version" = COALESCE(public."users"."session_version", EXCLUDED."session_version")'
    );
  });

  it("builds avatar filenames compatible with Task 4 storage validation and validates magic bytes", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    const html = new Uint8Array(Buffer.from("<html><body>bad</body></html>"));

    expect(detectImageExtension(jpeg)).toBe("jpg");
    expect(detectImageExtension(png)).toBe("png");
    expect(detectImageExtension(webp)).toBe("webp");
    expect(detectImageExtension(html)).toBeNull();

    const migrated = buildMigratedAvatarFilename("emp-123", jpeg, "jpg", 1735300000000);
    expect(SAFE_AVATAR_FILENAME_RE.test(migrated.filename)).toBe(true);
    expect(
      extractLocalAvatarFilename(migrated.url, { expectedEmployeeId: "emp-123" })
    ).toBe(migrated.filename);
    expect(
      extractLocalAvatarFilename(migrated.url, { expectedEmployeeId: "emp-1" })
    ).toBeNull();

    expect(
      isSupabaseAvatarUrl(
        "https://kksscrjcujyuhkcjjosb.supabase.co/storage/v1/object/public/employee-avatars/abc/1.jpg"
      )
    ).toBe(true);
    expect(
      isSupabaseAvatarUrl("https://evil.example/storage/v1/object/public/x.jpg")
    ).toBe(false);
    expect(
      isSupabaseAvatarUrl("http://169.254.169.254/storage/v1/object/latest/meta-data")
    ).toBe(false);
    expect(isSupabaseAvatarUrl(migrated.url)).toBe(false);
  });
});

describe("Task 6 — verify-migration.mjs", () => {
  const baseSnap = () => ({
    tableCounts: {
      users: 205,
      employees: 204,
      fee_entries: 1200,
    },
    auth: {
      activeUsers: 200,
      activeWithValidBcrypt: 200,
      totalWithValidBcrypt: 205,
      duplicateLowerEmails: 0,
    },
    fees: {
      activeCount: 1180,
      activeHolesSum: 21240,
      activeFeeValueSum: "1180.00",
    },
    assessments: {
      byStatus: {
        published: {
          count: 150,
          selfSum: "0.00",
          managerSum: "600.00",
          calibratedSum: "0.00",
          finalSum: "600.00",
        },
      },
      responsesTotal: 750,
      responsesScored: 750,
      responsesScoreSum: "3000.00",
    },
  });

  const cleanAvatarAudit = {
    localChecked: 50,
    remainingSupabaseUrls: 0,
    missingOrInvalidFiles: [],
  };

  it("passes on 100% parity and fails on single-row, hash, duplicate-email, fee, assessment, or avatar discrepancies", () => {
    expect(
      compareVerificationSnapshots(baseSnap(), baseSnap(), cleanAvatarAudit).allPassed
    ).toBe(true);

    const rowMismatch = baseSnap();
    rowMismatch.tableCounts.employees = 203;
    expect(
      compareVerificationSnapshots(baseSnap(), rowMismatch, cleanAvatarAudit).allPassed
    ).toBe(false);

    const missingHash = baseSnap();
    missingHash.auth.activeWithValidBcrypt = 199;
    expect(
      compareVerificationSnapshots(baseSnap(), missingHash, cleanAvatarAudit).allPassed
    ).toBe(false);

    const dupEmail = baseSnap();
    dupEmail.auth.duplicateLowerEmails = 1;
    expect(
      compareVerificationSnapshots(baseSnap(), dupEmail, cleanAvatarAudit).allPassed
    ).toBe(false);

    const feeMismatch = baseSnap();
    feeMismatch.fees.activeHolesSum = 21222;
    expect(
      compareVerificationSnapshots(baseSnap(), feeMismatch, cleanAvatarAudit).allPassed
    ).toBe(false);

    const asgMismatch = baseSnap();
    asgMismatch.assessments.byStatus.published.finalSum = "599.50";
    expect(
      compareVerificationSnapshots(baseSnap(), asgMismatch, cleanAvatarAudit).allPassed
    ).toBe(false);

    expect(
      compareVerificationSnapshots(baseSnap(), baseSnap(), {
        localChecked: 50,
        remainingSupabaseUrls: 1,
        missingOrInvalidFiles: [],
      }).allPassed
    ).toBe(false);

    expect(
      compareVerificationSnapshots(baseSnap(), baseSnap(), {
        localChecked: 50,
        remainingSupabaseUrls: 0,
        missingOrInvalidFiles: [{ url: "/api/avatars/a_1.jpg", reason: "missing" }],
      }).allPassed
    ).toBe(false);
  });

  it("audits real avatar files on disk and detects missing, empty, symlink, and Supabase URLs", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "edp-verify-avatars-"));
    tempDirs.push(dir);

    const goodFile = "emp1_1735300000000_abcdef01.jpg";
    const emptyFile = "emp2_1735300000000_abcdef02.jpg";
    const symlinkName = "emp3_1735300000000_abcdef03.jpg";
    const externalFile = path.join(dir, "outside.jpg");

    await fs.writeFile(path.join(dir, goodFile), Buffer.from([1, 2, 3, 4]));
    await fs.writeFile(path.join(dir, emptyFile), Buffer.alloc(0));
    await fs.writeFile(externalFile, Buffer.from([1, 2, 3]));
    let symlinkCreated = false;
    try {
      await fs.symlink(externalFile, path.join(dir, symlinkName));
      symlinkCreated = true;
    } catch {
      // Windows non-elevated environment may deny symlinks
    }

    const urls = [
      `/api/avatars/${goodFile}?v=1735300000000`,
      `/api/avatars/${emptyFile}?v=1735300000000`,
      `/api/avatars/emp4_1735300000000_abcdef04.jpg`,
      "/api/avatars/../secret.jpg",
      "https://kksscrjcujyuhkcjjosb.supabase.co/storage/v1/object/public/employee-avatars/x/1.jpg",
      ...(symlinkCreated ? [`/api/avatars/${symlinkName}`] : []),
    ];

    const audit = await auditLocalAvatarFiles(urls, dir);
    expect(audit.remainingSupabaseUrls).toBe(1);
    expect(
      audit.missingOrInvalidFiles.some((f: { reason: string }) => f.reason === "invalid_format")
    ).toBe(true);
    expect(
      audit.missingOrInvalidFiles.some((f: { reason: string }) => f.reason === "empty_file")
    ).toBe(true);
    expect(
      audit.missingOrInvalidFiles.some((f: { reason: string }) => f.reason === "missing")
    ).toBe(true);
    if (symlinkCreated) {
      expect(
        audit.missingOrInvalidFiles.some((f: { reason: string }) => f.reason === "symlink")
      ).toBe(true);
    }
  });
});
