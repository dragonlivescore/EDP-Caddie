import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";

const { Client, types } = pg;

export const PG_DATE_OID = 1082;
export const SAFE_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
export const BCRYPT_HASH_SQL_RE =
  "^\\$2[abxy]\\$(0[4-9]|1[0-5])\\$[./A-Za-z0-9]{53}$";
export const BCRYPT_HASH_JS_RE = /^\$2[abxy]\$(0[4-9]|1[0-5])\$[./A-Za-z0-9]{53}$/;
export const LOCAL_AVATAR_URL_RE =
  /^\/api\/avatars\/([a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp))(?:\?v=[0-9]+)?$/;

let dateParserConfigured = false;

export function configureRawDateParser() {
  if (dateParserConfigured) return;
  types.setTypeParser(PG_DATE_OID, (val) => val);
  dateParserConfigured = true;
}

export function isDirectCliExecution(importMetaUrl) {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return pathToFileURL(path.resolve(entry)).href === importMetaUrl;
  } catch {
    return false;
  }
}

function isSupabaseHostname(rawHost) {
  const host = String(rawHost || "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (!host) return false;
  return (
    host === "supabase.co" ||
    host === "supabase.com" ||
    host === "supabase.in" ||
    host === "supabase.net" ||
    host.endsWith(".supabase.co") ||
    host.endsWith(".supabase.com") ||
    host.endsWith(".supabase.in") ||
    host.endsWith(".supabase.net")
  );
}

function collectPostgresHostsFromValue(rawValue) {
  if (!rawValue) return [];
  return String(rawValue)
    .split(",")
    .map((part) => part.trim().replace(/:\d+$/, ""))
    .filter(Boolean);
}

export function isSupabaseHostedUrl(connectionString) {
  if (typeof connectionString !== "string") return false;
  const trimmed = connectionString.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const hosts = [
      ...collectPostgresHostsFromValue(parsed.hostname),
      ...collectPostgresHostsFromValue(parsed.searchParams.get("host")),
      ...collectPostgresHostsFromValue(parsed.searchParams.get("hostaddr")),
    ];
    if (hosts.some(isSupabaseHostname)) {
      return true;
    }
  } catch {
    // Fall through to substring check for malformed/multi-host DSNs
  }
  const lower = trimmed.toLowerCase();
  return (
    lower.includes(".supabase.co") ||
    lower.includes(".supabase.com") ||
    lower.includes(".supabase.in") ||
    lower.includes(".supabase.net")
  );
}

export function assertSafeTargetDatabaseUrl(connectionString, contextLabel) {
  const trimmed = typeof connectionString === "string" ? connectionString.trim() : "";
  if (!trimmed) {
    throw new Error(
      `[${contextLabel}] Thiếu TARGET_DATABASE_URL (hoặc DATABASE_URL / --target).`
    );
  }
  if (isSupabaseHostedUrl(trimmed)) {
    throw new Error(
      `[${contextLabel}] TỪ CHỐI THỰC THI: URL đích trỏ tới Supabase Cloud (${maskDatabaseUrl(trimmed)}). Script này chỉ được phép ghi lên PostgreSQL đích (local/VPS).`
    );
  }
  return trimmed;
}

export function quoteIdent(name) {
  if (typeof name !== "string" || !SAFE_IDENT_RE.test(name)) {
    throw new Error(`Tên identifier SQL không hợp lệ: ${String(name)}`);
  }
  return `"${name}"`;
}

export function maskDatabaseUrl(connectionString) {
  if (typeof connectionString !== "string" || !connectionString.trim()) {
    return "<empty>";
  }
  try {
    const u = new URL(connectionString.trim());
    if (u.password) {
      u.password = "***";
    }
    return u.toString();
  } catch {
    return "<invalid-url>";
  }
}

function isLocalHost(hostname) {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

export function createPgClient(connectionString, options = {}) {
  configureRawDateParser();
  const sslAuto = options.sslAuto ?? false;
  let ssl;
  if (sslAuto) {
    try {
      const parsed = new URL(connectionString);
      const sslMode = (parsed.searchParams.get("sslmode") || "").toLowerCase();
      if (sslMode === "disable") {
        ssl = false;
      } else if (!isLocalHost(parsed.hostname) && !sslMode) {
        ssl = { rejectUnauthorized: false };
      } else if (sslMode && sslMode !== "disable" && sslMode !== "verify-full") {
        ssl = { rejectUnauthorized: false };
      }
    } catch {
      // Fall back to pg default handling
    }
  }
  return new Client({
    connectionString,
    ...(ssl !== undefined ? { ssl } : {}),
  });
}

export function loadDotEnvIfPresent(envPath) {
  if (!envPath) return false;
  const resolved = path.resolve(envPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Không tìm thấy file env: ${resolved}`);
  }
  const content = fs.readFileSync(resolved, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) {
      continue;
    }
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith("\"") && val.endsWith("\"") && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
  return true;
}

export function parseCliArgs(argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("-")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === "-h") {
      flags.help = true;
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

export function detectImageExtension(bytes) {
  if (!bytes || bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export function normalizeDecimalString(val, digits = 2) {
  if (val === null || val === undefined || val === "") return "0.00";
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return num.toFixed(digits);
}
