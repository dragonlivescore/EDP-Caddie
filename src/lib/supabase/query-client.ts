import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv, isSupabaseConfigured } from "./config";

export interface SupabaseErrorLike {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

export interface SupabaseQueryResult<T = Record<string, unknown>> {
  data: T | null;
  error: SupabaseErrorLike | null;
  count?: number | null;
}

export interface SupabaseQueryBuilder<T = Record<string, unknown>>
  extends PromiseLike<SupabaseQueryResult<T[]>> {
  select(
    columns?: string,
    options?: { count?: "exact" | "planned" | "estimated"; head?: boolean }
  ): SupabaseQueryBuilder<T>;
  insert(
    values: Record<string, unknown> | Array<Record<string, unknown>>
  ): SupabaseQueryBuilder<T>;
  update(values: Record<string, unknown>): SupabaseQueryBuilder<T>;
  upsert(
    values: Record<string, unknown> | Array<Record<string, unknown>>,
    options?: { onConflict?: string; ignoreDuplicates?: boolean }
  ): SupabaseQueryBuilder<T>;
  delete(): SupabaseQueryBuilder<T>;
  eq(column: string, value: unknown): SupabaseQueryBuilder<T>;
  neq(column: string, value: unknown): SupabaseQueryBuilder<T>;
  in(column: string, values: unknown[]): SupabaseQueryBuilder<T>;
  is(column: string, value: unknown): SupabaseQueryBuilder<T>;
  ilike?(column: string, value: string): SupabaseQueryBuilder<T>;
  gte(column: string, value: unknown): SupabaseQueryBuilder<T>;
  lte(column: string, value: unknown): SupabaseQueryBuilder<T>;
  order(
    column: string,
    options?: { ascending?: boolean }
  ): SupabaseQueryBuilder<T>;
  limit(count: number): SupabaseQueryBuilder<T>;
  range?(from: number, to: number): SupabaseQueryBuilder<T>;
  single(): PromiseLike<SupabaseQueryResult<T>>;
  maybeSingle(): PromiseLike<SupabaseQueryResult<T>>;
}

export interface SupabaseLikeClient {
  from(table: string): SupabaseQueryBuilder<Record<string, unknown>>;
}

export function createSupabasePublicClient(): SupabaseLikeClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const { url, anonKey } = getSupabaseEnv();
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }) as unknown as SupabaseLikeClient;
}
