import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import bcryptjs from "bcryptjs";
import { NextRequest } from "next/server";
import {
  hashPassword,
  isBcryptHash,
  normalizeBcryptHash,
  verifyPassword,
} from "@/lib/auth/password-hash";
import { verifyPostgresSessionTokenEdge } from "@/lib/auth/postgres-token-edge";
import {
  MAX_POSTGRES_SESSION_AGE_MS,
  POSTGRES_SESSION_COOKIE,
  resolvePostgresSessionUser,
  signPostgresSessionToken,
  verifyPostgresSessionToken,
} from "@/lib/auth/session";
import {
  DEFAULT_DEV_SESSION_SECRET,
  validateProductionAuthConfig,
} from "@/lib/auth/runtime-guard";
import { resetAllLoginRateLimits } from "@/lib/auth/login-rate-limit";
import * as pgQueryClientModule from "@/lib/postgres/query-client";
import * as dataProviderModule from "@/lib/data/provider";
import { createPostgresQueryClient } from "@/lib/postgres/query-client";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import {
  createSingleUserAccount,
  resetUserPasswordForAdmin,
} from "@/lib/data/account-admin-service";
import { middleware } from "@/middleware";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import {
  GET as refreshGet,
  POST as refreshPost,
} from "@/app/api/auth/refresh/route";
import { POST as changePasswordPost } from "@/app/api/auth/change-password/route";
import * as sessionModule from "@/lib/auth/session";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import type { SessionUser } from "@/types/domain";

const SECRET = "test-postgres-session-secret-32chars!";
const ADMIN_ACTOR: SessionUser = {
  id: "u-admin",
  email: "admin@dgl.vn",
  fullName: "System Admin",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: null,
  cdCode: null,
  mustChangePassword: false,
  mode: "postgres",
};

