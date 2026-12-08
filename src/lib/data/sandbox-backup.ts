import fs from "node:fs";
import path from "node:path";

export const DEFAULT_MAX_SANDBOX_BACKUPS = 5;

let backupSeq = 0;

export interface RotatingBackupOptions {
  backupDir?: string;
  maxBackups?: number;
  now?: () => Date;
}

function resolveMaxBackups(explicit?: number): number {
  if (typeof explicit === "number" && Number.isFinite(explicit)) {
    return Math.max(1, Math.floor(explicit));
  }
  const envRaw = process.env.EDP_SANDBOX_MAX_BACKUPS;
  if (envRaw) {
    const parsed = Number(envRaw);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_MAX_SANDBOX_BACKUPS;
}

function formatUtcStamp(date: Date): string {
  const yyyy = String(date.getUTCFullYear()).padStart(4, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mi = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  const ms = String(date.getUTCMilliseconds()).padStart(3, "0");
  return `${yyyy}${mm}${dd}T${hh}${mi}${ss}${ms}`;
}

export function writeJsonWithRotatingBackup(
  filePath: string,
  payload: string,
  options?: RotatingBackupOptions
): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const maxBackups = resolveMaxBackups(options?.maxBackups);

  if (fs.existsSync(filePath)) {
    const backupDir = options?.backupDir ?? path.join(dir, "backups");
    fs.mkdirSync(backupDir, { recursive: true });

    const now = (options?.now ?? (() => new Date()))();
    backupSeq = (backupSeq + 1) % 10000;
    const seq = String(backupSeq).padStart(4, "0");
    const stamp = formatUtcStamp(now);
    const backupFile = path.join(backupDir, `store.${stamp}-${seq}.json`);

    fs.copyFileSync(filePath, backupFile);

    const existing = fs
      .readdirSync(backupDir)
      .filter((name) => /^store\..+\.json$/.test(name))
      .sort((a, b) => b.localeCompare(a));

    for (let i = maxBackups; i < existing.length; i += 1) {
      try {
        fs.unlinkSync(path.join(backupDir, existing[i]));
      } catch {
        // Ignore cleanup failure for locked/missing backup files
      }
    }
  }

  backupSeq = (backupSeq + 1) % 10000;
  const tmpFile = `${filePath}.${process.pid}.${backupSeq}.tmp`;
  fs.writeFileSync(tmpFile, payload, "utf8");
  try {
    fs.renameSync(tmpFile, filePath);
  } catch {
    fs.writeFileSync(filePath, payload, "utf8");
    try {
      if (fs.existsSync(tmpFile)) {
        fs.unlinkSync(tmpFile);
      }
    } catch {
      // Ignore temp cleanup failure
    }
  }
}
