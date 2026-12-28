import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getActiveBackendMode,
  getPostgresConfig,
  isPostgresConfigured,
} from "@/lib/postgres/config";
import {
  parsePgDate,
  parsePgInt8,
  parsePgNumeric,
  parsePgTimestamp,
} from "@/lib/postgres/pool";
import {
  createPostgresQueryClient,
  type PgQueryable,
} from "@/lib/postgres/query-client";

const ORIGINAL_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
  PG_POOL_MAX: process.env.PG_POOL_MAX,
  PG_IDLE_TIMEOUT_MS: process.env.PG_IDLE_TIMEOUT_MS,
  PG_CONNECTION_TIMEOUT_MS: process.env.PG_CONNECTION_TIMEOUT_MS,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
};

function restoreEnv() {
  for (const [key, val] of Object.entries(ORIGINAL_ENV)) {
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
}

function createMockQueryable() {
  const query = vi.fn(
    async (
      _text: string,
      _values?: unknown[]
    ): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }> => ({
      rows: [],
      rowCount: 0,
    })
  );
  return { query: query as unknown as PgQueryable["query"] & typeof query };
}

afterEach(() => {
  restoreEnv();
});

describe("postgres config", () => {
  it("reports defaults and parses env overrides safely", () => {
    delete process.env.DATABASE_URL;
    delete process.env.PG_POOL_MAX;
    delete process.env.PG_IDLE_TIMEOUT_MS;
    delete process.env.PG_CONNECTION_TIMEOUT_MS;

    expect(isPostgresConfigured()).toBe(false);
    expect(getPostgresConfig()).toEqual({
      connectionString: "",
      max: 8,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    process.env.DATABASE_URL = "  postgres://edp:secret@127.0.0.1:5432/edp  ";
    process.env.PG_POOL_MAX = "12";
    process.env.PG_IDLE_TIMEOUT_MS = "invalid";
    process.env.PG_CONNECTION_TIMEOUT_MS = "-5";

    expect(isPostgresConfigured()).toBe(true);
    expect(getPostgresConfig()).toEqual({
      connectionString: "postgres://edp:secret@127.0.0.1:5432/edp",
      max: 12,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  });

  it("prioritizes postgres > supabase > sandbox", () => {
    delete process.env.DATABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    expect(getActiveBackendMode()).toBe("sandbox");

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    expect(getActiveBackendMode()).toBe("supabase");

    process.env.DATABASE_URL = "postgres://127.0.0.1:5432/edp";
    expect(getActiveBackendMode()).toBe("postgres");
  });
});

describe("postgres type parsers", () => {
  it("preserves DATE as YYYY-MM-DD string", () => {
    expect(parsePgDate("2026-12-28")).toBe("2026-12-28");
  });

  it("normalizes TIMESTAMPTZ and TIMESTAMP to ISO UTC strings", () => {
    expect(parsePgTimestamp("2026-12-28 05:30:00+00")).toBe(
      "2026-12-28T05:30:00.000Z"
    );
    expect(parsePgTimestamp("2026-12-28 12:30:00+07")).toBe(
      "2026-12-28T05:30:00.000Z"
    );
    expect(parsePgTimestamp("2026-12-28 05:30:00.250+00")).toBe(
      "2026-12-28T05:30:00.250Z"
    );
    expect(parsePgTimestamp("2026-12-28 05:30:00")).toBe(
      "2026-12-28T05:30:00.000Z"
    );
    expect(parsePgTimestamp("2026-12-28T05:30:00+0700")).toBe(
      "2026-12-27T22:30:00.000Z"
    );
  });

  it("parses INT8 safely and keeps unsafe integers as strings", () => {
    expect(parsePgInt8("42")).toBe(42);
    expect(parsePgInt8("0")).toBe(0);
    expect(parsePgInt8("9007199254740993")).toBe("9007199254740993");
  });

  it("parses NUMERIC to finite JS numbers", () => {
    expect(parsePgNumeric("4.25")).toBe(4.25);
    expect(parsePgNumeric("1.0")).toBe(1);
    expect(parsePgNumeric("0.50")).toBe(0.5);
  });
});

describe("PostgresQueryClient", () => {
  it("builds SELECT with filters, ordering, limit, and range", async () => {
    const db = createMockQueryable();
    db.query.mockResolvedValueOnce({
      rows: [{ id: "1", fee_date: "2026-12-28" }],
      rowCount: 1,
    });
    const client = createPostgresQueryClient(db);

    const res = await client
      .from("fee_entries")
      .select("id, fee_date, fee_value")
      .eq("is_voided", false)
      .neq("fee_category", "cancelled")
      .gte("fee_date", "2026-12-01")
      .lte("fee_date", "2026-12-31")
      .is("void_reason", null)
      .is("is_voided", false)
      .in("holes", [9, 18])
      .order("fee_date", { ascending: false })
      .order("id")
      .range?.(1000, 1999);

    expect(res?.error).toBeNull();
    expect(res?.data).toEqual([{ id: "1", fee_date: "2026-12-28" }]);
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query).toHaveBeenCalledWith(
      'SELECT "id", "fee_date", "fee_value" FROM "fee_entries" WHERE "is_voided" = $1 AND "fee_category" <> $2 AND "fee_date" >= $3 AND "fee_date" <= $4 AND "void_reason" IS NULL AND "is_voided" IS FALSE AND "holes" IN ($5, $6) ORDER BY "fee_date" DESC, "id" ASC LIMIT $7 OFFSET $8',
      [false, "cancelled", "2026-12-01", "2026-12-31", 9, 18, 1000, 1000]
    );
  });

  it("handles range(0, 999) and limit()", async () => {
    const db = createMockQueryable();
    const client = createPostgresQueryClient(db);

    await client.from("employees").select("*").range?.(0, 999);
    await client.from("employees").select("id").limit(5);

    expect(db.query).toHaveBeenNthCalledWith(
      1,
      'SELECT * FROM "employees" LIMIT $1 OFFSET $2',
      [1000, 0]
    );
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      'SELECT "id" FROM "employees" LIMIT $1',
      [5]
    );
  });

  it("turns empty .in() into FALSE instead of invalid SQL", async () => {
    const db = createMockQueryable();
    const client = createPostgresQueryClient(db);

    const res = await client
      .from("employees")
      .select("id")
      .in("id", []);

    expect(res).toEqual({ data: [], error: null });
    expect(db.query).toHaveBeenCalledWith(
      'SELECT "id" FROM "employees" WHERE FALSE',
      []
    );
  });

  it("supports head: true exact count queries (checkBdc)", async () => {
    const db = createMockQueryable();
    db.query.mockResolvedValueOnce({ rows: [{ cnt: 3 }], rowCount: 1 });
    const client = createPostgresQueryClient(db);

    const res = await client
      .from("fee_entries")
      .select("id", { count: "exact", head: true })
      .eq("fee_date", "2026-12-28")
      .eq("bdc_last4", "1234")
      .eq("is_voided", false);

    expect(res).toEqual({ data: null, count: 3, error: null });
    expect(db.query).toHaveBeenCalledWith(
      'SELECT COUNT(*)::int AS cnt FROM "fee_entries" WHERE "fee_date" = $1 AND "bdc_last4" = $2 AND "is_voided" = $3',
      ["2026-12-28", "1234", false]
    );
  });

  it("supports exact count alongside paginated data", async () => {
    const db = createMockQueryable();
    db.query.mockImplementation(async (sql) => {
      if (sql.includes("COUNT(*)")) {
        return { rows: [{ cnt: 204 }], rowCount: 1 };
      }
      return { rows: [{ id: "e1" }, { id: "e2" }], rowCount: 2 };
    });
    const client = createPostgresQueryClient(db);

    const res = await client
      .from("employees")
      .select("id", { count: "exact" })
      .order("employee_code")
      .range?.(0, 1);

    expect(res).toEqual({
      data: [{ id: "e1" }, { id: "e2" }],
      count: 204,
      error: null,
    });
    expect(db.query).toHaveBeenCalledWith(
      'SELECT "id" FROM "employees" ORDER BY "employee_code" ASC LIMIT $1 OFFSET $2',
      [2, 0]
    );
    expect(db.query).toHaveBeenCalledWith(
      'SELECT COUNT(*)::int AS cnt FROM "employees"',
      []
    );
  });

  it("supports insert (single, batch with DEFAULT, empty, with/without select)", async () => {
    const db = createMockQueryable();
    db.query
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: "a" }, { id: "b" }], rowCount: 2 });
    const client = createPostgresQueryClient(db);

    const emptyRes = await client.from("audit_logs").insert([]);
    expect(emptyRes).toEqual({ data: null, error: null });
    expect(db.query).not.toHaveBeenCalled();

    const noSelect = await client
      .from("audit_logs")
      .insert({ id: "log-1", action: "login" });
    expect(noSelect).toEqual({ data: null, error: null });
    expect(db.query).toHaveBeenNthCalledWith(
      1,
      'INSERT INTO "audit_logs" ("id", "action") VALUES ($1, $2)',
      ["log-1", "login"]
    );

    const batchRes = await client
      .from("audit_logs")
      .insert([
        { id: "a", action: "create", reason: "init" },
        { id: "b", action: "update" },
      ])
      .select("id");
    expect(batchRes).toEqual({ data: [{ id: "a" }, { id: "b" }], error: null });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      'INSERT INTO "audit_logs" ("id", "action", "reason") VALUES ($1, $2, $3), ($4, $5, DEFAULT) RETURNING "id"',
      ["a", "create", "init", "b", "update"]
    );
  });

  it("supports update with and without returning select", async () => {
    const db = createMockQueryable();
    db.query
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: "u1" }], rowCount: 1 });
    const client = createPostgresQueryClient(db);

    const res1 = await client
      .from("users")
      .update({ full_name: "New Name", ignored: undefined })
      .eq("id", "u1");
    expect(res1).toEqual({ data: null, error: null });
    expect(db.query).toHaveBeenNthCalledWith(
      1,
      'UPDATE "users" SET "full_name" = $1 WHERE "id" = $2',
      ["New Name", "u1"]
    );

    const res2 = await client
      .from("users")
      .update({ is_active: false })
      .eq("id", "u1")
      .select("id")
      .maybeSingle();
    expect(res2).toEqual({ data: { id: "u1" }, error: null });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      'UPDATE "users" SET "is_active" = $1 WHERE "id" = $2 RETURNING "id"',
      [false, "u1"]
    );
  });

  it("supports upsert with single/composite onConflict and ignoreDuplicates", async () => {
    const db = createMockQueryable();
    db.query.mockResolvedValue({ rows: [], rowCount: 1 });
    const client = createPostgresQueryClient(db);

    await client.from("fee_periods").upsert({
      id: "p1",
      period_code: "2026-12",
      status: "locked",
    });
    expect(db.query).toHaveBeenNthCalledWith(
      1,
      'INSERT INTO "fee_periods" ("id", "period_code", "status") VALUES ($1, $2, $3) ON CONFLICT ("id") DO UPDATE SET "period_code" = EXCLUDED."period_code", "status" = EXCLUDED."status"',
      ["p1", "2026-12", "locked"]
    );

    await client.from("potential_assessments").upsert(
      {
        id: "pa1",
        cycle_id: "c1",
        employee_id: "e1",
        potential_score: 4.5,
      },
      { onConflict: "cycle_id,employee_id" }
    );
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      'INSERT INTO "potential_assessments" ("id", "cycle_id", "employee_id", "potential_score") VALUES ($1, $2, $3, $4) ON CONFLICT ("cycle_id", "employee_id") DO UPDATE SET "id" = EXCLUDED."id", "potential_score" = EXCLUDED."potential_score"',
      ["pa1", "c1", "e1", 4.5]
    );

    await client.from("notifications").upsert(
      {
        id: "n1",
        user_id: "u1",
        dedupe_key: "k1",
      },
      { onConflict: "user_id,dedupe_key", ignoreDuplicates: true }
    );
    expect(db.query).toHaveBeenNthCalledWith(
      3,
      'INSERT INTO "notifications" ("id", "user_id", "dedupe_key") VALUES ($1, $2, $3) ON CONFLICT ("user_id", "dedupe_key") DO NOTHING',
      ["n1", "u1", "k1"]
    );

    await client.from("assessment_responses").upsert(
      {
        id: "r1",
        assignment_id: "a1",
        criteria_id: "cr1",
        responder_type: "manager",
        score: 4,
      },
      { onConflict: "assignment_id,criteria_id,responder_type" }
    );
    expect(db.query).toHaveBeenNthCalledWith(
      4,
      'INSERT INTO "assessment_responses" ("id", "assignment_id", "criteria_id", "responder_type", "score") VALUES ($1, $2, $3, $4, $5) ON CONFLICT ("assignment_id", "criteria_id", "responder_type") DO UPDATE SET "id" = EXCLUDED."id", "score" = EXCLUDED."score"',
      ["r1", "a1", "cr1", "manager", 4]
    );
  });

  it("supports delete with and without returning select", async () => {
    const db = createMockQueryable();
    db.query
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: "d1" }], rowCount: 1 });
    const client = createPostgresQueryClient(db);

    const r1 = await client.from("announcements").delete().eq("id", "d1");
    expect(r1).toEqual({ data: null, error: null });
    expect(db.query).toHaveBeenNthCalledWith(
      1,
      'DELETE FROM "announcements" WHERE "id" = $1',
      ["d1"]
    );

    const r2 = await client
      .from("announcements")
      .delete()
      .eq("id", "d1")
      .select("id");
    expect(r2).toEqual({ data: [{ id: "d1" }], error: null });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      'DELETE FROM "announcements" WHERE "id" = $1 RETURNING "id"',
      ["d1"]
    );
  });

  it("matches PostgREST single() and maybeSingle() semantics", async () => {
    const db = createMockQueryable();
    const client = createPostgresQueryClient(db);

    db.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    expect(await client.from("users").select("id").maybeSingle()).toEqual({
      data: null,
      error: null,
    });

    db.query.mockResolvedValueOnce({ rows: [{ id: "u1" }], rowCount: 1 });
    expect(await client.from("users").select("id").maybeSingle()).toEqual({
      data: { id: "u1" },
      error: null,
    });

    db.query.mockResolvedValueOnce({
      rows: [{ id: "u1" }, { id: "u2" }],
      rowCount: 2,
    });
    const multiMaybe = await client.from("users").select("id").maybeSingle();
    expect(multiMaybe.data).toBeNull();
    expect(multiMaybe.error?.code).toBe("PGRST116");

    db.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const zeroSingle = await client.from("users").select("id").single();
    expect(zeroSingle.data).toBeNull();
    expect(zeroSingle.error?.code).toBe("PGRST116");

    db.query.mockResolvedValueOnce({ rows: [{ id: "u1" }], rowCount: 1 });
    expect(await client.from("users").select("id").single()).toEqual({
      data: { id: "u1" },
      error: null,
    });

    db.query.mockResolvedValueOnce({
      rows: [{ id: "u1" }, { id: "u2" }],
      rowCount: 2,
    });
    const multiSingle = await client.from("users").select("id").single();
    expect(multiSingle.data).toBeNull();
    expect(multiSingle.error?.code).toBe("PGRST116");
  });

  it("distinguishes TEXT[] columns from JSONB columns accurately", async () => {
    const db = createMockQueryable();
    db.query.mockResolvedValue({ rows: [], rowCount: 1 });
    const client = createPostgresQueryClient(db);

    await client.from("employees").insert({
      id: "e1",
      personality_tags: ["vui vẻ", "cẩn thận"],
      certificates_summary: [],
      languages: [{ language: "EN", level: "B1" }],
    });
    expect(db.query).toHaveBeenNthCalledWith(
      1,
      'INSERT INTO "employees" ("id", "personality_tags", "certificates_summary", "languages") VALUES ($1, $2, $3, $4)',
      [
        "e1",
        ["vui vẻ", "cẩn thận"],
        "[]",
        JSON.stringify([{ language: "EN", level: "B1" }]),
      ]
    );

    await client.from("assessment_assignments").insert({
      id: "a1",
      unlocked_milestones: ["M1_ORIENTATION"],
      group_scores_json: [],
      milestone_history_json: [{ code: "M1_ORIENTATION" }],
    });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      'INSERT INTO "assessment_assignments" ("id", "unlocked_milestones", "group_scores_json", "milestone_history_json") VALUES ($1, $2, $3, $4)',
      [
        "a1",
        ["M1_ORIENTATION"],
        "[]",
        JSON.stringify([{ code: "M1_ORIENTATION" }]),
      ]
    );

    await client.from("profile_change_requests").insert({
      id: "req1",
      requested_fields: { phone: "0901234567" },
      previous_fields: { phone: "0900000000" },
    });
    expect(db.query).toHaveBeenNthCalledWith(
      3,
      'INSERT INTO "profile_change_requests" ("id", "requested_fields", "previous_fields") VALUES ($1, $2, $3)',
      [
        "req1",
        JSON.stringify({ phone: "0901234567" }),
        JSON.stringify({ phone: "0900000000" }),
      ]
    );

    await client.from("training_courses").insert({
      id: "tc1",
      target_audiences: ["caddy", "supervisor"],
      training_content_items: [{ code: "C1", label: "Intro" }],
    });
    expect(db.query).toHaveBeenNthCalledWith(
      4,
      'INSERT INTO "training_courses" ("id", "target_audiences", "training_content_items") VALUES ($1, $2, $3)',
      [
        "tc1",
        ["caddy", "supervisor"],
        JSON.stringify([{ code: "C1", label: "Intro" }]),
      ]
    );
  });

  it("blocks invalid or SQL-injection identifiers before calling query()", async () => {
    const db = createMockQueryable();
    const client = createPostgresQueryClient(db);

    const cases = [
      client.from("users; DROP TABLE users;--").select("*"),
      client.from("user_roles").select("scope_team_id, roles(code)"),
      client.from("users").select("id").eq("id = 1 OR 1=1--", "x"),
      client.from("users").select("id").order("id; DELETE FROM users"),
      client.from("users").insert({ "bad-col": 1 }),
      client
        .from("users")
        .upsert({ id: "1" }, { onConflict: "id); DROP TABLE users;--" }),
      client.from("users").select("id").is("is_active", "true"),
    ];

    for (const q of cases) {
      const res = await q;
      expect(res.data).toBeNull();
      expect(res.error?.code).toBe("42601");
    }
    expect(db.query).not.toHaveBeenCalled();
  });

  it("wraps DatabaseError cleanly without throwing", async () => {
    const db = createMockQueryable();
    const pgErr = Object.assign(new Error("duplicate key value"), {
      code: "23505",
      detail: 'Key (id)=(e1) already exists.',
      hint: "Use upsert instead.",
    });
    db.query.mockRejectedValueOnce(pgErr);
    const client = createPostgresQueryClient(db);

    const res = await client.from("employees").insert({ id: "e1" });
    expect(res).toEqual({
      data: null,
      error: {
        message: "duplicate key value",
        code: "23505",
        details: "Key (id)=(e1) already exists.",
        hint: "Use upsert instead.",
      },
    });
  });

  it("memoizes execution when awaited or .then() called multiple times", async () => {
    const db = createMockQueryable();
    db.query.mockResolvedValueOnce({ rows: [{ id: "1" }], rowCount: 1 });
    const client = createPostgresQueryClient(db);

    const q = client.from("employees").select("id");
    const [r1, r2] = await Promise.all([q, q]);
    expect(r1).toEqual(r2);
    expect(db.query).toHaveBeenCalledTimes(1);
  });
});
