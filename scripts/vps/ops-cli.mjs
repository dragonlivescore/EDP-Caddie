import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import {
  assertSafeTargetDatabaseUrl,
  isDirectCliExecution,
  maskDatabaseUrl,
  parseCliArgs,
} from "./_pg-helpers.mjs";

const DEFAULT_ENV_FILE = ".env.vps.local";
const DEFAULT_RELEASE_ARCHIVE = path.join("dist-vps", "edp-caddie-release.tar.gz");
const DEFAULT_SSH_KEY_NAME = "id_ed25519_edp_vps";

/**
 * @param {string} content
 * @returns {Record<string, string>}
 */
export function parseEnvContent(content) {
  /** @type {Record<string, string>} */
  const result = {};
  for (const rawLine of String(content || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!key) continue;
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith("\"") && val.endsWith("\"") && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

export function loadVpsEnvConfig(rootDir = process.cwd(), envFile = DEFAULT_ENV_FILE) {
  const envPath = path.resolve(rootDir, envFile);
  if (!fs.existsSync(envPath)) {
    throw new Error(
      `Chưa có file cấu hình "${envFile}".\n` +
        `Hãy copy file ".env.vps.example" thành "${envFile}" và điền thông tin của bạn trước khi chạy.`
    );
  }
  const fileValues = parseEnvContent(fs.readFileSync(envPath, "utf8"));
  return {
    envPath,
    values: {
      ...fileValues,
      // Cho phép biến môi trường truyền từ ngoài ghi đè nếu cần
      ...Object.fromEntries(
        Object.entries(process.env).filter(([, v]) => v !== undefined && v !== "")
      ),
    },
  };
}

export function resolveDefaultSshKeyPath(homeDir = os.homedir()) {
  return path.join(homeDir, ".ssh", DEFAULT_SSH_KEY_NAME);
}

export function resolveSshConnection(cfg, homeDir = os.homedir()) {
  const host = (cfg.VPS_HOST || "").trim();
  const user = (cfg.VPS_USER || "root").trim();
  const port = (cfg.VPS_PORT || "22").trim();
  const rawKey = (cfg.VPS_SSH_KEY_PATH || "").trim();
  const keyPath = rawKey
    ? path.resolve(rawKey.replace(/^~(?=[\\/]|$)/, homeDir))
    : resolveDefaultSshKeyPath(homeDir);

  if (!host) {
    throw new Error("Thiếu VPS_HOST trong .env.vps.local (VD: VPS_HOST=103.xxx.xxx.xxx).");
  }
  if (!/^\d+$/.test(port)) {
    throw new Error(`VPS_PORT không hợp lệ: "${port}".`);
  }
  if (!fs.existsSync(keyPath)) {
    throw new Error(
      `Không tìm thấy khóa SSH bí mật tại: ${keyPath}\n` +
        `Hãy chạy "VPS-TOOLS\\0-TAO-KHOA-SSH.bat" trước hoặc chỉnh VPS_SSH_KEY_PATH trong .env.vps.local.`
    );
  }

  return { host, user, port, keyPath, target: `${user}@${host}` };
}

export function buildSshBaseArgs(conn) {
  return [
    "-i",
    conn.keyPath,
    "-p",
    conn.port,
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=12",
    "-o",
    "StrictHostKeyChecking=accept-new",
  ];
}

export function buildScpBaseArgs(conn) {
  return [
    "-i",
    conn.keyPath,
    "-P",
    conn.port,
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=12",
    "-o",
    "StrictHostKeyChecking=accept-new",
  ];
}

export function buildRemoteCutoverPayload(cfg) {
  const lines = [];
  if (cfg.SUPABASE_DB_URL?.trim()) {
    lines.push(`SUPABASE_DB_URL=${cfg.SUPABASE_DB_URL.trim()}`);
  }
  if (cfg.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    lines.push(`NEXT_PUBLIC_SUPABASE_URL=${cfg.NEXT_PUBLIC_SUPABASE_URL.trim()}`);
  }
  if (cfg.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    lines.push(`SUPABASE_SERVICE_ROLE_KEY=${cfg.SUPABASE_SERVICE_ROLE_KEY.trim()}`);
  }
  if (lines.length === 0) {
    throw new Error(
      "Thiếu thông tin nguồn Supabase trong .env.vps.local (cần SUPABASE_DB_URL và/hoặc NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)."
    );
  }
  return `${lines.join("\n")}\n`;
}

export function buildRemoteCutoverScript() {
  return [
    "set -euo pipefail",
    "umask 077",
    "TMP_ENV=\"$(mktemp /tmp/edp-cutover-src.XXXXXX)\"",
    "trap 'rm -f \"$TMP_ENV\"' EXIT",
    "cat > \"$TMP_ENV\"",
    "chown postgres:postgres \"$TMP_ENV\"",
    "chmod 600 \"$TMP_ENV\"",
    "if [[ ! -f /etc/edp-caddie/edp.env ]]; then echo '[cutover] LỖI: Thiếu /etc/edp-caddie/edp.env trên VPS.' >&2; exit 1; fi",
    "set -a; source /etc/edp-caddie/edp.env; set +a",
    "if [[ -z \"${DATABASE_URL:-}\" ]]; then echo '[cutover] LỖI: Thiếu DATABASE_URL trong /etc/edp-caddie/edp.env.' >&2; exit 1; fi",
    "DB_NAME=\"$(node -e 'console.log(new URL(process.argv[1]).pathname.replace(/^\\/+/, \"\") || \"edp_caddie\")' \"$DATABASE_URL\")\"",
    "LOCAL_PG_SUPER_URL=\"postgresql://postgres@/${DB_NAME}?host=/var/run/postgresql\"",
    "AVATAR_DIR=\"${AVATAR_STORAGE_DIR:-/var/lib/edp-caddie/avatars}\"",
    "mkdir -p \"$AVATAR_DIR\"",
    "chmod o+x \"$(dirname \"$AVATAR_DIR\")\"",
    "chown -R postgres:edp \"$AVATAR_DIR\"",
    "chmod 770 \"$AVATAR_DIR\"",
    "cd /opt/edp-caddie",
    "echo '[cutover] 1/2 Đang đồng bộ sạch dữ liệu + mật khẩu + ảnh avatar từ Supabase sang VPS...'",
    "sudo -u postgres node scripts/vps/migrate-from-supabase.mjs --clean-target --env-file \"$TMP_ENV\" --target \"$LOCAL_PG_SUPER_URL\" --avatar-dir \"$AVATAR_DIR\"",
    "chown -R edp:edp \"$AVATAR_DIR\"",
    "chmod 750 \"$AVATAR_DIR\"",
    "echo '[cutover] 2/2 Đang đối soát 100% số dòng trên 44 bảng, mật khẩu, fee, đánh giá và ảnh...'",
    "sudo -u postgres node scripts/vps/verify-migration.mjs --env-file \"$TMP_ENV\" --target \"$LOCAL_PG_SUPER_URL\" --avatar-dir \"$AVATAR_DIR\"",
    "echo '[cutover] PASS 100% — Dữ liệu trên VPS khớp tuyệt đối với Supabase!'",
  ].join("\n");
}

function runCommandOrThrow(command, args, options = {}) {
  const res = spawnSync(command, args, {
    stdio: "inherit",
    ...options,
  });
  if (res.error) {
    throw new Error(`Không thể chạy lệnh "${command}": ${res.error.message}`);
  }
  if (typeof res.status === "number" && res.status !== 0) {
    throw new Error(`Lệnh "${command}" dừng với mã lỗi ${res.status}.`);
  }
  return res;
}

function askPrompt(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function handleSshKey(flags) {
  const keyPath =
    typeof flags.key === "string"
      ? path.resolve(flags.key)
      : resolveDefaultSshKeyPath();
  const pubPath = `${keyPath}.pub`;
  const sshDir = path.dirname(keyPath);

  fs.mkdirSync(sshDir, { recursive: true });

  if (!fs.existsSync(keyPath) || !fs.existsSync(pubPath)) {
    console.log(`[ssh-key] Đang tạo cặp khóa SSH Ed25519 tại: ${keyPath}`);
    runCommandOrThrow("ssh-keygen", [
      "-t",
      "ed25519",
      "-N",
      "",
      "-C",
      "edp-caddie-vps",
      "-f",
      keyPath,
    ]);
  } else {
    console.log(`[ssh-key] Đã có sẵn khóa SSH tại: ${keyPath}`);
  }

  const pubKey = fs.readFileSync(pubPath, "utf8").trim();

  if (process.platform === "win32") {
    const clip = spawnSync("clip", [], { input: pubKey, encoding: "utf8" });
    if (clip.status === 0) {
      console.log("[ssh-key] Đã tự động COPY khóa công khai vào Clipboard (chỉ cần Ctrl+V).");
    }
  }

  console.log("\n=================== KHÓA CÔNG KHAI (SSH PUBLIC KEY) ===================");
  console.log(pubKey);
  console.log("=======================================================================\n");
  console.log("Hướng dẫn:");
  console.log("  1. Dán dòng trên vào mục SSH Key khi mua Cloud VPS Ubuntu 24.04.");
  console.log(`  2. File khóa bí mật (TUYỆT ĐỐI KHÔNG CHIA SẺ): ${keyPath}`);
}

async function handleBuildPack(rootDir) {
  console.log("[build-pack] Bước 1/2: Build Next.js standalone (scripts/vps/build-standalone.mjs)...");
  runCommandOrThrow(
    process.execPath,
    [path.resolve(rootDir, "scripts", "vps", "build-standalone.mjs")],
    { cwd: rootDir }
  );

  console.log("\n[build-pack] Bước 2/2: Đóng gói tar.gz (scripts/vps/pack-release.mjs)...");
  runCommandOrThrow(
    process.execPath,
    [path.resolve(rootDir, "scripts", "vps", "pack-release.mjs")],
    { cwd: rootDir }
  );

  const archivePath = path.resolve(rootDir, DEFAULT_RELEASE_ARCHIVE);
  if (!fs.existsSync(archivePath)) {
    throw new Error(`Không tìm thấy file sau đóng gói: ${archivePath}`);
  }
  const sizeMb = (fs.statSync(archivePath).size / (1024 * 1024)).toFixed(2);
  console.log(`\n[build-pack] HOÀN TẤT — Gói sẵn sàng upload VPS: ${archivePath} (${sizeMb} MB)`);
}

function syncStaticAssetsIntoStandalone(rootDir) {
  const standaloneDir = path.resolve(rootDir, ".next", "standalone");
  const staticSrc = path.resolve(rootDir, ".next", "static");
  const staticDest = path.join(standaloneDir, ".next", "static");
  const publicSrc = path.resolve(rootDir, "public");
  const publicDest = path.join(standaloneDir, "public");

  if (fs.existsSync(staticSrc)) {
    fs.rmSync(staticDest, { recursive: true, force: true });
    fs.cpSync(staticSrc, staticDest, { recursive: true });
  }
  if (fs.existsSync(publicSrc)) {
    fs.rmSync(publicDest, { recursive: true, force: true });
    fs.cpSync(publicSrc, publicDest, { recursive: true });
  }
}

async function handleLocalTest(rootDir, flags) {
  const envFile = typeof flags["env-file"] === "string" ? flags["env-file"] : DEFAULT_ENV_FILE;
  const { envPath, values: cfg } = loadVpsEnvConfig(rootDir, envFile);
  const localDbUrl = (cfg.LOCAL_DATABASE_URL || "").trim();
  const safeLocalDbUrl = assertSafeTargetDatabaseUrl(localDbUrl, "local-test");
  const avatarDir = path.resolve(rootDir, cfg.LOCAL_AVATAR_STORAGE_DIR || ".edp-avatars");
  const sessionSecret =
    (cfg.LOCAL_SESSION_SECRET || "").trim() ||
    "edp-local-rehearsal-secret-change-me-123456";
  const localPort = (cfg.LOCAL_PORT || "3000").trim();

  console.log(`[local-test] Đọc cấu hình từ: ${envPath}`);
  console.log(`[local-test] Postgres local : ${maskDatabaseUrl(safeLocalDbUrl)}`);
  console.log(`[local-test] Thư mục avatar : ${avatarDir}`);

  if (!flags["skip-migrate"]) {
    console.log("\n[local-test] Bước 1/3: Áp dụng schema lên Postgres local...");
    runCommandOrThrow(
      process.execPath,
      [
        path.resolve(rootDir, "scripts", "vps", "apply-schema.mjs"),
        "--target",
        safeLocalDbUrl,
      ],
      { cwd: rootDir }
    );

    const hasSource = Boolean(
      cfg.SUPABASE_DB_URL?.trim() ||
        (cfg.NEXT_PUBLIC_SUPABASE_URL?.trim() && cfg.SUPABASE_SERVICE_ROLE_KEY?.trim())
    );

    if (hasSource) {
      console.log("\n[local-test] Bước 2/3: Copy dữ liệu + mật khẩu + avatar từ Supabase về Postgres local...");
      runCommandOrThrow(
        process.execPath,
        [
          path.resolve(rootDir, "scripts", "vps", "migrate-from-supabase.mjs"),
          "--env-file",
          envPath,
          "--target",
          safeLocalDbUrl,
          "--avatar-dir",
          avatarDir,
          "--clean-target",
        ],
        { cwd: rootDir }
      );

      console.log("\n[local-test] Bước 3/3: Đối soát 100% số dòng giữa Supabase và Postgres local...");
      runCommandOrThrow(
        process.execPath,
        [
          path.resolve(rootDir, "scripts", "vps", "verify-migration.mjs"),
          "--env-file",
          envPath,
          "--target",
          safeLocalDbUrl,
          "--avatar-dir",
          avatarDir,
        ],
        { cwd: rootDir }
      );
    } else if (flags["schema-only"]) {
      console.log("[local-test] Bỏ qua bước migrate dữ liệu (--schema-only).");
    } else {
      throw new Error(
        "Chưa điền SUPABASE_DB_URL trong .env.vps.local nên chưa thể tải dữ liệu thật về diễn tập.\n" +
          "Hãy điền SUPABASE_DB_URL (hoặc chạy với --schema-only nếu chỉ muốn thử DB trống)."
      );
    }
  }

  const standaloneServer = path.resolve(rootDir, ".next", "standalone", "server.js");
  if (!fs.existsSync(standaloneServer) || flags.rebuild) {
    console.log("\n[local-test] Đang build Next.js standalone...");
    runCommandOrThrow(
      process.execPath,
      [path.resolve(rootDir, "scripts", "vps", "build-standalone.mjs")],
      { cwd: rootDir }
    );
  }

  syncStaticAssetsIntoStandalone(rootDir);

  console.log("\n=======================================================================");
  console.log(`[local-test] SẴN SÀNG! Đang khởi chạy web standalone tại:`);
  console.log(`             http://127.0.0.1:${localPort}/login`);
  console.log("  Hãy mở trình duyệt để đăng nhập thử bằng Mã số CD & mật khẩu thật.");
  console.log("  Bấm Ctrl + C để tắt server diễn tập.");
  console.log("=======================================================================\n");

  const child = spawn(process.execPath, [standaloneServer], {
    cwd: path.dirname(standaloneServer),
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: localPort,
      DATABASE_URL: safeLocalDbUrl,
      AVATAR_STORAGE_DIR: avatarDir,
      EDP_SESSION_SECRET: sessionSecret,
      NEXT_PUBLIC_APP_URL: `http://127.0.0.1:${localPort}`,
      NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL: "false",
      // Đảm bảo chạy đúng mode postgres thuần, không dùng Supabase
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
    },
  });

  await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0 || code === null) resolve();
      else reject(new Error(`Server standalone dừng với mã ${code}.`));
    });
  });
}

