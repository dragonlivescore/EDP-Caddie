import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GET as getPublicCaddies } from "@/app/api/public/caddies/route";
import { writeJsonWithRotatingBackup } from "@/lib/data/sandbox-backup";

describe("Phase 4.0 Chặng 0 — Gate API công khai & Backup xoay vòng sandbox", () => {
  const originalPublicPortalFlag = process.env.NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL;
  const tempDirs: string[] = [];

  afterEach(() => {
    if (originalPublicPortalFlag === undefined) {
      delete process.env.NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL;
    } else {
      process.env.NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL = originalPublicPortalFlag;
    }

    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("blocks /api/public/caddies with 404 when NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL is unset or false", async () => {
    delete process.env.NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL;
    const resUnset = await getPublicCaddies();
    expect(resUnset.status).toBe(404);
    const bodyUnset = (await resUnset.json()) as { code?: string };
    expect(bodyUnset.code).toBe("PUBLIC_PORTAL_DISABLED");

    process.env.NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL = "false";
    const resFalse = await getPublicCaddies();
    expect(resFalse.status).toBe(404);
    const bodyFalse = (await resFalse.json()) as { code?: string };
    expect(bodyFalse.code).toBe("PUBLIC_PORTAL_DISABLED");
  });

  it("allows /api/public/caddies with zero-PII cards when NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL=true", async () => {
    process.env.NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL = "true";
    const res = await getPublicCaddies();
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      data: Array<Record<string, unknown>>;
      total: number;
    };
    expect(body.total).toBeGreaterThan(0);
    expect(body.data.length).toBe(body.total);
    expect(body.data[0].cdCode).toBe("01");
    expect(body.data[0].phone).toBeUndefined();
  });

  it("writes store.json and rotates backups up to maxBackups", () => {
    const tmpRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "edp-sandbox-backup-")
    );
    tempDirs.push(tmpRoot);

    const storeFile = path.join(tmpRoot, "store.json");
    const backupDir = path.join(tmpRoot, "backups");

    writeJsonWithRotatingBackup(storeFile, JSON.stringify({ step: 1 }), {
      backupDir,
      maxBackups: 3,
    });
    expect(JSON.parse(fs.readFileSync(storeFile, "utf8"))).toEqual({
      step: 1,
    });
    expect(fs.existsSync(backupDir)).toBe(false);

    for (let step = 2; step <= 6; step += 1) {
      writeJsonWithRotatingBackup(storeFile, JSON.stringify({ step }), {
        backupDir,
        maxBackups: 3,
      });
    }

    expect(JSON.parse(fs.readFileSync(storeFile, "utf8"))).toEqual({
      step: 6,
    });

    const backups = fs
      .readdirSync(backupDir)
      .filter((name) => /^store\..+\.json$/.test(name))
      .sort((a, b) => b.localeCompare(a));

    expect(backups).toHaveLength(3);
    expect(
      JSON.parse(fs.readFileSync(path.join(backupDir, backups[0]), "utf8"))
    ).toEqual({ step: 5 });
    expect(
      JSON.parse(fs.readFileSync(path.join(backupDir, backups[2]), "utf8"))
    ).toEqual({ step: 3 });
  });
});
