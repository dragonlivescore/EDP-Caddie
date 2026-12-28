import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  isSensitiveOrExcludedEntry,
  packRelease,
  parsePackArgs,
  stageReleaseDirectory,
  validateBuildInputs,
} from "../../../../scripts/vps/pack-release.mjs";

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createMockProject(rootDir: string): void {
  fs.mkdirSync(path.join(rootDir, ".next", "standalone", "node_modules", "pg"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(rootDir, ".next", "standalone", ".edp-avatars"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(rootDir, ".next", "static", "chunks"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(rootDir, "public", "icons"), { recursive: true });
  fs.mkdirSync(path.join(rootDir, "scripts", "vps", "__tests__"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(rootDir, "supabase", "migrations"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(rootDir, "postgres"), { recursive: true });
  fs.mkdirSync(path.join(rootDir, "deploy", "vps"), { recursive: true });

  fs.writeFileSync(
    path.join(rootDir, "package.json"),
    JSON.stringify({ name: "edp-caddie", version: "0.1.0" })
  );
  fs.writeFileSync(
    path.join(rootDir, ".next", "standalone", "server.js"),
    "console.log('standalone');"
  );
  fs.writeFileSync(
    path.join(rootDir, ".next", "standalone", ".env"),
    "SECRET=leak"
  );
  fs.writeFileSync(
    path.join(rootDir, ".next", "standalone", ".env.local"),
    "DATABASE_URL=secret"
  );
  fs.writeFileSync(
    path.join(rootDir, ".next", "standalone", ".env.example"),
    "DATABASE_URL="
  );
  fs.writeFileSync(
    path.join(rootDir, ".next", "standalone", ".edp-avatars", "emp1.webp"),
    "binary"
  );
  fs.writeFileSync(
    path.join(rootDir, ".next", "standalone", "DANH_SACH_TAI_KHOAN_DUNG_THU.txt"),
    "sensitive"
  );
  fs.writeFileSync(
    path.join(rootDir, ".next", "static", "chunks", "app.js"),
    "console.log('static');"
  );
  fs.writeFileSync(path.join(rootDir, "public", "icons", "icon.png"), "png");
  fs.writeFileSync(
    path.join(rootDir, "scripts", "vps", "apply-schema.mjs"),
    "export {};"
  );
  fs.writeFileSync(
    path.join(rootDir, "scripts", "vps", "__tests__", "ignore.test.ts"),
    "test();"
  );
  fs.writeFileSync(
    path.join(rootDir, "supabase", "migrations", "0001_init.sql"),
    "SELECT 1;"
  );
  fs.writeFileSync(
    path.join(rootDir, "postgres", "0033_standalone_postgres_auth.sql"),
    "SELECT 1;"
  );
  fs.writeFileSync(
    path.join(rootDir, "deploy", "vps", "deploy-release.sh"),
    "#!/usr/bin/env bash\n"
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("Task 7 — pack-release.mjs", () => {
  it("parses CLI flags and rejects unknown options", () => {
    expect(parsePackArgs(["--dry-run", "--out", "custom/out.tar.gz"])).toEqual({
      out: "custom/out.tar.gz",
      dryRun: true,
      help: false,
    });
    expect(parsePackArgs(["--out=dist-vps/a.tar.gz", "-h"])).toEqual({
      out: "dist-vps/a.tar.gz",
      dryRun: false,
      help: true,
    });
    expect(() => parsePackArgs(["--unknown"])).toThrow(/không hỗ trợ/i);
    expect(() => parsePackArgs(["--out"])).toThrow(/--out/i);
  });

  it("filters sensitive local files while keeping .env.example", () => {
    expect(isSensitiveOrExcludedEntry(".env")).toBe(true);
    expect(isSensitiveOrExcludedEntry(".env.local")).toBe(true);
    expect(isSensitiveOrExcludedEntry(".env.production.local")).toBe(true);
    expect(isSensitiveOrExcludedEntry(".edp-avatars")).toBe(true);
    expect(isSensitiveOrExcludedEntry(".edp-sandbox-data")).toBe(true);
    expect(isSensitiveOrExcludedEntry("demo.mp4")).toBe(true);
    expect(isSensitiveOrExcludedEntry("DANH_SACH_TAI_KHOAN_DUNG_THU.txt")).toBe(true);

    expect(isSensitiveOrExcludedEntry(".env.example")).toBe(false);
    expect(isSensitiveOrExcludedEntry("server.js")).toBe(false);
  });

  it("throws a helpful error when standalone build output is missing", () => {
    const emptyRoot = createTempDir("edp-pack-empty-");
    expect(() => validateBuildInputs(emptyRoot)).toThrow(/npm run build:vps/i);
  });

  it("stages required release files and strips local secrets", () => {
    const mockRoot = createTempDir("edp-pack-root-");
    const stagingDir = createTempDir("edp-pack-stage-");
    createMockProject(mockRoot);

    const silentLogger = { log: () => {}, warn: () => {} };
    const result = stageReleaseDirectory({
      rootDir: mockRoot,
      stagingDir,
      logger: silentLogger,
    });

    expect(result.hasPgDriver).toBe(true);
    expect(result.meta.name).toBe("edp-caddie");
    expect(fs.existsSync(path.join(stagingDir, "server.js"))).toBe(true);
    expect(fs.existsSync(path.join(stagingDir, ".next", "static", "chunks", "app.js"))).toBe(true);
    expect(fs.existsSync(path.join(stagingDir, "public", "icons", "icon.png"))).toBe(true);
    expect(fs.existsSync(path.join(stagingDir, "scripts", "vps", "apply-schema.mjs"))).toBe(true);
    expect(fs.existsSync(path.join(stagingDir, "scripts", "vps", "__tests__"))).toBe(false);
    expect(fs.existsSync(path.join(stagingDir, "supabase", "migrations", "0001_init.sql"))).toBe(true);
    expect(fs.existsSync(path.join(stagingDir, "postgres", "0033_standalone_postgres_auth.sql"))).toBe(true);
    expect(fs.existsSync(path.join(stagingDir, "deploy", "vps", "deploy-release.sh"))).toBe(true);
    expect(fs.existsSync(path.join(stagingDir, "release-meta.json"))).toBe(true);

    // Local secrets / temp data must never leak into release staging
    expect(fs.existsSync(path.join(stagingDir, ".env"))).toBe(false);
    expect(fs.existsSync(path.join(stagingDir, ".env.local"))).toBe(false);
    expect(fs.existsSync(path.join(stagingDir, ".edp-avatars"))).toBe(false);
    expect(fs.existsSync(path.join(stagingDir, "DANH_SACH_TAI_KHOAN_DUNG_THU.txt"))).toBe(false);
    expect(fs.existsSync(path.join(stagingDir, ".env.example"))).toBe(true);
  });

  it("supports dry-run and creates a valid .tar.gz archive", () => {
    const mockRoot = createTempDir("edp-pack-tar-");
    createMockProject(mockRoot);
    const silentLogger = { log: () => {}, warn: () => {} };

    const dryRes = packRelease({
      rootDir: mockRoot,
      dryRun: true,
      logger: silentLogger,
    });
    expect(dryRes.dryRun).toBe(true);
    expect(fs.existsSync(dryRes.outPath)).toBe(false);

    const realRes = packRelease({
      rootDir: mockRoot,
      outPath: "dist-vps/test-release.tar.gz",
      dryRun: false,
      logger: silentLogger,
    });
    expect(realRes.dryRun).toBe(false);
    expect(fs.existsSync(realRes.outPath)).toBe(true);
    expect((realRes.sizeBytes ?? 0) > 0).toBe(true);
  });
});

describe("Task 7 — deploy/vps/ scripts & configs", () => {
  const deployFiles = [
    "setup-ubuntu24.sh",
    "edp-caddie.service",
    "edp.env.example",
    "backup-daily.sh",
    "deploy-release.sh",
  ];

  it("all deploy/vps files exist and use pure LF line endings (no CRLF)", () => {
    for (const file of deployFiles) {
      const fullPath = path.join(REPO_ROOT, "deploy", "vps", file);
      expect(fs.existsSync(fullPath), `${file} must exist`).toBe(true);
      const raw = fs.readFileSync(fullPath, "utf8");
      expect(raw.includes("\r"), `${file} must not contain CR/CRLF`).toBe(false);
    }
  });

  it("setup-ubuntu24.sh includes 2GB swap, UFW, journald cap, and 1-vCPU PG16 tuning", () => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, "deploy", "vps", "setup-ubuntu24.sh"),
      "utf8"
    );
    expect(content).toContain("vm.swappiness=10");
    expect(content).toContain("ufw allow 22/tcp");
    expect(content).toContain("SystemMaxUse=150M");
    expect(content).toContain("MaxRetentionSec=14day");
    expect(content).toContain("99-edp-1vcpu-2gb.conf");
    expect(content).toContain("shared_buffers = 256MB");
    expect(content).toContain("max_parallel_workers_per_gather = 0");
    expect(content).toContain("max_parallel_workers = 0");
    expect(content).toContain("30 2 * * * root nice -n 19 ionice -c 3");
  });

  it("edp-caddie.service enforces 2GB RAM limits and localhost binding", () => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, "deploy", "vps", "edp-caddie.service"),
      "utf8"
    );
    expect(content).toContain("User=edp");
    expect(content).toContain("WorkingDirectory=/opt/edp-caddie");
    expect(content).toContain("EnvironmentFile=/etc/edp-caddie/edp.env");
    expect(content).toContain("HOSTNAME=127.0.0.1");
    expect(content).toContain("PORT=3000");
    expect(content).toContain("NODE_OPTIONS=--max-old-space-size=768");
    expect(content).toContain("MemoryHigh=900M");
    expect(content).toContain("MemoryMax=1150M");
  });

  it("edp.env.example documents required VPS env variables and secret generation", () => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, "deploy", "vps", "edp.env.example"),
      "utf8"
    );
    expect(content).toContain("DATABASE_URL=");
    expect(content).toContain("EDP_SESSION_SECRET=");
    expect(content).toContain("openssl rand -base64 32");
    expect(content).toContain("AVATAR_STORAGE_DIR=/var/lib/edp-caddie/avatars");
    expect(content).toContain("NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL=false");
  });

  it("backup-daily.sh supports optional OpenSSL PII encryption and dual rclone remotes with monthly retention", () => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, "deploy", "vps", "backup-daily.sh"),
      "utf8"
    );
    expect(content).toContain("openssl enc -d -aes-256-cbc -pbkdf2");
    expect(content).toContain("BACKUP_ENCRYPT_PASSPHRASE");
    expect(content).toContain("-pass env:BACKUP_ENCRYPT_PASSPHRASE");
    expect(content).toContain("rclone listremotes");
    expect(content).toContain("/daily/");
    expect(content).toContain("/monthly/");
    expect(content).toContain("/avatars");
    expect(content).toContain('[[ "${DAY_OF_MONTH}" == "01" ]]');
  });

  it("deploy-release.sh runs migrations before atomic symlink swap and restarts service", () => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, "deploy", "vps", "deploy-release.sh"),
      "utf8"
    );
    expect(content).toContain("scripts/vps/apply-schema.mjs");
    expect(content).toContain("ln -sfn");
    expect(content).toContain("systemctl restart");
  });
});
