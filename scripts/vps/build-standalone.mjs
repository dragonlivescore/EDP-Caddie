import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const cwd = process.cwd();
const nextBin = path.resolve(cwd, "node_modules", "next", "dist", "bin", "next");

if (!fs.existsSync(nextBin)) {
  console.error(`[build:vps] Không tìm thấy Next.js CLI tại: ${nextBin}`);
  process.exit(1);
}

console.log("[build:vps] Bắt đầu build Next.js standalone (EDP_BUILD_STANDALONE=1)...");
const result = spawnSync(process.execPath, [nextBin, "build"], {
  cwd,
  stdio: "inherit",
  env: {
    ...process.env,
    EDP_BUILD_STANDALONE: "1",
  },
});

if (result.error) {
  console.error("[build:vps] Lỗi khởi chạy next build:", result.error);
  process.exit(1);
}

if (typeof result.status === "number" && result.status !== 0) {
  process.exit(result.status);
}

const standaloneServer = path.resolve(cwd, ".next", "standalone", "server.js");
if (!fs.existsSync(standaloneServer)) {
  console.error(
    `[build:vps] Build hoàn tất nhưng không tìm thấy ${standaloneServer}`
  );
  process.exit(1);
}

console.log(`[build:vps] OK — Đã tạo thành công ${standaloneServer}`);
