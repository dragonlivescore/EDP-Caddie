import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isDirectCliExecution } from "./_pg-helpers.mjs";

const DEFAULT_OUTPUT_RELATIVE = path.join("dist-vps", "edp-caddie-release.tar.gz");

const EXCLUDED_TOP_LEVEL_NAMES = new Set([
  ".git",
  ".edp-avatars",
  ".edp-sandbox-data",
  "dist-vps",
  "DANH_SACH_TAI_KHOAN_DUNG_THU.txt",
]);

function printHelp() {
  console.log(
    `
EDP Caddie — Đóng gói bản phát hành Next.js standalone cho VPS Ubuntu 24.04

Cách dùng:
  node scripts/vps/pack-release.mjs [tùy chọn]

Tùy chọn:
  --out <path>   Đường dẫn file .tar.gz đầu ra (mặc định: dist-vps/edp-caddie-release.tar.gz)
  --dry-run      Chỉ kiểm tra input và liệt kê thành phần sẽ đóng gói, không tạo file .tar.gz
  -h, --help     Hiện hướng dẫn này

Lưu ý:
  Chạy "npm run build:vps" trước khi chạy script này.
`.trim()
  );
}

export function parsePackArgs(argv = []) {
  const options = {
    out: null,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      options.help = true;
    } else if (token === "--dry-run") {
      options.dryRun = true;
    } else if (token === "--out") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        throw new Error("Thiếu đường dẫn sau cờ --out.");
      }
      options.out = next;
      i += 1;
    } else if (token.startsWith("--out=")) {
      const val = token.slice("--out=".length).trim();
      if (!val) {
        throw new Error("Thiếu đường dẫn sau cờ --out=.");
      }
      options.out = val;
    } else {
      throw new Error(`Tham số không hỗ trợ: ${token}`);
    }
  }

  return options;
}

export function isSensitiveOrExcludedEntry(entryName) {
  const lower = entryName.toLowerCase();
  if (EXCLUDED_TOP_LEVEL_NAMES.has(entryName)) {
    return true;
  }
  if (lower.endsWith(".mp4")) {
    return true;
  }
  if (lower === ".env") {
    return true;
  }
  if (lower.startsWith(".env.") && lower !== ".env.example") {
    return true;
  }
  return false;
}

export function validateBuildInputs(rootDir = process.cwd()) {
  const standaloneDir = path.resolve(rootDir, ".next", "standalone");
  const serverJs = path.join(standaloneDir, "server.js");
  const staticDir = path.resolve(rootDir, ".next", "static");
  const publicDir = path.resolve(rootDir, "public");
  const scriptsVpsDir = path.resolve(rootDir, "scripts", "vps");
  const migrationsDir = path.resolve(rootDir, "supabase", "migrations");
  const postgresDir = path.resolve(rootDir, "postgres");
  const deployVpsDir = path.resolve(rootDir, "deploy", "vps");

  const missing = [];
  if (!fs.existsSync(serverJs)) {
    missing.push(".next/standalone/server.js");
  }
  if (!fs.existsSync(staticDir)) {
    missing.push(".next/static/");
  }
  if (!fs.existsSync(scriptsVpsDir)) {
    missing.push("scripts/vps/");
  }
  if (!fs.existsSync(migrationsDir)) {
    missing.push("supabase/migrations/");
  }
  if (!fs.existsSync(postgresDir)) {
    missing.push("postgres/");
  }

  if (missing.length > 0) {
    throw new Error(
      `Thiếu thành phần bắt buộc để đóng gói (${missing.join(", ")}). Hãy chạy "npm run build:vps" trước.`
    );
  }

  return {
    standaloneDir,
    serverJs,
    staticDir,
    publicDir,
    scriptsVpsDir,
    migrationsDir,
    postgresDir,
    deployVpsDir,
  };
}

function readGitCommitShort(rootDir) {
  const res = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: rootDir,
    encoding: "utf8",
  });
  if (res.status === 0 && res.stdout) {
    return res.stdout.trim();
  }
  return "unknown";
}

