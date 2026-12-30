import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildRemoteCutoverPayload,
  buildRemoteCutoverScript,
  buildScpBaseArgs,
  buildSshBaseArgs,
  parseEnvContent,
  resolveSshConnection,
} from "../../../../scripts/vps/ops-cli.mjs";

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("VPS automation CLI & .bat launchers", () => {
  it("parses .env.vps content preserving special characters in passwords", () => {
    const parsed = parseEnvContent(`
      # comment
      VPS_HOST=103.10.20.30
      SUPABASE_DB_URL="postgresql://user:p@ss&word!%1=2@db.example.com:5432/postgres"
      LOCAL_SESSION_SECRET='abc=def&ghi'
    `);
    expect(parsed.VPS_HOST).toBe("103.10.20.30");
    expect(parsed.SUPABASE_DB_URL).toBe(
      "postgresql://user:p@ss&word!%1=2@db.example.com:5432/postgres"
    );
    expect(parsed.LOCAL_SESSION_SECRET).toBe("abc=def&ghi");
  });

  it("validates SSH connection settings and builds non-interactive ssh/scp args", () => {
    const tmpHome = createTempDir("edp-ssh-home-");
    const sshDir = path.join(tmpHome, ".ssh");
    fs.mkdirSync(sshDir, { recursive: true });
    const keyFile = path.join(sshDir, "id_ed25519_edp_vps");
    fs.writeFileSync(keyFile, "dummy-key");

    expect(() => resolveSshConnection({}, tmpHome)).toThrow(/VPS_HOST/i);
    expect(() =>
      resolveSshConnection({ VPS_HOST: "1.2.3.4", VPS_PORT: "abc" }, tmpHome)
    ).toThrow(/VPS_PORT/i);

    const conn = resolveSshConnection(
      { VPS_HOST: "103.1.2.3", VPS_USER: "root", VPS_PORT: "2222" },
      tmpHome
    );
    expect(conn.target).toBe("root@103.1.2.3");
    expect(conn.keyPath).toBe(keyFile);
    expect(buildSshBaseArgs(conn)).toEqual([
      "-i",
      keyFile,
      "-p",
      "2222",
      "-o",
      "BatchMode=yes",
      "-o",
      "ConnectTimeout=12",
      "-o",
      "StrictHostKeyChecking=accept-new",
    ]);
    expect(buildScpBaseArgs(conn)).toContain("-P");
    expect(buildScpBaseArgs(conn)).toContain("2222");
  });

  it("builds secure stdin cutover payload and remote verification script", () => {
    expect(() => buildRemoteCutoverPayload({})).toThrow(/Supabase/i);

    const payload = buildRemoteCutoverPayload({
      SUPABASE_DB_URL: "postgresql://postgres:secret@db.abc.supabase.co:5432/postgres",
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
    });
    expect(payload).toContain("SUPABASE_DB_URL=postgresql://postgres:secret@db.abc.supabase.co:5432/postgres");
    expect(payload).toContain("NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co");
    expect(payload).toContain("SUPABASE_SERVICE_ROLE_KEY=service-role-key");

    const script = buildRemoteCutoverScript();
    expect(script).toContain("umask 077");
    expect(script).toContain("trap 'rm -f \"$TMP_ENV\"' EXIT");
    expect(script).toContain("migrate-from-supabase.mjs --clean-target");
    expect(script).toContain("verify-migration.mjs");
    expect(script).toContain("chown -R edp:edp");
  });

  it("ships .env.vps.example and all 6 Windows .bat launchers in VPS-TOOLS/", () => {
    expect(fs.existsSync(path.join(REPO_ROOT, ".env.vps.example"))).toBe(true);

    const expectedBatFiles = [
      "0-TAO-KHOA-SSH.bat",
      "1-BUILD-VA-DONG-GOI.bat",
      "2-TEST-LOCAL.bat",
      "3-DEPLOY-LEN-VPS.bat",
      "4-CAT-CHUYEN-CHINH-THUC.bat",
      "5-ROLLBACK-BAN-CU.bat",
      "HUONG-DAN-NHANH.txt",
    ];

    for (const file of expectedBatFiles) {
      const fullPath = path.join(REPO_ROOT, "VPS-TOOLS", file);
      expect(fs.existsSync(fullPath), `${file} must exist`).toBe(true);
    }
  });
});