async function handleDeployVps(rootDir, flags) {
  const envFile = typeof flags["env-file"] === "string" ? flags["env-file"] : DEFAULT_ENV_FILE;
  const { values: cfg } = loadVpsEnvConfig(rootDir, envFile);
  const conn = resolveSshConnection(cfg);
  const archivePath = path.resolve(
    rootDir,
    typeof flags.archive === "string" ? flags.archive : DEFAULT_RELEASE_ARCHIVE
  );

  if (flags.build || !fs.existsSync(archivePath)) {
    console.log("[deploy-vps] Chưa có gói release (hoặc có --build) -> tự động build & đóng gói...");
    await handleBuildPack(rootDir);
  }

  console.log(`[deploy-vps] Kiểm tra kết nối SSH tới ${conn.target}:${conn.port}...`);
  runCommandOrThrow("ssh", [...buildSshBaseArgs(conn), conn.target, "echo '[vps] SSH OK'"]);

  const remoteTmp = "/tmp/edp-caddie-release.tar.gz";
  console.log(`[deploy-vps] Đang tải gói phát hành lên ${conn.target}:${remoteTmp}...`);
  runCommandOrThrow("scp", [...buildScpBaseArgs(conn), archivePath, `${conn.target}:${remoteTmp}`]);

  const skipMigFlag = flags["skip-migrations"] ? " --skip-migrations" : "";
  const remoteCmd = [
    "set -euo pipefail",
    "if [[ ! -x /usr/local/sbin/edp-deploy-release.sh ]]; then",
    "  echo '[deploy-vps] LỖI: VPS chưa chạy setup-ubuntu24.sh (thiếu /usr/local/sbin/edp-deploy-release.sh).' >&2",
    "  exit 1",
    "fi",
    `sudo /usr/local/sbin/edp-deploy-release.sh "${remoteTmp}"${skipMigFlag}`,
    `rm -f "${remoteTmp}"`,
  ].join("\n");

  console.log("[deploy-vps] Đang giải nén, áp dụng migration và khởi động lại dịch vụ trên VPS...");
  runCommandOrThrow("ssh", [...buildSshBaseArgs(conn), conn.target, "bash", "-s"], {
    input: `${remoteCmd}\n`,
    stdio: ["pipe", "inherit", "inherit"],
  });

  console.log("\n[deploy-vps] HOÀN TẤT TRIỂN KHAI LÊN VPS!");
  if (cfg.VPS_TEST_URL) {
    console.log(`  Kiểm tra nhanh tại: ${cfg.VPS_TEST_URL}/login`);
  }
}