function readPackageMeta(rootDir) {
  const pkgPath = path.resolve(rootDir, "package.json");
  if (!fs.existsSync(pkgPath)) {
    return { name: "edp-caddie", version: "0.0.0" };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    return {
      name: typeof parsed.name === "string" ? parsed.name : "edp-caddie",
      version: typeof parsed.version === "string" ? parsed.version : "0.0.0",
    };
  } catch {
    return { name: "edp-caddie", version: "0.0.0" };
  }
}

function copyFilteredTree(srcDir, destDir, shouldInclude) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (!shouldInclude(entry.name, srcPath, entry)) {
      continue;
    }
    if (entry.isSymbolicLink()) {
      const linkTarget = fs.readlinkSync(srcPath);
      fs.symlinkSync(linkTarget, destPath);
    } else if (entry.isDirectory()) {
      copyFilteredTree(srcPath, destPath, shouldInclude);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * @param {{
 *   rootDir?: string;
 *   stagingDir?: string;
 *   logger?: Pick<Console, "log" | "warn">;
 * }} [options]
 */
export function stageReleaseDirectory({
  rootDir = process.cwd(),
  stagingDir,
  logger = console,
} = {}) {
  const paths = validateBuildInputs(rootDir);
  if (!stagingDir) {
    throw new Error("Thiếu tham số stagingDir.");
  }

  fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.mkdirSync(stagingDir, { recursive: true });

  // 1. Copy .next/standalone/ -> staging root (lọc bỏ file bí mật / rác local)
  copyFilteredTree(paths.standaloneDir, stagingDir, (name) => !isSensitiveOrExcludedEntry(name));

  // 2. Copy .next/static/ -> <staging>/.next/static/ (bắt buộc cho Next.js standalone)
  const destStaticDir = path.join(stagingDir, ".next", "static");
  fs.rmSync(destStaticDir, { recursive: true, force: true });
  fs.cpSync(paths.staticDir, destStaticDir, { recursive: true });

  // 3. Copy public/ -> <staging>/public/
  if (fs.existsSync(paths.publicDir)) {
    const destPublicDir = path.join(stagingDir, "public");
    fs.rmSync(destPublicDir, { recursive: true, force: true });
    fs.cpSync(paths.publicDir, destPublicDir, { recursive: true });
  }

  // 4. Copy scripts/vps/ (loại bỏ __tests__ và *.test.*)
  const destScriptsDir = path.join(stagingDir, "scripts", "vps");
  fs.rmSync(destScriptsDir, { recursive: true, force: true });
  copyFilteredTree(paths.scriptsVpsDir, destScriptsDir, (name) => {
    if (name === "__tests__") return false;
    if (/\.test\.[cm]?[jt]sx?$/i.test(name)) return false;
    return true;
  });

  // 5. Copy supabase/migrations/*.sql
  const destMigrationsDir = path.join(stagingDir, "supabase", "migrations");
  fs.rmSync(destMigrationsDir, { recursive: true, force: true });
  copyFilteredTree(paths.migrationsDir, destMigrationsDir, (name, _p, entry) =>
    entry.isDirectory() ? false : name.toLowerCase().endsWith(".sql")
  );

  // 6. Copy postgres/*.sql
  const destPostgresDir = path.join(stagingDir, "postgres");
  fs.rmSync(destPostgresDir, { recursive: true, force: true });
  copyFilteredTree(paths.postgresDir, destPostgresDir, (name, _p, entry) =>
    entry.isDirectory() ? false : name.toLowerCase().endsWith(".sql")
  );

  // 7. Copy deploy/vps/ nếu có
  if (fs.existsSync(paths.deployVpsDir)) {
    const destDeployDir = path.join(stagingDir, "deploy", "vps");
    fs.rmSync(destDeployDir, { recursive: true, force: true });
    fs.cpSync(paths.deployVpsDir, destDeployDir, { recursive: true });
  }

  // 8. Ghi release-meta.json
  const pkg = readPackageMeta(rootDir);
  const meta = {
    name: pkg.name,
    version: pkg.version,
    gitCommit: readGitCommitShort(rootDir),
    builtAt: new Date().toISOString(),
    nodeVersion: process.version,
  };
  fs.writeFileSync(
    path.join(stagingDir, "release-meta.json"),
    `${JSON.stringify(meta, null, 2)}\n`,
    "utf8"
  );

  // 9. Cảnh báo nếu thiếu pg trong node_modules standalone (cần cho apply-schema.mjs trên VPS)
  const pgModuleDir = path.join(stagingDir, "node_modules", "pg");
  const hasPgDriver = fs.existsSync(pgModuleDir);
  if (!hasPgDriver) {
    logger.warn(
      "[pack-release] CẢNH BÁO: Không thấy node_modules/pg trong bản standalone; deploy-release.sh sẽ cần gói pg khi chạy apply-schema.mjs."
    );
  }

  return { stagingDir, meta, hasPgDriver };
}

/**
 * @param {{
 *   rootDir?: string;
 *   outPath?: string;
 *   dryRun?: boolean;
 *   logger?: Pick<Console, "log" | "warn">;
 * }} [options]
 */
export function packRelease({
  rootDir = process.cwd(),
  outPath,
  dryRun = false,
  logger = console,
} = {}) {
  const resolvedOut = path.resolve(rootDir, outPath || DEFAULT_OUTPUT_RELATIVE);
  const inputs = validateBuildInputs(rootDir);

  if (dryRun) {
    logger.log("[pack-release] DRY RUN — Đã kiểm tra đủ thành phần nguồn:");
    logger.log(`  - standalone : ${inputs.standaloneDir}`);
    logger.log(`  - static     : ${inputs.staticDir}`);
    logger.log(`  - public     : ${fs.existsSync(inputs.publicDir) ? inputs.publicDir : "(không có)"}`);
    logger.log(`  - scripts    : ${inputs.scriptsVpsDir}`);
    logger.log(`  - migrations : ${inputs.migrationsDir}`);
    logger.log(`  - postgres   : ${inputs.postgresDir}`);
    logger.log(`  - deploy     : ${fs.existsSync(inputs.deployVpsDir) ? inputs.deployVpsDir : "(không có)"}`);
    logger.log(`  - output     : ${resolvedOut}`);
    return { dryRun: true, outPath: resolvedOut };
  }

  const outDir = path.dirname(resolvedOut);
  fs.mkdirSync(outDir, { recursive: true });
  const stagingDir = path.join(outDir, `.staging-${Date.now()}-${process.pid}`);

  try {
    logger.log("[pack-release] Đang gom tệp bản phát hành...");
    const { meta, hasPgDriver } = stageReleaseDirectory({
      rootDir,
      stagingDir,
      logger,
    });

    if (fs.existsSync(resolvedOut)) {
      fs.rmSync(resolvedOut, { force: true });
    }

    logger.log(`[pack-release] Đang nén tar.gz -> ${resolvedOut}`);
    const tarResult = spawnSync("tar", ["-czf", resolvedOut, "-C", stagingDir, "."], {
      cwd: rootDir,
      stdio: "inherit",
    });

    if (tarResult.error) {
      throw new Error(`Không thể gọi lệnh tar: ${tarResult.error.message}`);
    }
    if (tarResult.status !== 0) {
      throw new Error(`Lệnh tar thất bại với mã thoát ${tarResult.status}`);
    }

    const stat = fs.statSync(resolvedOut);
    const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
    logger.log(
      `[pack-release] OK — ${resolvedOut} (${sizeMb} MB, commit=${meta.gitCommit}, pgDriver=${hasPgDriver})`
    );
    logger.log(
      `[pack-release] Bước tiếp theo: scp "${resolvedOut}" root@<VPS_IP>:/tmp/edp-caddie-release.tar.gz`
    );

    return {
      dryRun: false,
      outPath: resolvedOut,
      sizeBytes: stat.size,
      meta,
      hasPgDriver,
    };
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

async function main() {
  const options = parsePackArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  packRelease({
    rootDir: process.cwd(),
    outPath: options.out || undefined,
    dryRun: options.dryRun,
  });
}

if (isDirectCliExecution(import.meta.url)) {
  main().catch((err) => {
    console.error(`[pack-release] LỖI: ${err?.message || String(err)}`);
    process.exit(1);
  });
}
