import type {
  SupabaseErrorLike,
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import { getPgPool } from "./pool";

export interface PgQueryable {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: T[]; rowCount?: number | null }>;
}

const SAFE_IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/**
 * Danh sách cột kiểu JSONB được rà từ toàn bộ 33 file migrations (supabase/migrations/).
 * Mọi giá trị ở các cột này (kể cả mảng string[] như certificates_summary) đều phải
 * JSON.stringify trước khi truyền vào node-postgres để tránh lỗi hoặc ghi sai kiểu array literal.
 */
export const JSONB_COLUMNS_BY_TABLE: Record<string, ReadonlySet<string>> = {
  audit_logs: new Set(["old_data", "new_data"]),
  employees: new Set(["languages", "certificates_summary"]),
  employee_history: new Set(["old_value", "new_value"]),
  assessment_assignments: new Set([
    "group_scores_json",
    "ops_snapshot_json",
    "milestone_history_json",
  ]),
  potential_assessments: new Set(["criteria_scores_json"]),
  profile_change_requests: new Set(["requested_fields", "previous_fields"]),
  training_courses: new Set(["training_content_items"]),
  training_sessions: new Set(["content_items"]),
  training_session_reports: new Set(["criterion_scores"]),
};

/**
 * Danh sách cột kiểu native TEXT[] được rà từ toàn bộ 33 file migrations (supabase/migrations/).
 * Giữ nguyên mảng JS để node-postgres mã hóa đúng dạng Postgres array.
 */
export const TEXT_ARRAY_COLUMNS_BY_TABLE: Record<string, ReadonlySet<string>> = {
  employees: new Set(["personality_tags"]),
  competency_groups: new Set(["applicable_team_types"]),
  assessment_assignments: new Set(["unlocked_milestones"]),
  training_courses: new Set(["target_audiences"]),
};

class InvalidIdentifierError extends Error {
  readonly code = "42601";

  constructor(message: string) {
    super(message);
    this.name = "InvalidIdentifierError";
  }
}

function assertSafeIdentifier(identifier: string, label: string): string {
  if (!SAFE_IDENTIFIER_RE.test(identifier)) {
    throw new InvalidIdentifierError(
      `Invalid ${label} identifier: ${JSON.stringify(identifier)}`
    );
  }
  return `"${identifier}"`;
}

function parseColumnList(
  columns: string | undefined,
  allowWildcard: boolean,
  label: string
): string {
  const raw = columns?.trim();
  if (!raw) {
    if (allowWildcard) return "*";
    throw new InvalidIdentifierError(`Empty ${label} identifier list`);
  }

  const parts = raw.split(",");
  const formatted: string[] = [];
  for (const part of parts) {
    const token = part.trim();
    if (!token) {
      throw new InvalidIdentifierError(
        `Invalid ${label} identifier list: ${JSON.stringify(columns)}`
      );
    }
    if (token === "*" && allowWildcard) {
      formatted.push("*");
      continue;
    }
    formatted.push(assertSafeIdentifier(token, label));
  }
  return formatted.join(", ");
}

