import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  employeeToRow,
  privateDetailsToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { updateRowById } from "@/lib/data/supabase-snapshot";
import { getTodayIsoVietnam } from "@/lib/fees/period";
import { feeEntryToRow } from "@/lib/fees/supabase-mappers";
import { SupabaseFeeRepository } from "@/lib/fees/supabase-repository";
import {
  detectAvatarImageSignature,
  extractAvatarStoragePath,
} from "@/lib/hr/ops-insights";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { SessionUser } from "@/types/domain";

class SilentZeroRowUpdateFakeBuilder implements SupabaseQueryBuilder<SqlRow> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: SqlRow | SqlRow[] | null = null;
  private filters: Array<(row: SqlRow) => boolean> = [];

  constructor(
    private readonly store: Map<string, SqlRow[]>,
    private readonly table: string,
    private readonly blockUpdatesOnTable?: string
  ) {}

  private getRows(): SqlRow[] {
    if (!this.store.has(this.table)) this.store.set(this.table, []);
    return this.store.get(this.table) as SqlRow[];
  }

  select(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }
  insert(values: SqlRow | SqlRow[]): SupabaseQueryBuilder<SqlRow> {
    this.op = "insert";
    this.payload = values;
    return this;
  }
  update(values: SqlRow): SupabaseQueryBuilder<SqlRow> {
    this.op = "update";
    this.payload = values;
    return this;
  }
  upsert(values: SqlRow | SqlRow[]): SupabaseQueryBuilder<SqlRow> {
    this.op = "upsert";
    this.payload = values;
    return this;
  }
  delete(): SupabaseQueryBuilder<SqlRow> {
    this.op = "delete";
    return this;
  }
  eq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  neq(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => row[column] !== value);
    return this;
  }
  in(column: string, values: unknown[]): SupabaseQueryBuilder<SqlRow> {
    const set = new Set(values);
    this.filters.push((row) => set.has(row[column]));
    return this;
  }
  is(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => (row[column] ?? null) === value);
    return this;
  }
  gte(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => String(row[column] ?? "") >= String(value));
    return this;
  }
  lte(column: string, value: unknown): SupabaseQueryBuilder<SqlRow> {
    this.filters.push((row) => String(row[column] ?? "") <= String(value));
    return this;
  }
  order(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }
  limit(): SupabaseQueryBuilder<SqlRow> {
    return this;
  }

  private execute(): SupabaseQueryResult<SqlRow[]> {
    const rows = this.getRows();
    if (this.op === "insert") {
      const list = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const cloned = list.map((r) => structuredClone(r));
      rows.push(...cloned);
      return { data: cloned, error: null };
    }
    if (this.op === "update") {
      if (this.blockUpdatesOnTable && this.table === this.blockUpdatesOnTable) {
        // Simulate Postgres RLS USING predicate rejecting update silently (0 rows, error = null)
        return { data: [], error: null };
      }
      const patch = (this.payload as SqlRow) ?? {};
      const updated: SqlRow[] = [];
      for (let i = 0; i < rows.length; i += 1) {
        if (this.filters.every((fn) => fn(rows[i]))) {
          rows[i] = { ...rows[i], ...structuredClone(patch) };
          updated.push(structuredClone(rows[i]));
        }
      }
      return { data: updated, error: null };
    }
    const matched = rows.filter((row) => this.filters.every((fn) => fn(row)));
    return { data: matched.map((r) => structuredClone(r)), error: null };
  }

  then<TResult1 = SupabaseQueryResult<SqlRow[]>, TResult2 = never>(
    onfulfilled?:
      | ((value: SupabaseQueryResult<SqlRow[]>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }

  single(): PromiseLike<SupabaseQueryResult<SqlRow>> {
    const res = this.execute();
    const first = res.data?.[0] ?? null;
    return Promise.resolve({
      data: first,
      error: first ? null : { message: "No rows found" },
    });
  }

  maybeSingle(): PromiseLike<SupabaseQueryResult<SqlRow>> {
    const res = this.execute();
    return Promise.resolve({
      data: res.data?.[0] ?? null,
      error: null,
    });
  }
}

describe("P0 Security & Integrity Fixes", () => {
  it("C2: updateRowById throws FORBIDDEN on silent 0-row RLS UPDATE and prevents fake fee void audit logs", async () => {
    const seed = generateSandboxDatabase();
    const cd1 = seed.employees.find((e) => e.cdCode === "01")!;
    const today = getTodayIsoVietnam();
    const caddieUser: SessionUser = {
      id: "usr-cd-01-p0",
      email: "cd01@dgl.vn",
      fullName: cd1.fullName,
      roles: ["caddy_employee"],
      primaryRole: "caddy_employee",
      scopedTeamIds: cd1.teamId ? [cd1.teamId] : [],
      employeeId: cd1.id,
      cdCode: cd1.cdCode,
      mode: "supabase",
    };

    const tables = new Map<string, SqlRow[]>();
    tables.set(
      "teams",
      seed.teams.map((t) => ({
        id: t.id,
        department_id: t.departmentId,
        code: t.code,
        name: t.name,
        team_type: t.teamType,
        lead_employee_id: t.leadEmployeeId,
      }))
    );
    tables.set("employees", seed.employees.map(employeeToRow));
    tables.set(
      "employee_private_details",
      seed.privateDetails.map(privateDetailsToRow)
    );
    tables.set("fee_periods", []);
    tables.set("audit_logs", []);
    tables.set("notifications", []);

    const entryId = "fee-entry-p0-rls-block";
    const nowIso = new Date().toISOString();
    tables.set("fee_entries", [
      feeEntryToRow({
        id: entryId,
        employeeId: cd1.id,
        cdCodeSnapshot: cd1.cdCode,
        feeDate: today,
        feeCategory: "daily",
        holes: 18,
        feeValue: 1,
        note: null,
        recordedBy: caddieUser.id,
        recordedByName: caddieUser.fullName,
        recordedByRole: "caddy_employee",
        isVoided: false,
        voidReason: null,
        voidedBy: null,
        voidedAt: null,
        clientRequestId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      }),
    ]);

    const blockedClient: SupabaseLikeClient = {
      from(table: string) {
        return new SilentZeroRowUpdateFakeBuilder(tables, table, "fee_entries");
      },
    };

    // Direct updateRowById check
    await expect(
      updateRowById(blockedClient, "fee_entries", entryId, { is_voided: true })
    ).rejects.toThrow(/FORBIDDEN/);

    // Full SupabaseFeeRepository.voidFeeEntryForUser must abort before audit_logs & notifications
    const repo = new SupabaseFeeRepository(async () => blockedClient);
    await expect(
      repo.voidFeeEntryForUser(caddieUser, {
        entryId,
        reason: "Ký nhầm lượt ca sáng",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    expect(tables.get("audit_logs")).toHaveLength(0);
    expect(tables.get("notifications")).toHaveLength(0);
    expect(tables.get("fee_entries")?.[0]?.is_voided).toBe(false);
  });

  it("C1: detectAvatarImageSignature verifies real JPEG/PNG/WebP magic bytes and rejects spoofed HTML/SVG", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const spoofedSvg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    );

    expect(detectAvatarImageSignature(jpeg)).toEqual({
      ok: true,
      mime: "image/jpeg",
      ext: "jpg",
    });
    expect(detectAvatarImageSignature(png)).toEqual({
      ok: true,
      mime: "image/png",
      ext: "png",
    });
    expect(detectAvatarImageSignature(webp)).toEqual({
      ok: true,
      mime: "image/webp",
      ext: "webp",
    });
    expect(detectAvatarImageSignature(spoofedSvg).ok).toBe(false);
    expect(detectAvatarImageSignature(new Uint8Array([0xff, 0xd8])).ok).toBe(false);
  });

  it("C1: extractAvatarStoragePath enforces origin, employeeId folder prefix, and rejects traversal/data URIs", () => {
    const supabaseOrigin = "https://kksscrjcujyuhkcjjosb.supabase.co";
    expect(
      extractAvatarStoragePath(
        `${supabaseOrigin}/storage/v1/object/public/employee-avatars/emp-123/1735100000.jpg`,
        { expectedOrigin: supabaseOrigin, expectedEmployeeId: "emp-123" }
      )
    ).toBe("emp-123/1735100000.jpg");

    // Cross-employee deletion attempt must be rejected
    expect(
      extractAvatarStoragePath(
        `${supabaseOrigin}/storage/v1/object/public/employee-avatars/emp-victim/1735100000.jpg`,
        { expectedOrigin: supabaseOrigin, expectedEmployeeId: "emp-123" }
      )
    ).toBeNull();

    // Foreign origin must be rejected
    expect(
      extractAvatarStoragePath(
        "https://evil.example.com/storage/v1/object/public/employee-avatars/emp-123/1735100000.jpg",
        { expectedOrigin: supabaseOrigin, expectedEmployeeId: "emp-123" }
      )
    ).toBeNull();

    expect(extractAvatarStoragePath("data:image/png;base64,abc")).toBeNull();
    expect(
      extractAvatarStoragePath(
        `${supabaseOrigin}/storage/v1/object/public/employee-avatars/../secret.txt`
      )
    ).toBeNull();
    expect(extractAvatarStoragePath(null)).toBeNull();
  });

  it("Migration 0028 includes all P0 RLS, constraint, trigger, and index hardening clauses", () => {
    const sqlPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "0028_p0_security_rls_and_integrity.sql"
    );
    const sql = fs.readFileSync(sqlPath, "utf8");

    expect(sql).toContain("CREATE OR REPLACE FUNCTION app.is_active_user()");
    expect(sql).toContain('DROP POLICY IF EXISTS "Authenticated manage employee avatars" ON storage.objects');
    expect(sql).toContain("CHECK (fee_value = ROUND(holes::numeric / 18.0, 2))");
    expect(sql).toContain("trg_penalty_records_protect_immutable");
    expect(sql).toContain("trg_attendance_marks_protect_immutable");
    expect(sql).toContain("CREATE POLICY assign_manage_delete ON public.assessment_assignments");
    expect(sql).toContain("UNIQUE NULLS NOT DISTINCT (employee_id, cycle_id)");
    expect(sql).toContain("idx_audit_logs_action_created");
  });
});
