import { afterEach, describe, expect, it, vi } from "vitest";
import { getAnnouncementRepository } from "@/lib/announcements/provider";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import {
  getActiveRepositoryMode,
  getDataRepository,
} from "@/lib/data/provider";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import { loadSnapshotFromSupabase } from "@/lib/data/supabase-snapshot";
import { getFeeRepository } from "@/lib/fees/provider";
import { getIdpRepository } from "@/lib/idp/provider";
import { getNotificationRepository } from "@/lib/notifications/provider";
import {
  createPostgresQueryClient,
  type PgQueryable,
} from "@/lib/postgres/query-client";
import { getTalentRepository } from "@/lib/talent/provider";
import type { SessionUser } from "@/types/domain";

const ORIGINAL_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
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

afterEach(() => {
  restoreEnv();
});

describe("7 repository providers 3-mode routing", () => {
  it("routes all 7 providers across sandbox -> supabase -> postgres", () => {
    delete process.env.DATABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    expect(getActiveRepositoryMode()).toBe("sandbox");
    expect(getDataRepository().mode).toBe("sandbox");
    expect(getAnnouncementRepository().mode).toBe("sandbox");
    expect(getAssessmentRepository().mode).toBe("sandbox");
    expect(getFeeRepository().mode).toBe("sandbox");
    expect(getIdpRepository().mode).toBe("sandbox");
    expect(getNotificationRepository().mode).toBe("sandbox");
    expect(getTalentRepository().mode).toBe("sandbox");

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";

    expect(getActiveRepositoryMode()).toBe("supabase");
    expect(getDataRepository().mode).toBe("supabase");
    expect(getAnnouncementRepository().mode).toBe("supabase");
    expect(getAssessmentRepository().mode).toBe("supabase");
    expect(getFeeRepository().mode).toBe("supabase");
    expect(getIdpRepository().mode).toBe("supabase");
    expect(getNotificationRepository().mode).toBe("supabase");
    expect(getTalentRepository().mode).toBe("supabase");

    process.env.DATABASE_URL = "postgres://edp:pass@127.0.0.1:5432/edp";

    expect(getActiveRepositoryMode()).toBe("postgres");
    expect(getDataRepository().mode).toBe("postgres");
    expect(getAnnouncementRepository().mode).toBe("postgres");
    expect(getAssessmentRepository().mode).toBe("postgres");
    expect(getFeeRepository().mode).toBe("postgres");
    expect(getIdpRepository().mode).toBe("postgres");
    expect(getNotificationRepository().mode).toBe("postgres");
    expect(getTalentRepository().mode).toBe("postgres");
  });
});

describe("loadSnapshotFromSupabase flat user_roles + roles join via PostgresQueryClient", () => {
  it("maps role_id -> code cleanly without nested roles(code) syntax", async () => {
    const query = vi.fn(
      async (
        sql: string,
        _values?: unknown[]
      ): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }> => {
        if (sql.includes('FROM "users"')) {
          return {
            rows: [
              {
                id: "u-1",
                email: "asst@dgl.vn",
                full_name: "Trợ lý 1",
                is_active: true,
                must_change_password: false,
                created_at: "2026-01-01T00:00:00.000Z",
              },
            ],
            rowCount: 1,
          };
        }
        if (sql.includes('FROM "user_roles"')) {
          return {
            rows: [
              {
                user_id: "u-1",
                role_id: "r-asst",
                scope_team_id: "team-t1",
              },
            ],
            rowCount: 1,
          };
        }
        if (sql.includes('FROM "roles"')) {
          return {
            rows: [
              { id: "r-asst", code: "caddy_assistant" },
              { id: "r-gom", code: "gom" },
            ],
            rowCount: 2,
          };
        }
        return { rows: [], rowCount: 0 };
      }
    );

    const client = createPostgresQueryClient({
      query: query as unknown as PgQueryable["query"],
    });

    const snapshot = await loadSnapshotFromSupabase(client, { users: true });

    expect(snapshot.users).toHaveLength(1);
    expect(snapshot.users[0]?.roles).toEqual(["caddy_assistant"]);
    expect(snapshot.users[0]?.scopedTeamIds).toEqual(["team-t1"]);
    expect(snapshot.assistantUserIds).toEqual(["u-1"]);

    // Verify no query used PostgREST nested join syntax
    for (const [sql] of query.mock.calls) {
      expect(sql).not.toContain("roles(code)");
    }
  });
});

describe("SupabaseDataRepository hasDbTriggers option", () => {
  const GOM_ACTOR: SessionUser = {
    id: "usr-gom",
    email: "gom@edpcaddie.vn",
    fullName: "GOM",
    roles: ["gom"],
    primaryRole: "gom",
    scopedTeamIds: [],
    employeeId: "emp-gom",
    mode: "postgres",
  };

  function createFakePostgresForCreateEmployee() {
    const insertedTables: string[] = [];
    const query = vi.fn(
      async (
        sql: string
      ): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }> => {
        if (sql.startsWith("INSERT INTO ")) {
          const m = sql.match(/^INSERT INTO "([^"]+)"/);
          if (m?.[1]) insertedTables.push(m[1]);
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('FROM "departments"')) {
          return {
            rows: [{ id: "dept-1", code: "CD", name: "Caddie" }],
            rowCount: 1,
          };
        }
        if (sql.includes('FROM "teams"')) {
          return {
            rows: [
              {
                id: "team-1",
                department_id: "dept-1",
                code: "T1",
                name: "Tổ 1",
                team_type: "caddie_squad",
              },
            ],
            rowCount: 1,
          };
        }
        if (sql.includes('FROM "positions"')) {
          return {
            rows: [
              {
                id: "pos-1",
                code: "CADDIE",
                name: "Caddie",
                track: "specialist",
                level_order: 1,
                is_key_succession_role: false,
                is_in_career_path: true,
              },
            ],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 0 };
      }
    );

    const client = createPostgresQueryClient({
      query: query as unknown as PgQueryable["query"],
    });
    return { client, insertedTables };
  }

  it("skips trigger-managed employee_history inserts when hasDbTriggers=true", async () => {
    const { client, insertedTables } = createFakePostgresForCreateEmployee();
    const repo = new SupabaseDataRepository(
      () => Promise.resolve(client),
      { hasDbTriggers: true, mode: "postgres" }
    );

    await repo.createEmployeeForUser(GOM_ACTOR, {
      employeeCode: "CD901",
      cdCode: "CD901",
      fullName: "Nguyễn Văn A",
      hireDate: "2026-01-15",
      teamId: "team-1",
      positionId: "pos-1",
      contractType: "full_time",
      caddieGrade: "B",
      employmentStatus: "active",
    });

    expect(insertedTables).toContain("employees");
    expect(insertedTables).not.toContain("employee_history");
  });

  it("keeps manual employee_history inserts by default for customClientFactory unit tests", async () => {
    const { client, insertedTables } = createFakePostgresForCreateEmployee();
    const repo = new SupabaseDataRepository(() => Promise.resolve(client));

    await repo.createEmployeeForUser(GOM_ACTOR, {
      employeeCode: "CD902",
      cdCode: "CD902",
      fullName: "Nguyễn Văn B",
      hireDate: "2026-01-15",
      teamId: "team-1",
      positionId: "pos-1",
      contractType: "full_time",
      caddieGrade: "B",
      employmentStatus: "active",
    });

    expect(insertedTables).toContain("employees");
    expect(insertedTables).toContain("employee_history");
  });
});