function parseConflictColumns(onConflict: string | undefined): string[] {
  const raw = (onConflict ?? "id").trim();
  if (!raw) {
    throw new InvalidIdentifierError("Empty onConflict column list");
  }
  return raw.split(",").map((part) => {
    const col = part.trim();
    if (!SAFE_IDENTIFIER_RE.test(col)) {
      throw new InvalidIdentifierError(
        `Invalid onConflict identifier: ${JSON.stringify(col)}`
      );
    }
    return col;
  });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function serializeParamValue(
  table: string,
  column: string,
  value: unknown
): unknown {
  if (value === undefined || value === null) {
    return null;
  }

  if (TEXT_ARRAY_COLUMNS_BY_TABLE[table]?.has(column)) {
    return value;
  }

  if (JSONB_COLUMNS_BY_TABLE[table]?.has(column)) {
    return JSON.stringify(value);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return value;
  }

  if (Array.isArray(value)) {
    const hasObjectElement = value.some(
      (item) => typeof item === "object" && item !== null
    );
    return hasObjectElement ? JSON.stringify(value) : value;
  }

  if (isPlainObject(value)) {
    return JSON.stringify(value);
  }

  return value;
}

function toSupabaseError(err: unknown): SupabaseErrorLike {
  if (err && typeof err === "object") {
    const e = err as {
      message?: unknown;
      code?: unknown;
      details?: unknown;
      detail?: unknown;
      hint?: unknown;
    };
    const errorObj: SupabaseErrorLike = {
      message:
        typeof e.message === "string"
          ? e.message
          : err instanceof Error
            ? err.message
            : String(err),
    };
    if (typeof e.code === "string") {
      errorObj.code = e.code;
    }
    const details =
      typeof e.details === "string"
        ? e.details
        : typeof e.detail === "string"
          ? e.detail
          : undefined;
    if (details !== undefined) {
      errorObj.details = details;
    }
    if (typeof e.hint === "string") {
      errorObj.hint = e.hint;
    }
    return errorObj;
  }

  return { message: String(err) };
}

type QueryOperation = "select" | "insert" | "update" | "upsert" | "delete";

type QueryFilter =
  | { op: "eq" | "neq" | "gte" | "lte"; column: string; value: unknown }
  | { op: "ilike"; column: string; value: string }
  | { op: "in"; column: string; values: unknown[] }
  | { op: "is"; column: string; value: null | boolean };

interface OrderSpec {
  column: string;
  ascending: boolean;
}

class PostgresQueryBuilder<T extends Record<string, unknown> = Record<string, unknown>>
  implements SupabaseQueryBuilder<T>
{
  private operation: QueryOperation = "select";
  private selectColumns = "*";
  private returningColumns: string | null = null;
  private countMode: "exact" | "planned" | "estimated" | undefined;
  private headOnly = false;
  private payload: Record<string, unknown> | Array<Record<string, unknown>> | null =
    null;
  private onConflict: string | undefined;
  private ignoreDuplicates = false;
  private readonly filters: QueryFilter[] = [];
  private readonly orders: OrderSpec[] = [];
  private limitCount: number | null = null;
  private offsetCount: number | null = null;
  private executionPromise: Promise<SupabaseQueryResult<T[]>> | null = null;
  private pendingError: InvalidIdentifierError | null = null;

  constructor(
    private readonly queryable: PgQueryable,
    private readonly table: string
  ) {}

  select(
    columns?: string,
    options?: { count?: "exact" | "planned" | "estimated"; head?: boolean }
  ): SupabaseQueryBuilder<T> {
    if (this.operation === "select") {
      this.selectColumns = columns ?? "*";
      this.countMode = options?.count;
      this.headOnly = Boolean(options?.head);
    } else {
      this.returningColumns = columns ?? "*";
    }
    return this;
  }

  insert(
    values: Record<string, unknown> | Array<Record<string, unknown>>
  ): SupabaseQueryBuilder<T> {
    this.operation = "insert";
    this.payload = values;
    return this;
  }

  update(values: Record<string, unknown>): SupabaseQueryBuilder<T> {
    this.operation = "update";
    this.payload = values;
    return this;
  }

  upsert(
    values: Record<string, unknown> | Array<Record<string, unknown>>,
    options?: { onConflict?: string; ignoreDuplicates?: boolean }
  ): SupabaseQueryBuilder<T> {
    this.operation = "upsert";
    this.payload = values;
    this.onConflict = options?.onConflict;
    this.ignoreDuplicates = Boolean(options?.ignoreDuplicates);
    return this;
  }

  delete(): SupabaseQueryBuilder<T> {
    this.operation = "delete";
    return this;
  }

  eq(column: string, value: unknown): SupabaseQueryBuilder<T> {
    this.filters.push({ op: "eq", column, value });
    return this;
  }

  neq(column: string, value: unknown): SupabaseQueryBuilder<T> {
    this.filters.push({ op: "neq", column, value });
    return this;
  }

  in(column: string, values: unknown[]): SupabaseQueryBuilder<T> {
    this.filters.push({ op: "in", column, values });
    return this;
  }

  is(column: string, value: unknown): SupabaseQueryBuilder<T> {
    if (value !== null && typeof value !== "boolean") {
      this.pendingError = new InvalidIdentifierError(
        `Invalid .is() value for column ${JSON.stringify(column)}: expected null or boolean`
      );
      return this;
    }
    this.filters.push({ op: "is", column, value });
    return this;
  }

  ilike(column: string, value: string): SupabaseQueryBuilder<T> {
    this.filters.push({ op: "ilike", column, value });
    return this;
  }

  gte(column: string, value: unknown): SupabaseQueryBuilder<T> {
    this.filters.push({ op: "gte", column, value });
    return this;
  }

  lte(column: string, value: unknown): SupabaseQueryBuilder<T> {
    this.filters.push({ op: "lte", column, value });
    return this;
  }

  order(
    column: string,
    options?: { ascending?: boolean }
  ): SupabaseQueryBuilder<T> {
    this.orders.push({
      column,
      ascending: options?.ascending ?? true,
    });
    return this;
  }

  limit(count: number): SupabaseQueryBuilder<T> {
    if (!Number.isFinite(count)) {
      this.pendingError = new InvalidIdentifierError(
        `Invalid limit value: ${String(count)}`
      );
      return this;
    }
    this.limitCount = Math.max(0, Math.floor(count));
    return this;
  }

  range(from: number, to: number): SupabaseQueryBuilder<T> {
    if (!Number.isFinite(from) || !Number.isFinite(to)) {
      this.pendingError = new InvalidIdentifierError(
        `Invalid range values: ${String(from)}, ${String(to)}`
      );
      return this;
    }
    const start = Math.max(0, Math.floor(from));
    const end = Math.floor(to);
    this.offsetCount = start;
    this.limitCount = end < start ? 0 : end - start + 1;
    return this;
  }

  private buildWhereClause(params: unknown[]): string {
    if (this.filters.length === 0) {
      return "";
    }

    const clauses: string[] = [];
    for (const filter of this.filters) {
      const colSql = assertSafeIdentifier(filter.column, "column");
      if (filter.op === "eq") {
        params.push(serializeParamValue(this.table, filter.column, filter.value));
        clauses.push(`${colSql} = $${params.length}`);
      } else if (filter.op === "neq") {
        params.push(serializeParamValue(this.table, filter.column, filter.value));
        clauses.push(`${colSql} <> $${params.length}`);
      } else if (filter.op === "gte") {
        params.push(serializeParamValue(this.table, filter.column, filter.value));
        clauses.push(`${colSql} >= $${params.length}`);
      } else if (filter.op === "lte") {
        params.push(serializeParamValue(this.table, filter.column, filter.value));
        clauses.push(`${colSql} <= $${params.length}`);
      } else if (filter.op === "ilike") {
        params.push(filter.value);
        clauses.push(`${colSql} ILIKE $${params.length} ESCAPE '\\'`);
      } else if (filter.op === "is") {
        if (filter.value === null) {
          clauses.push(`${colSql} IS NULL`);
        } else {
          clauses.push(`${colSql} IS ${filter.value ? "TRUE" : "FALSE"}`);
        }
      } else if (filter.op === "in") {
        if (filter.values.length === 0) {
          clauses.push("FALSE");
        } else {
          const placeholders: string[] = [];
          for (const val of filter.values) {
            params.push(serializeParamValue(this.table, filter.column, val));
            placeholders.push(`$${params.length}`);
          }
          clauses.push(`${colSql} IN (${placeholders.join(", ")})`);
        }
      }
    }

    return ` WHERE ${clauses.join(" AND ")}`;
  }

  private buildOrderClause(): string {
    if (this.orders.length === 0) {
      return "";
    }
    const parts = this.orders.map((ord) => {
      const colSql = assertSafeIdentifier(ord.column, "order column");
      return `${colSql} ${ord.ascending ? "ASC" : "DESC"}`;
    });
    return ` ORDER BY ${parts.join(", ")}`;
  }

  private buildPaginationClause(params: unknown[]): string {
    let sql = "";
    if (this.limitCount !== null) {
      params.push(this.limitCount);
      sql += ` LIMIT $${params.length}`;
    }
    if (this.offsetCount !== null) {
      params.push(this.offsetCount);
      sql += ` OFFSET $${params.length}`;
    }
    return sql;
  }

  private buildReturningClause(): string {
    if (this.returningColumns === null) {
      return "";
    }
    const colsSql = parseColumnList(this.returningColumns, true, "returning column");
    return ` RETURNING ${colsSql}`;
  }

  private normalizeRowArray(): Array<Record<string, unknown>> {
    if (!this.payload) return [];
    return Array.isArray(this.payload) ? this.payload : [this.payload];
  }

  private buildInsertOrUpsertSql(
    tableSql: string,
    isUpsert: boolean
  ): { sql: string; params: unknown[] } | null {
    const rows = this.normalizeRowArray();
    if (rows.length === 0) {
      return null;
    }

    const colSet = new Set<string>();
    const columns: string[] = [];
    for (const row of rows) {
      for (const [key, val] of Object.entries(row)) {
        if (val === undefined) continue;
        if (!colSet.has(key)) {
          assertSafeIdentifier(key, "column");
          colSet.add(key);
          columns.push(key);
        }
      }
    }

    const params: unknown[] = [];
    let sql: string;

    if (columns.length === 0) {
      if (isUpsert) {
        throw new InvalidIdentifierError(
          "Upsert payload must include at least one defined column"
        );
      }
      sql = `INSERT INTO ${tableSql} DEFAULT VALUES`;
    } else {
      const colSqlList = columns.map((col) => assertSafeIdentifier(col, "column"));
      const tuples: string[] = [];
      for (const row of rows) {
        const valuesSql: string[] = [];
        for (const col of columns) {
          if (row[col] === undefined) {
            valuesSql.push("DEFAULT");
          } else {
            params.push(serializeParamValue(this.table, col, row[col]));
            valuesSql.push(`$${params.length}`);
          }
        }
        tuples.push(`(${valuesSql.join(", ")})`);
      }
      sql = `INSERT INTO ${tableSql} (${colSqlList.join(", ")}) VALUES ${tuples.join(", ")}`;
    }

    if (isUpsert) {
      const conflictCols = parseConflictColumns(this.onConflict);
      const conflictSql = conflictCols
        .map((col) => assertSafeIdentifier(col, "onConflict column"))
        .join(", ");
      const conflictSet = new Set(conflictCols);
      const updateCols = columns.filter((col) => !conflictSet.has(col));

      if (this.ignoreDuplicates || updateCols.length === 0) {
        sql += ` ON CONFLICT (${conflictSql}) DO NOTHING`;
      } else {
        const setClauses = updateCols.map((col) => {
          const quoted = assertSafeIdentifier(col, "column");
          return `${quoted} = EXCLUDED.${quoted}`;
        });
        sql += ` ON CONFLICT (${conflictSql}) DO UPDATE SET ${setClauses.join(", ")}`;
      }
    }

    sql += this.buildReturningClause();
    return { sql, params };
  }

  private async runQuery(): Promise<SupabaseQueryResult<T[]>> {
    if (this.pendingError) {
      return { data: null, error: toSupabaseError(this.pendingError) };
    }

    try {
      const tableSql = assertSafeIdentifier(this.table, "table");

      if (this.operation === "select") {
        const countParams: unknown[] = [];
        const countWhereSql = this.buildWhereClause(countParams);

        if (this.headOnly) {
          const countSql = `SELECT COUNT(*)::int AS cnt FROM ${tableSql}${countWhereSql}`;
          const countResult = await this.queryable.query<{ cnt?: number | string }>(
            countSql,
            countParams
          );
          const count = Number(countResult.rows[0]?.cnt ?? 0);
          return { data: null, count, error: null };
        }

        const selectColsSql = parseColumnList(
          this.selectColumns,
          true,
          "select column"
        );
        const dataParams: unknown[] = [];
        const whereSql = this.buildWhereClause(dataParams);
        const orderSql = this.buildOrderClause();
        const paginationSql = this.buildPaginationClause(dataParams);
        const dataSql = `SELECT ${selectColsSql} FROM ${tableSql}${whereSql}${orderSql}${paginationSql}`;

        if (this.countMode) {
          const countSql = `SELECT COUNT(*)::int AS cnt FROM ${tableSql}${countWhereSql}`;
          const [dataResult, countResult] = await Promise.all([
            this.queryable.query<T>(dataSql, dataParams),
            this.queryable.query<{ cnt?: number | string }>(countSql, countParams),
          ]);
          const count = Number(countResult.rows[0]?.cnt ?? 0);
          return { data: dataResult.rows, count, error: null };
        }

        const dataResult = await this.queryable.query<T>(dataSql, dataParams);
        return { data: dataResult.rows, error: null };
      }

      if (this.operation === "insert" || this.operation === "upsert") {
        const built = this.buildInsertOrUpsertSql(
          tableSql,
          this.operation === "upsert"
        );
        if (!built) {
          return {
            data: this.returningColumns !== null ? [] : null,
            error: null,
          };
        }
        const res = await this.queryable.query<T>(built.sql, built.params);
        return {
          data: this.returningColumns !== null ? res.rows : null,
          error: null,
        };
      }

      if (this.operation === "update") {
        const rawObj =
          this.payload && !Array.isArray(this.payload) ? this.payload : {};
        const entries = Object.entries(rawObj).filter(
          ([, value]) => value !== undefined
        );
        if (entries.length === 0) {
          return {
            data: this.returningColumns !== null ? [] : null,
            error: null,
          };
        }

        const params: unknown[] = [];
        const setClauses = entries.map(([col, val]) => {
          const colSql = assertSafeIdentifier(col, "column");
          params.push(serializeParamValue(this.table, col, val));
          return `${colSql} = $${params.length}`;
        });
        const whereSql = this.buildWhereClause(params);
        const returningSql = this.buildReturningClause();
        const sql = `UPDATE ${tableSql} SET ${setClauses.join(", ")}${whereSql}${returningSql}`;
        const res = await this.queryable.query<T>(sql, params);
        return {
          data: this.returningColumns !== null ? res.rows : null,
          error: null,
        };
      }

      // delete
      const params: unknown[] = [];
      const whereSql = this.buildWhereClause(params);
      const returningSql = this.buildReturningClause();
      const sql = `DELETE FROM ${tableSql}${whereSql}${returningSql}`;
      const res = await this.queryable.query<T>(sql, params);
      return {
        data: this.returningColumns !== null ? res.rows : null,
        error: null,
      };
    } catch (err) {
      return { data: null, error: toSupabaseError(err) };
    }
  }

  private executeArray(): Promise<SupabaseQueryResult<T[]>> {
    if (!this.executionPromise) {
      this.executionPromise = this.runQuery();
    }
    return this.executionPromise;
  }

  then<TResult1 = SupabaseQueryResult<T[]>, TResult2 = never>(
    onfulfilled?:
      | ((value: SupabaseQueryResult<T[]>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.executeArray().then(onfulfilled, onrejected);
  }

  async single(): Promise<SupabaseQueryResult<T>> {
    const res = await this.executeArray();
    if (res.error) {
      return {
        data: null,
        error: res.error,
        ...(res.count !== undefined ? { count: res.count } : {}),
      };
    }
    const rows = res.data ?? [];
    if (rows.length !== 1) {
      return {
        data: null,
        error: {
          code: "PGRST116",
          message: "JSON object requested, multiple (or no) rows returned",
          details: `The result contains ${rows.length} rows`,
        },
        ...(res.count !== undefined ? { count: res.count } : {}),
      };
    }
    return {
      data: rows[0],
      error: null,
      ...(res.count !== undefined ? { count: res.count } : {}),
    };
  }

  async maybeSingle(): Promise<SupabaseQueryResult<T>> {
    const res = await this.executeArray();
    if (res.error) {
      return {
        data: null,
        error: res.error,
        ...(res.count !== undefined ? { count: res.count } : {}),
      };
    }
    const rows = res.data ?? [];
    if (rows.length === 0) {
      return {
        data: null,
        error: null,
        ...(res.count !== undefined ? { count: res.count } : {}),
      };
    }
    if (rows.length > 1) {
      return {
        data: null,
        error: {
          code: "PGRST116",
          message: "JSON object requested, multiple (or no) rows returned",
          details: `The result contains ${rows.length} rows`,
        },
        ...(res.count !== undefined ? { count: res.count } : {}),
      };
    }
    return {
      data: rows[0],
      error: null,
      ...(res.count !== undefined ? { count: res.count } : {}),
    };
  }
}

export class PostgresQueryClient implements SupabaseLikeClient {
  constructor(private readonly queryable: PgQueryable) {}

  from(table: string): SupabaseQueryBuilder<Record<string, unknown>> {
    return new PostgresQueryBuilder<Record<string, unknown>>(
      this.queryable,
      table
    );
  }
}

export function createPostgresQueryClient(
  queryable: PgQueryable
): SupabaseLikeClient {
  return new PostgresQueryClient(queryable);
}

const lazyPoolQueryable: PgQueryable = {
  query(text, values) {
    return getPgPool().query(text, values);
  },
};

const defaultPostgresQueryClient = new PostgresQueryClient(lazyPoolQueryable);

export function getPostgresQueryClient(): SupabaseLikeClient {
  return defaultPostgresQueryClient;
}