function makeTableClient(
  tables: Record<string, Array<Record<string, unknown>>>,
  opts?: {
    errorOnTable?: string;
    onUpdate?: (table: string, values: Record<string, unknown>, filters: Array<[string, unknown]>) => void;
    onInsert?: (table: string, values: unknown) => void;
    onDelete?: (table: string, filters: Array<[string, unknown]>) => void;
  }
): SupabaseLikeClient {
  return {
    from(table: string) {
      let op: "select" | "insert" | "update" | "delete" = "select";
      let payload: unknown = null;
      const filters: Array<{ op: string; col: string; val: unknown }> = [];

      const applyFilters = (rows: Array<Record<string, unknown>>) =>
        rows.filter((row) =>
          filters.every((f) => {
            const v = row[f.col];
            if (f.op === "eq") return v === f.val;
            if (f.op === "neq") return v !== f.val;
            if (f.op === "is") return f.val === null ? v == null : v === f.val;
            if (f.op === "in") return Array.isArray(f.val) && f.val.includes(v);
            if (f.op === "ilike") {
              const target = String(f.val ?? "").replace(/\\([%_\\])/g, "$1").toLowerCase();
              return String(v ?? "").toLowerCase() === target;
            }
            return true;
          })
        );

      const execute = async () => {
        if (opts?.errorOnTable === table) {
          return { data: null, error: { message: `db failure on ${table}` } };
        }
        const rows = tables[table] ?? [];
        if (op === "select") {
          return { data: applyFilters(rows).map((r) => ({ ...r })), error: null };
        }
        if (op === "insert") {
          const items = Array.isArray(payload) ? payload : [payload];
          opts?.onInsert?.(table, payload);
          for (const item of items) {
            rows.push({ ...(item as Record<string, unknown>) });
          }
          tables[table] = rows;
          return { data: items as Array<Record<string, unknown>>, error: null };
        }
        if (op === "update") {
          const patch = payload as Record<string, unknown>;
          opts?.onUpdate?.(
            table,
            patch,
            filters.map((f) => [f.col, f.val])
          );
          const matched = applyFilters(rows);
          for (const r of matched) {
            Object.assign(r, patch);
          }
          return { data: matched.map((r) => ({ ...r })), error: null };
        }
        // delete
        opts?.onDelete?.(
          table,
          filters.map((f) => [f.col, f.val])
        );
        const remaining = rows.filter((r) => !applyFilters([r]).length);
        tables[table] = remaining;
        return { data: [], error: null };
      };

      const builder = {
        select() {
          return builder;
        },
        insert(v: unknown) {
          op = "insert";
          payload = v;
          return builder;
        },
        update(v: unknown) {
          op = "update";
          payload = v;
          return builder;
        },
        upsert(v: unknown) {
          op = "insert";
          payload = v;
          return builder;
        },
        delete() {
          op = "delete";
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push({ op: "eq", col, val });
          return builder;
        },
        neq(col: string, val: unknown) {
          filters.push({ op: "neq", col, val });
          return builder;
        },
        is(col: string, val: unknown) {
          filters.push({ op: "is", col, val });
          return builder;
        },
        in(col: string, val: unknown[]) {
          filters.push({ op: "in", col, val });
          return builder;
        },
        ilike(col: string, val: string) {
          filters.push({ op: "ilike", col, val });
          return builder;
        },
        gte() {
          return builder;
        },
        lte() {
          return builder;
        },
        order() {
          return builder;
        },
        limit() {
          return builder;
        },
        range() {
          return builder;
        },
        async single() {
          const res = await execute();
          if (res.error) return res;
          const list = res.data ?? [];
          if (list.length !== 1) {
            return { data: null, error: { code: "PGRST116", message: "single error" } };
          }
          return { data: list[0], error: null };
        },
        async maybeSingle() {
          const res = await execute();
          if (res.error) return res;
          const list = res.data ?? [];
          if (list.length === 0) return { data: null, error: null };
          if (list.length > 1) {
            return { data: null, error: { code: "PGRST116", message: "multiple rows" } };
          }
          return { data: list[0], error: null };
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: { data: Array<Record<string, unknown>> | null; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };
      return builder as unknown as ReturnType<SupabaseLikeClient["from"]>;
    },
  };
}

describe("Standalone PostgreSQL Auth (Task 3)", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...origEnv };
    resetAllLoginRateLimits();
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.restoreAllMocks();
  });

  describe("password-hash.ts", () => {
    it("hashes and verifies passwords and accepts GoTrue $2a$ and normalized $2y$ hashes", async () => {
      const hashed = await hashPassword("ValidPass@123", 4);
      expect(isBcryptHash(hashed)).toBe(true);
      expect(await verifyPassword("ValidPass@123", hashed)).toBe(true);
      expect(await verifyPassword("WrongPass@123", hashed)).toBe(false);

      // GoTrue-style $2a$ hash
      const baseHash = await bcryptjs.hash("Caddie#99", bcryptjs.genSaltSync(4));
      const goTrueHash = `$2a$${baseHash.slice(4)}`;
      expect(goTrueHash.startsWith("$2a$")).toBe(true);
      expect(await verifyPassword("Caddie#99", goTrueHash)).toBe(true);

      // $2y$ prefix normalized to $2a$
      const phpStyleHash = `$2y$${goTrueHash.slice(4)}`;
      expect(normalizeBcryptHash(phpStyleHash)).toBe(goTrueHash);
      expect(await verifyPassword("Caddie#99", phpStyleHash)).toBe(true);

      // Fail closed on empty / null / non-bcrypt hashes
      expect(await verifyPassword("ValidPass@123", null)).toBe(false);
      expect(await verifyPassword("ValidPass@123", undefined)).toBe(false);
      expect(await verifyPassword("ValidPass@123", "")).toBe(false);
      expect(await verifyPassword("ValidPass@123", "plaintext-password")).toBe(false);
      expect(await verifyPassword("", hashed)).toBe(false);
    });
  });

  describe("Postgres HMAC session tokens (Node & Edge)", () => {
    it("signs and verifies valid tokens identically in Node and Web Crypto Edge verifier", async () => {
      process.env.EDP_SESSION_SECRET = SECRET;
      const now = Date.now();
      const token = signPostgresSessionToken("u-123", 3, now);

      const nodeVerified = verifyPostgresSessionToken(token, now);
      expect(nodeVerified).toEqual({ uid: "u-123", sv: 3, iat: now });

      const edgeVerified = await verifyPostgresSessionTokenEdge(token, SECRET, now);
      expect(edgeVerified).toEqual({ uid: "u-123", sv: 3, iat: now });

      // Tampered signature / payload / wrong secret
      expect(verifyPostgresSessionToken(`${token}x`, now)).toBeNull();
      expect(await verifyPostgresSessionTokenEdge(`${token}x`, SECRET, now)).toBeNull();
      expect(await verifyPostgresSessionTokenEdge(token, "wrong-secret-value-1234", now)).toBeNull();

      // Expired (> 7 days)
      const expiredAt = now + MAX_POSTGRES_SESSION_AGE_MS + 1000;
      expect(verifyPostgresSessionToken(token, expiredAt)).toBeNull();
      expect(await verifyPostgresSessionTokenEdge(token, SECRET, expiredAt)).toBeNull();

      // Invalid sv (< 1)
      const badPayload = Buffer.from(
        JSON.stringify({ uid: "u-123", sv: 0, iat: now }),
        "utf8"
      ).toString("base64url");
      const cryptoNode = await import("node:crypto");
      const badSig = cryptoNode
        .createHmac("sha256", SECRET)
        .update(badPayload)
        .digest("base64url");
      expect(verifyPostgresSessionToken(`${badPayload}.${badSig}`, now)).toBeNull();
      expect(
        await verifyPostgresSessionTokenEdge(`${badPayload}.${badSig}`, SECRET, now)
      ).toBeNull();
    });
  });

  describe("resolvePostgresSessionUser & runtime-guard", () => {
    it("validates production config using DATABASE_URL without Supabase", () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      delete env.NEXT_PHASE;
      delete env.NEXT_PUBLIC_SUPABASE_URL;
      delete env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      env.DATABASE_URL = "postgres://edp:pass@127.0.0.1:5432/edp";
      env.EDP_SESSION_SECRET = SECRET;

      expect(validateProductionAuthConfig()).toEqual({ ok: true });

      env.EDP_SESSION_SECRET = DEFAULT_DEV_SESSION_SECRET;
      const bad = validateProductionAuthConfig();
      expect(bad.ok).toBe(false);
    });

    it("resolves active session with flat roles and fails closed on sv mismatch, lock, or DB error", async () => {
      process.env.EDP_SESSION_SECRET = SECRET;
      const tables = {
        users: [
          {
            id: "u-1",
            email: "tl1@dgl.vn",
            full_name: "Tổ trưởng 1",
            is_active: true,
            must_change_password: false,
            session_version: 2,
          },
        ],
        user_roles: [{ user_id: "u-1", role_id: "r-sup", scope_team_id: "team-a" }],
        roles: [{ id: "r-sup", code: "caddy_supervisor" }],
        employees: [{ id: "emp-1", cd_code: "01", team_id: "team-a", user_id: "u-1" }],
      };
      const client = makeTableClient(tables);

      const goodToken = signPostgresSessionToken("u-1", 2);
      const session = await resolvePostgresSessionUser(client, goodToken);
      expect(session).toMatchObject({
        id: "u-1",
        mode: "postgres",
        roles: ["caddy_supervisor"],
        scopedTeamIds: ["team-a"],
        cdCode: "01",
      });

      // Stale session_version -> revoked
      const staleToken = signPostgresSessionToken("u-1", 1);
      expect(await resolvePostgresSessionUser(client, staleToken)).toBeNull();

      // Locked account -> null
      tables.users[0].is_active = false;
      expect(await resolvePostgresSessionUser(client, goodToken)).toBeNull();

      // DB error -> fail-closed null
      tables.users[0].is_active = true;
      const errClient = makeTableClient(tables, { errorOnTable: "users" });
      expect(await resolvePostgresSessionUser(errClient, goodToken)).toBeNull();
    });
  });

  describe("middleware in postgres mode", () => {
    it("redirects invalid/missing cookies, passes valid edp_session with 0 fetch calls, and returns 503 on bad prod secret", async () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "test";
      env.DATABASE_URL = "postgres://edp:pass@127.0.0.1:5432/edp";
      env.EDP_SESSION_SECRET = SECRET;
      const fetchSpy = vi.spyOn(globalThis, "fetch");

      const unauth = await middleware(
        new NextRequest("http://localhost:3000/admin/fees")
      );
      expect(unauth.status).toBe(307);
      expect(unauth.headers.get("location")).toContain("/login?next=%2Fadmin%2Ffees");

      const tampered = await middleware(
        new NextRequest("http://localhost:3000/admin/fees", {
          headers: { cookie: `${POSTGRES_SESSION_COOKIE}=abc.def` },
        })
      );
      expect(tampered.status).toBe(307);

      const validToken = signPostgresSessionToken("u-1", 1);
      const allowed = await middleware(
        new NextRequest("http://localhost:3000/admin/fees", {
          headers: { cookie: `${POSTGRES_SESSION_COOKIE}=${validToken}` },
        })
      );
      expect(allowed.status).toBe(200);
      expect(fetchSpy).not.toHaveBeenCalled();

      env.NODE_ENV = "production";
      delete env.NEXT_PHASE;
      env.EDP_SESSION_SECRET = DEFAULT_DEV_SESSION_SECRET;
      const misconf = await middleware(
        new NextRequest("http://localhost:3000/admin/fees")
      );
      expect(misconf.status).toBe(503);
    });
  });

  describe("Auth API routes in postgres mode", () => {
    it("handles login (CD code, alias tl1, legacy @edpcaddie.vn, wrong pw, locked account)", async () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "test";
      env.DATABASE_URL = "postgres://edp:pass@127.0.0.1:5432/edp";
      env.EDP_SESSION_SECRET = SECRET;

      const pwHash = await hashPassword("ValidPass@1", 4);
      const tables = {
        users: [
          {
            id: "u-cd01",
            email: "cd01@dgl.vn",
            full_name: "Caddie 01",
            password_hash: pwHash,
            is_active: true,
            must_change_password: false,
            session_version: 2,
          },
          {
            id: "u-tl1",
            email: "totruong1@dgl.vn",
            full_name: "Tổ trưởng 1",
            password_hash: pwHash,
            is_active: true,
            must_change_password: false,
            session_version: 1,
          },
          {
            id: "u-locked",
            email: "cd99@dgl.vn",
            full_name: "Locked Caddie",
            password_hash: pwHash,
            is_active: false,
            must_change_password: false,
            session_version: 1,
          },
        ],
        roles: [
          { id: "r-cd", code: "caddy_employee" },
          { id: "r-sup", code: "caddy_supervisor" },
        ],
        user_roles: [
          { user_id: "u-cd01", role_id: "r-cd", scope_team_id: null },
          { user_id: "u-tl1", role_id: "r-sup", scope_team_id: "t-1" },
          { user_id: "u-locked", role_id: "r-cd", scope_team_id: null },
        ],
        employees: [
          { id: "e-01", user_id: "u-cd01", cd_code: "01", employee_code: "GF001", team_id: "t-1", employment_status: "active" },
          { id: "e-99", user_id: "u-locked", cd_code: "99", employee_code: "GF099", team_id: "t-1", employment_status: "resigned" },
        ],
      };

      const fakeClient = makeTableClient(tables);
      vi.spyOn(pgQueryClientModule, "getPostgresQueryClient").mockReturnValue(fakeClient);
      vi.spyOn(dataProviderModule, "getDataRepository").mockReturnValue({
        appendAuditLog: vi.fn().mockResolvedValue(undefined),
      } as unknown as ReturnType<typeof dataProviderModule.getDataRepository>);

      // Login by CD code "01"
      const cdRes = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: "01", password: "ValidPass@1" }),
        })
      );
      expect(cdRes.status).toBe(200);
      expect(cdRes.cookies.get(POSTGRES_SESSION_COOKIE)?.httpOnly).toBe(true);
      expect((await cdRes.json()).redirectTo).toBe("/my-profile");

      // Login by short alias "tl1"
      const tlRes = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: "tl1", password: "ValidPass@1" }),
        })
      );
      expect(tlRes.status).toBe(200);
      expect((await tlRes.json()).redirectTo).toBe("/admin");

      // Login by legacy email caddie01@edpcaddie.vn -> cd01@dgl.vn
      const legacyRes = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: "caddie01@edpcaddie.vn",
            password: "ValidPass@1",
          }),
        })
      );
      expect(legacyRes.status).toBe(200);

      // Locked account with WRONG password returns 401 (no enumeration)
      const lockedWrongPw = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: "99", password: "WrongPassword" }),
        })
      );
      expect(lockedWrongPw.status).toBe(401);

      // Locked account with CORRECT password returns 403 ACCOUNT_LOCKED
      const lockedRightPw = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: "99", password: "ValidPass@1" }),
        })
      );
      expect(lockedRightPw.status).toBe(403);
      expect((await lockedRightPw.json()).code).toBe("ACCOUNT_LOCKED");

      // DB error during login lookup returns 503 (never swallowed as 401)
      vi.spyOn(pgQueryClientModule, "getPostgresQueryClient").mockReturnValue(
        makeTableClient(tables, { errorOnTable: "users" })
      );
      const dbErrRes = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: "01", password: "ValidPass@1" }),
        })
      );
      expect(dbErrRes.status).toBe(503);
    });

    it("handles refresh (valid, revoked sv, locked), logout, and change-password with sv bump", async () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "test";
      env.DATABASE_URL = "postgres://edp:pass@127.0.0.1:5432/edp";
      env.EDP_SESSION_SECRET = SECRET;

      const oldHash = await hashPassword("OldPass@123", 4);
      const tables = {
        users: [
          {
            id: "u-1",
            email: "cd01@dgl.vn",
            password_hash: oldHash,
            is_active: true,
            must_change_password: true,
            session_version: 2,
          },
        ],
      };
      const fakeClient = makeTableClient(tables);
      vi.spyOn(pgQueryClientModule, "getPostgresQueryClient").mockReturnValue(fakeClient);
      vi.spyOn(dataProviderModule, "getDataRepository").mockReturnValue({
        appendAuditLog: vi.fn().mockResolvedValue(undefined),
      } as unknown as ReturnType<typeof dataProviderModule.getDataRepository>);

      const validToken = signPostgresSessionToken("u-1", 2);

      // GET /api/auth/refresh
      const gRes = await refreshGet(
        new NextRequest("http://localhost:3000/api/auth/refresh", {
          headers: { cookie: `${POSTGRES_SESSION_COOKIE}=${validToken}` },
        })
      );
      expect(gRes.status).toBe(200);
      expect((await gRes.json()).mode).toBe("postgres");

      // POST /api/auth/refresh valid
      const pRes = await refreshPost(
        new NextRequest("http://localhost:3000/api/auth/refresh", {
          method: "POST",
          headers: { cookie: `${POSTGRES_SESSION_COOKIE}=${validToken}` },
        })
      );
      expect(pRes.status).toBe(200);
      expect(pRes.cookies.get(POSTGRES_SESSION_COOKIE)?.value).toBeTruthy();

      // POST /api/auth/refresh stale sv -> 401 SESSION_REVOKED + cleared cookie
      const staleToken = signPostgresSessionToken("u-1", 1);
      const revRes = await refreshPost(
        new NextRequest("http://localhost:3000/api/auth/refresh", {
          method: "POST",
          headers: { cookie: `${POSTGRES_SESSION_COOKIE}=${staleToken}` },
        })
      );
      expect(revRes.status).toBe(401);
      expect((await revRes.json()).code).toBe("SESSION_REVOKED");
      expect(revRes.cookies.get(POSTGRES_SESSION_COOKIE)?.maxAge).toBe(0);

      // POST /api/auth/change-password updates hash, clears must_change_password, bumps sv, sets new cookie
      vi.spyOn(sessionModule, "getSessionUser").mockResolvedValue({
        ...ADMIN_ACTOR,
        id: "u-1",
        roles: ["caddy_employee"],
        primaryRole: "caddy_employee",
        mustChangePassword: true,
      });
      const cpRes = await changePasswordPost(
        new Request("http://localhost:3000/api/auth/change-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: "OldPass@123",
            newPassword: "NewPass@456",
            confirmPassword: "NewPass@456",
          }),
        })
      );
      expect(cpRes.status).toBe(200);
      expect(tables.users[0].must_change_password).toBe(false);
      expect(tables.users[0].session_version).toBe(3);
      expect(await verifyPassword("NewPass@456", tables.users[0].password_hash)).toBe(true);
      const newCookie = cpRes.cookies.get(POSTGRES_SESSION_COOKIE)?.value;
      expect(newCookie).toBeTruthy();
      expect(verifyPostgresSessionToken(newCookie!)?.sv).toBe(3);

      // POST /api/auth/logout clears cookie
      const outRes = await logoutPost(
        new NextRequest("http://localhost:3000/api/auth/logout", {
          method: "POST",
          headers: { cookie: `${POSTGRES_SESSION_COOKIE}=${newCookie}` },
        })
      );
      expect(outRes.status).toBe(200);
      expect(outRes.cookies.get(POSTGRES_SESSION_COOKIE)?.maxAge).toBe(0);

      // Locked refresh -> 403 ACCOUNT_LOCKED + cleared cookie
      tables.users[0].is_active = false;
      const lockedRef = await refreshPost(
        new NextRequest("http://localhost:3000/api/auth/refresh", {
          method: "POST",
          headers: { cookie: `${POSTGRES_SESSION_COOKIE}=${newCookie}` },
        })
      );
      expect(lockedRef.status).toBe(403);
      expect((await lockedRef.json()).code).toBe("ACCOUNT_LOCKED");
      expect(lockedRef.cookies.get(POSTGRES_SESSION_COOKIE)?.maxAge).toBe(0);
    });
  });

  describe("Admin account management in postgres mode (no auth.admin)", () => {
    it("creates user, resets password, and locks user via public.users with session_version bump", async () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "test";
      env.DATABASE_URL = "postgres://edp:pass@127.0.0.1:5432/edp";

      const tables: Record<string, Array<Record<string, unknown>>> = {
        users: [],
        roles: [
          { id: "r-cd", code: "caddy_employee" },
          { id: "r-admin", code: "system_admin" },
        ],
        user_roles: [],
        employees: [],
        teams: [{ id: "t-1", code: "T1", name: "Tổ 1" }],
      };

      const fakeClient = makeTableClient(tables);
      vi.spyOn(pgQueryClientModule, "getPostgresQueryClient").mockReturnValue(fakeClient);
      vi.spyOn(dataProviderModule, "getDataRepository").mockReturnValue({
        appendAuditLog: vi.fn().mockResolvedValue(undefined),
      } as unknown as ReturnType<typeof dataProviderModule.getDataRepository>);

      const created = await createSingleUserAccount(ADMIN_ACTOR, {
        email: "newcd@dgl.vn",
        fullName: "New Caddie",
        roles: ["caddy_employee"],
        passwordMode: "manual",
        manualPassword: "TempPass@123",
        mustChangePassword: true,
      });
      expect(created.user.email).toBe("newcd@dgl.vn");
      expect(tables.users).toHaveLength(1);
      expect(tables.users[0].session_version).toBe(1);
      expect(
        await verifyPassword("TempPass@123", tables.users[0].password_hash as string)
      ).toBe(true);

      await resetUserPasswordForAdmin(ADMIN_ACTOR, created.user.id, {
        passwordMode: "manual",
        newPassword: "ResetPass@456",
        mustChangePassword: true,
        reason: "Quên mật khẩu",
      });
      expect(tables.users[0].session_version).toBe(2);
      expect(
        await verifyPassword("ResetPass@456", tables.users[0].password_hash as string)
      ).toBe(true);

      // Lock user via SupabaseDataRepository(mode: "postgres")
      const updates: Array<{ table: string; values: Record<string, unknown> }> = [];
      const repoClient = makeTableClient(
        {
          departments: [],
          teams: [],
          positions: [],
          employees: [],
          reporting_lines: [],
          employee_private_details: [],
          employee_history: [],
          users: [
            {
              id: "u-admin",
              email: "admin@dgl.vn",
              full_name: "System Admin",
              is_active: true,
              session_version: 1,
            },
            {
              id: created.user.id,
              email: "newcd@dgl.vn",
              full_name: "New Caddie",
              is_active: true,
              session_version: 2,
            },
          ],
          roles: [
            { id: "r-cd", code: "caddy_employee" },
            { id: "r-admin", code: "system_admin" },
          ],
          user_roles: [
            { user_id: "u-admin", role_id: "r-admin", scope_team_id: null },
            { user_id: created.user.id, role_id: "r-cd", scope_team_id: null },
          ],
          audit_logs: [],
        },
        {
          onUpdate: (table, values) => updates.push({ table, values }),
        }
      );

      const repo = new SupabaseDataRepository(
        () => Promise.resolve(repoClient),
        { hasDbTriggers: true, mode: "postgres" }
      );
      const lockedUser = await repo.updateUserAccountForAdmin(
        ADMIN_ACTOR,
        created.user.id,
        { isActive: false },
        "Khóa tài khoản nghỉ việc"
      );
      expect(lockedUser.isActive).toBe(false);
      expect(
        updates.some(
          (u) =>
            u.table === "users" &&
            u.values.is_active === false &&
            u.values.session_version === 3
        )
      ).toBe(true);
    });

    it("supports .ilike() in PostgresQueryClient SQL generation", async () => {
      const captured: Array<{ text: string; values?: unknown[] }> = [];
      const pgClient = createPostgresQueryClient({
        async query(text, values) {
          captured.push({ text, values });
          return { rows: [], rowCount: 0 };
        },
      });
      await pgClient.from("users").select("id").ilike!("email", "admin@dgl.vn").maybeSingle();
      expect(captured[0]?.text).toBe(
        `SELECT "id" FROM "users" WHERE "email" ILIKE $1 ESCAPE '\\'`
      );
      expect(captured[0]?.values).toEqual(["admin@dgl.vn"]);
    });
  });
});
