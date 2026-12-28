import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { isPostgresConfigured } from "@/lib/postgres/config";

export const SAFE_AVATAR_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/;
export const LOCAL_AVATAR_URL_RE =
  /^\/api\/avatars\/([a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp))(?:\?v=[0-9]+)?$/;

const SAFE_EMPLOYEE_ID_RE = /^[a-zA-Z0-9_-]+$/;

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function getAvatarStorageDir(): string {
  const configured = process.env.AVATAR_STORAGE_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), ".edp-avatars");
}

export function isLocalAvatarStorageEnabled(): boolean {
  return isPostgresConfigured() || Boolean(process.env.AVATAR_STORAGE_DIR?.trim());
}

export function isSafeAvatarFilename(filename: string | null | undefined): filename is string {
  if (typeof filename !== "string") return false;
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\") || filename.includes("\0")) {
    return false;
  }
  return SAFE_AVATAR_FILENAME_RE.test(filename);
}

export function resolveSafeAvatarPath(filename: string): string | null {
  if (!isSafeAvatarFilename(filename)) {
    return null;
  }
  const rootDir = getAvatarStorageDir();
  const targetPath = path.resolve(rootDir, filename);
  const rel = path.relative(rootDir, targetPath);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    return null;
  }
  return targetPath;
}

function sanitizeEmployeeIdPrefix(employeeId: string): string | null {
  const trimmed = employeeId.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!SAFE_EMPLOYEE_ID_RE.test(cleaned)) return null;
  return cleaned;
}

export function extractLocalAvatarFilename(
  avatarUrl: string | null | undefined,
  options?: { expectedEmployeeId?: string | null }
): string | null {
  if (typeof avatarUrl !== "string") return null;
  const trimmed = avatarUrl.trim();
  const match = trimmed.match(LOCAL_AVATAR_URL_RE);
  if (!match) return null;

  const filename = match[1];
  if (!isSafeAvatarFilename(filename)) return null;

  if (options?.expectedEmployeeId) {
    const safePrefix = sanitizeEmployeeIdPrefix(options.expectedEmployeeId);
    if (!safePrefix || !filename.startsWith(`${safePrefix}_`)) {
      return null;
    }
    const suffix = filename.slice(safePrefix.length + 1);
    if (!/^\d+(?:_[a-f0-9]{8})?\.(jpg|jpeg|png|webp)$/.test(suffix)) {
      return null;
    }
  }

  return filename;
}

export function getAvatarContentType(filename: string): string | null {
  if (!isSafeAvatarFilename(filename)) return null;
  const ext = filename.slice(filename.lastIndexOf(".") + 1).toLowerCase();
  return EXT_TO_MIME[ext] ?? null;
}

export async function saveLocalAvatarFile(
  employeeId: string,
  bytes: Uint8Array,
  ext: "jpg" | "jpeg" | "png" | "webp"
): Promise<{ filename: string; url: string; filePath: string }> {
  const safePrefix = sanitizeEmployeeIdPrefix(employeeId);
  if (!safePrefix) {
    throw new Error("Mã nhân sự không hợp lệ để lưu ảnh chân dung.");
  }
  const normalizedExt = ext.toLowerCase();
  if (!(normalizedExt in EXT_TO_MIME)) {
    throw new Error("Định dạng tệp ảnh không được hỗ trợ.");
  }
  if (bytes.byteLength <= 0) {
    throw new Error("Tệp ảnh trống.");
  }

  const ts = Date.now();
  const rand = crypto.randomBytes(4).toString("hex");
  const filename = `${safePrefix}_${ts}_${rand}.${normalizedExt}`;
  const targetPath = resolveSafeAvatarPath(filename);
  if (!targetPath) {
    throw new Error("Tên tệp ảnh chân dung không hợp lệ.");
  }

  const rootDir = getAvatarStorageDir();
  await fs.mkdir(rootDir, { recursive: true });

  // Ghi qua tệp tạm cùng thư mục rồi đổi tên để tránh tệp ghi dở dang
  const tempPath = path.resolve(rootDir, `.tmp_${filename}_${process.pid}`);
  try {
    await fs.writeFile(tempPath, bytes);
    await fs.rename(tempPath, targetPath);
  } catch (err) {
    await fs.unlink(tempPath).catch(() => undefined);
    throw err;
  }

  return {
    filename,
    url: `/api/avatars/${filename}?v=${ts}`,
    filePath: targetPath,
  };
}

export async function deleteLocalAvatarByUrl(
  avatarUrl: string | null | undefined,
  options?: { expectedEmployeeId?: string | null }
): Promise<boolean> {
  const filename = extractLocalAvatarFilename(avatarUrl, options);
  if (!filename) return false;
  const targetPath = resolveSafeAvatarPath(filename);
  if (!targetPath) return false;

  try {
    await fs.unlink(targetPath);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT") {
      return false;
    }
    throw err;
  }
}

export async function readLocalAvatarFile(
  filename: string
): Promise<{ bytes: Buffer; contentType: string; filename: string } | null> {
  const targetPath = resolveSafeAvatarPath(filename);
  if (!targetPath) return null;
  const contentType = getAvatarContentType(filename);
  if (!contentType) return null;

  try {
    const stat = await fs.lstat(targetPath);
    if (stat.isSymbolicLink() || !stat.isFile()) return null;
    const bytes = await fs.readFile(targetPath);
    return { bytes, contentType, filename };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return null;
    }
    throw err;
  }
}
