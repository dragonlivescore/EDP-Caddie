import { createRequire } from "node:module";
import bcryptjs from "bcryptjs";

const BCRYPT_HASH_RE = /^\$2[abxy]\$(0[4-9]|1[0-5])\$[./A-Za-z0-9]{53}$/;
const DEFAULT_SALT_ROUNDS = 10;

interface BcryptLike {
  hash(data: string, saltOrRounds: number | string): Promise<string>;
  compare(data: string, encrypted: string): Promise<boolean>;
}

let cachedNativeBcrypt: BcryptLike | null | undefined;

function getBcryptImpl(): BcryptLike {
  if (cachedNativeBcrypt === undefined) {
    try {
      const req = createRequire(import.meta.url);
      const nativeName = "bcrypt";
      const loaded = req(nativeName) as Partial<BcryptLike> | null;
      if (
        loaded &&
        typeof loaded.hash === "function" &&
        typeof loaded.compare === "function"
      ) {
        cachedNativeBcrypt = loaded as BcryptLike;
      } else {
        cachedNativeBcrypt = null;
      }
    } catch {
      cachedNativeBcrypt = null;
    }
  }
  return cachedNativeBcrypt ?? bcryptjs;
}

export function isBcryptHash(hash: string | null | undefined): hash is string {
  return typeof hash === "string" && BCRYPT_HASH_RE.test(hash);
}

/**
 * Chuẩn hóa prefix `$2y$` / `$2x$` về `$2a$` để tương thích hoàn toàn
 * với hash từ Supabase GoTrue (`$2a$10$...`), PHP/bcrypt và bcryptjs.
 */
export function normalizeBcryptHash(hash: string): string {
  if (hash.startsWith("$2y$") || hash.startsWith("$2x$")) {
    return `$2a$${hash.slice(4)}`;
  }
  return hash;
}

export async function hashPassword(
  plain: string,
  rounds: number = DEFAULT_SALT_ROUNDS
): Promise<string> {
  if (typeof plain !== "string" || plain.length === 0) {
    throw new Error("Mật khẩu không được để trống.");
  }
  const safeRounds = Math.max(4, Math.min(15, Math.floor(rounds)));
  return getBcryptImpl().hash(plain, safeRounds);
}

export async function verifyPassword(
  plain: string,
  hash: string | null | undefined
): Promise<boolean> {
  if (typeof plain !== "string" || plain.length === 0) {
    return false;
  }
  if (!isBcryptHash(hash)) {
    return false;
  }
  try {
    return await getBcryptImpl().compare(plain, normalizeBcryptHash(hash));
  } catch {
    return false;
  }
}