async function checkRemoteUrlStatus(urlString) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(urlString, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
    });
    clearTimeout(timer);
    return { ok: res.status >= 200 && res.status < 400, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || String(err) };
  }
}

async function handleCutover(rootDir, flags) {
  const envFile = typeof flags["env-file"] === "string" ? flags["env-file"] : DEFAULT_ENV_FILE;
  const { values: cfg } = loadVpsEnvConfig(rootDir, envFile);
  const conn = resolveSshConnection(cfg);
  const payload = buildRemoteCutoverPayload(cfg);

  console.log("=======================================================================");
  console.log("  CẮT CHUYỂN CHÍNH THỨC: SUPABASE CLOUD -> VPS VIỆT NAM");
  console.log("=======================================================================");
  console.log(`  VPS đích        : ${conn.target}:${conn.port}`);
  console.log(`  Nguồn Supabase  : ${maskDatabaseUrl(cfg.SUPABASE_DB_URL || cfg.NEXT_PUBLIC_SUPABASE_URL || "")}`);
  console.log(`  URL kiểm tra    : ${cfg.VPS_TEST_URL || "(chưa đặt)"}`);
  console.log("");
  console.log("  LƯU Ý TRƯỚC KHI CHẠY:");
  console.log("  1. Đã bật Maintenance Rule / chặn ghi trên bản Live cũ chưa?");
  console.log("  2. Nếu đối soát lệch dù chỉ 1 dòng, script sẽ TỰ DỪNG NGAY.");
  console.log("=======================================================================\n");

  if (!flags.yes) {
    const confirm = await askPrompt("Gõ chính xác CAT-CHUYEN rồi bấm Enter để tiếp tục (gõ khác để hủy): ");
    if (confirm !== "CAT-CHUYEN") {
      console.log("[cutover] Đã hủy cắt chuyển theo yêu cầu.");
      return;
    }
  }

  console.log("\n[cutover] Đang kết nối VPS để đồng bộ dữ liệu lần cuối & đối soát 100%...");
  const remoteScript = buildRemoteCutoverScript();
  const scriptB64 = Buffer.from(remoteScript, "utf8").toString("base64");
  const res = spawnSync(
    "ssh",
    [
      ...buildSshBaseArgs(conn),
      conn.target,
      `sudo bash -euo pipefail -c "eval \\"\\$(echo '${scriptB64}' | base64 -d)\\""`,
    ],
    {
      input: payload,
      stdio: ["pipe", "inherit", "inherit"],
    }
  );

  if (res.error) {
    throw new Error(`Không thể chạy ssh: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(
      "DỪNG CẮT CHUYỂN — Đồng bộ hoặc đối soát dữ liệu KHÔNG đạt 100%. " +
        "Bản Live cũ CHƯA bị đổi route; vui lòng xem log lỗi phía trên."
    );
  }

  if (cfg.VPS_TEST_URL) {
    const testLoginUrl = `${cfg.VPS_TEST_URL.replace(/\/+$/, "")}/login`;
    console.log(`\n[cutover] Kiểm tra trang đăng nhập tạm: ${testLoginUrl}...`);
    const health = await checkRemoteUrlStatus(testLoginUrl);
    if (health.ok) {
      console.log(`[cutover] PASS — ${testLoginUrl} phản hồi HTTP ${health.status}.`);
    } else {
      console.warn(
        `[cutover] CẢNH BÁO: Chưa gọi được ${testLoginUrl} (HTTP ${health.status}${health.error ? `: ${health.error}` : ""}). ` +
          "Hãy kiểm tra Cloudflare Tunnel trước khi đổi domain chính!"
      );
    }
  }

  console.log("\n=======================================================================");
  console.log("  [PASS 100%] DỮ LIỆU VPS ĐÃ KHỚP TUYỆT ĐỐI — SẴN SÀNG ĐỔI ROUTE!");
  console.log("=======================================================================");
  console.log("  Bước cuối (1 phút trên Cloudflare Dashboard hoặc nhờ AI qua MCP):");
  console.log("  1. Workers & Pages -> edp-caddie -> Settings -> Domains & Routes -> GỠ caddie.dragonlivescore.com");
  console.log("  2. Zero Trust -> Tunnel VPS EDP -> GẮN Public Hostname caddie.dragonlivescore.com -> http://127.0.0.1:3000");
  console.log("  3. Tắt Maintenance Rule & giữ Supabase + Worker cũ thêm 14 ngày để dự phòng.");
  console.log("=======================================================================\n");
}

async function handleRollback(rootDir, flags) {
  const envFile = typeof flags["env-file"] === "string" ? flags["env-file"] : DEFAULT_ENV_FILE;
  const { values: cfg } = loadVpsEnvConfig(rootDir, envFile);
  const conn = resolveSshConnection(cfg);

  const inspectCmd = [
    "set -euo pipefail",
    "CUR=\"$(readlink -f /opt/edp-caddie 2>/dev/null || true)\"",
    "echo \"CURRENT=${CUR}\"",
    "ls -1dt /opt/edp-caddie-releases/release_* 2>/dev/null || true",
  ].join("\n");

  const inspectRes = spawnSync("ssh", [...buildSshBaseArgs(conn), conn.target, "bash", "-s"], {
    input: `${inspectCmd}\n`,
    encoding: "utf8",
  });

  if (inspectRes.error || inspectRes.status !== 0) {
    throw new Error(
      `Không đọc được danh sách release trên VPS: ${inspectRes.stderr || inspectRes.error?.message || inspectRes.status}`
    );
  }

  const lines = inspectRes.stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const currentLine = lines.find((l) => l.startsWith("CURRENT="));
  const currentRelease = currentLine ? currentLine.slice("CURRENT=".length) : "";
  const releases = lines.filter((l) => l.startsWith("/opt/edp-caddie-releases/release_"));
  const prevRelease = releases.find((r) => r !== currentRelease);

  console.log(`[rollback] Bản đang chạy : ${currentRelease || "(không rõ)"}`);
  console.log(`[rollback] Bản liền trước: ${prevRelease || "(không có bản cũ trên VPS)"}`);

  if (!prevRelease) {
    console.log("\n[rollback] Không có bản release cũ hơn trên VPS để quay lại.");
    console.log("  Nếu cần quay hẳn về hệ thống cũ (Supabase + Worker):");
    console.log("  -> Gỡ caddie.dragonlivescore.com khỏi Tunnel VPS, gắn lại vào Worker edp-caddie (1 phút).");
    return;
  }

  if (!flags.yes) {
    const confirm = await askPrompt(`Gõ ROLLBACK để quay VPS về ${path.basename(prevRelease)}: `);
    if (confirm !== "ROLLBACK") {
      console.log("[rollback] Đã hủy rollback.");
      return;
    }
  }

  const rollbackCmd = [
    "set -euo pipefail",
    `sudo ln -sfn "${prevRelease}" /opt/edp-caddie`,
    "sudo systemctl restart edp-caddie.service",
    "sleep 2",
    "sudo systemctl is-active --quiet edp-caddie.service",
    "HTTP_CODE=\"$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:3000/login || echo 000)\"",
    "echo \"[rollback] OK — Đã quay về bản cũ (HTTP ${HTTP_CODE}).\"",
  ].join("\n");

  runCommandOrThrow("ssh", [...buildSshBaseArgs(conn), conn.target, "bash", "-s"], {
    input: `${rollbackCmd}\n`,
    stdio: ["pipe", "inherit", "inherit"],
  });
}

function printHelp() {
  console.log(
    `
EDP Caddie — Công cụ điều phối tự động hóa Diễn tập Local, Deploy & Cắt chuyển VPS

Cách dùng:
  node scripts/vps/ops-cli.mjs <lệnh> [tùy chọn]

Các lệnh hỗ trợ:
  ssh-key      Tạo cặp khóa SSH Ed25519 và copy khóa công khai vào Clipboard
  build-pack   Build Next.js standalone và đóng gói dist-vps/edp-caddie-release.tar.gz
  local-test   Diễn tập toàn bộ quy trình chuyển DB & chạy thử web standalone ở máy local
  deploy-vps   Upload gói release lên VPS và chạy edp-deploy-release.sh
  cutover      Chạy đồng bộ lần cuối + đối soát 100% trên VPS cho đêm cắt chuyển
  rollback     Quay VPS về bản release liền trước nếu có sự cố

Tùy chọn chung:
  --env-file <path>   File cấu hình (mặc định: .env.vps.local)
  -h, --help          Hiện hướng dẫn này
`.trim()
  );
}

async function main() {
  const { flags, positionals } = parseCliArgs(process.argv.slice(2));
  const subcommand = positionals[0];

  if (flags.help || !subcommand) {
    printHelp();
    return;
  }

  const rootDir = process.cwd();
  switch (subcommand) {
    case "ssh-key":
      await handleSshKey(flags);
      break;
    case "build-pack":
      await handleBuildPack(rootDir);
      break;
    case "local-test":
      await handleLocalTest(rootDir, flags);
      break;
    case "deploy-vps":
      await handleDeployVps(rootDir, flags);
      break;
    case "cutover":
      await handleCutover(rootDir, flags);
      break;
    case "rollback":
      await handleRollback(rootDir, flags);
      break;
    default:
      throw new Error(`Lệnh không hỗ trợ: "${subcommand}". Chạy --help để xem danh sách lệnh.`);
  }
}

if (isDirectCliExecution(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n[vps-ops] LỖI: ${err?.message || String(err)}`);
    process.exit(1);
  });
}
