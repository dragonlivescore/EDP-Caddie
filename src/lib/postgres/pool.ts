import pg, { type Pool as PgPool } from "pg";
import { getPostgresConfig } from "./config";

const { Pool, types } = pg;

export const PG_OID = {
  INT8: 20,
  DATE: 1082,
  TIMESTAMP: 1114,
  TIMESTAMPTZ: 1184,
  NUMERIC: 1700,
} as const;

const globalForPg = globalThis as typeof globalThis & {
  __edpPgPool?: PgPool;
  __edpPgTypesConfigured?: boolean;
};

/**
 * Giữ nguyên chuỗi "YYYY-MM-DD" cho cột DATE (OID 1082) để tránh node-postgres
 * chuyển sang Date object gây lệch múi giờ khi so sánh chuỗi ngày.
 */
export function parsePgDate(value: string): string {
  return value;
}

/**
 * Chuẩn hóa chuỗi TIMESTAMPTZ / TIMESTAMP từ Postgres về ISO-8601 UTC
 * giống hành vi trả về của Supabase PostgREST.
 */
export function parsePgTimestamp(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return trimmed;
  }

  let normalized = trimmed.replace(" ", "T");
  if (/[+-]\d{2}$/.test(normalized)) {
    normalized = `${normalized}:00`;
  } else if (/[+-]\d{4}$/.test(normalized)) {
    normalized = `${normalized.slice(0, -2)}:${normalized.slice(-2)}`;
  } else if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(normalized)) {
    normalized = `${normalized}Z`;
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? trimmed : parsed.toISOString();
}

export function parsePgInt8(value: string): number | string {
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return value;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : value;
}

export function parsePgNumeric(value: string): number | string {
  const trimmed = value.trim();
  if (!trimmed) {
    return value;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : value;
}

export function configurePgTypeParsers(): void {
  if (globalForPg.__edpPgTypesConfigured) {
    return;
  }
  types.setTypeParser(PG_OID.DATE, parsePgDate);
  types.setTypeParser(PG_OID.TIMESTAMPTZ, parsePgTimestamp);
  types.setTypeParser(PG_OID.TIMESTAMP, parsePgTimestamp);
  types.setTypeParser(PG_OID.INT8, parsePgInt8);
  types.setTypeParser(PG_OID.NUMERIC, parsePgNumeric);
  globalForPg.__edpPgTypesConfigured = true;
}

export function getPgPool(): PgPool {
  configurePgTypeParsers();

  if (globalForPg.__edpPgPool) {
    return globalForPg.__edpPgPool;
  }

  const config = getPostgresConfig();
  if (!config.connectionString) {
    throw new Error(
      "Thiếu biến môi trường DATABASE_URL để khởi tạo kết nối PostgreSQL."
    );
  }

  const pool = new Pool({
    connectionString: config.connectionString,
    max: config.max,
    idleTimeoutMillis: config.idleTimeoutMillis,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
  });

  pool.on("error", (err) => {
    console.error("[postgres-pool] idle client error:", err);
  });

  globalForPg.__edpPgPool = pool;
  return pool;
}

export async function closePgPool(): Promise<void> {
  const pool = globalForPg.__edpPgPool;
  globalForPg.__edpPgPool = undefined;
  if (pool) {
    await pool.end();
  }
}
