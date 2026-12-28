import { isSupabaseConfigured } from "@/lib/supabase/config";

export type ActiveBackendMode = "postgres" | "supabase" | "sandbox";

export interface PostgresPoolConfig {
  connectionString: string;
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const trimmed = raw?.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return fallback;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getPostgresConfig(): PostgresPoolConfig {
  return {
    connectionString: process.env.DATABASE_URL?.trim() || "",
    max: parsePositiveInt(process.env.PG_POOL_MAX, 8),
    idleTimeoutMillis: parsePositiveInt(process.env.PG_IDLE_TIMEOUT_MS, 30000),
    connectionTimeoutMillis: parsePositiveInt(
      process.env.PG_CONNECTION_TIMEOUT_MS,
      5000
    ),
  };
}

export function getActiveBackendMode(): ActiveBackendMode {
  if (isPostgresConfigured()) {
    return "postgres";
  }
  if (isSupabaseConfigured()) {
    return "supabase";
  }
  return "sandbox";
}
