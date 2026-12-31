import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  addAoaWorksheet,
  loadExcelJsWorkbook,
  workbookToBuffer,
  worksheetToMatrix,
} from "@/lib/excel/exceljs-helpers";
import { POST as loginPost } from "@/app/api/auth/login/route";
import {
  checkLoginRateLimit,
  LOGIN_PAIR_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  recordLoginFailure,
  resetAllLoginRateLimits,
} from "@/lib/auth/login-rate-limit";
import {
  assertProductionAuthConfig,
  DEFAULT_DEV_SESSION_SECRET,
  resolveSessionSecret,
  validateProductionAuthConfig,
} from "@/lib/auth/runtime-guard";
import {
  getOpsStatisticsForUser,
  getOrgMetadata,
  getRawEmployeesSnapshotForValidation,
  listEmployeesForUser,
  resetSandboxDatabase,
} from "@/lib/data/repository";
import {
  buildEmployeeExportWorkbook,
  buildEmployeeTemplateWorkbook,
  EXCEL_TEMPLATE_HEADERS,
  parseAndValidateEmployeeExcel,
} from "@/lib/excel/employees-excel";
import { buildOpsStatisticsWorkbook } from "@/lib/excel/ops-excel";
import type { SessionUser } from "@/types/domain";

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Nguyễn Hoài Nam (Caddie Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
  scopedTeamIds: [],
  employeeId: "emp-cm-1",
  mode: "sandbox",
};

const ENV_KEYS = [
  "NODE_ENV",
  "NEXT_PHASE",
  "EDP_SESSION_SECRET",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const;

describe("Phase 4.0 Chặng 1 — Production Guards, Rate Limit & Excel/Zod", () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    const env = process.env as Record<string, string | undefined>;
    for (const key of ENV_KEYS) {
      savedEnv[key] = env[key];
    }
    resetAllLoginRateLimits();
  });

  afterEach(() => {
    const env = process.env as Record<string, string | undefined>;
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete env[key];
      } else {
        env[key] = savedEnv[key];
      }
    }
    resetAllLoginRateLimits();
  });

  it("blocks default secret and missing Supabase in production runtime, while allowing build phase and dev", () => {
    const env = process.env as Record<string, string | undefined>;

    env.NODE_ENV = "development";
    delete env.NEXT_PHASE;
    delete env.EDP_SESSION_SECRET;
    expect(resolveSessionSecret()).toBe(DEFAULT_DEV_SESSION_SECRET);
    expect(validateProductionAuthConfig()).toEqual({ ok: true });

    env.NODE_ENV = "production";
    env.NEXT_PHASE = "phase-production-build";
    expect(validateProductionAuthConfig()).toEqual({ ok: true });

    delete env.NEXT_PHASE;
    env.EDP_SESSION_SECRET = DEFAULT_DEV_SESSION_SECRET;
    delete env.NEXT_PUBLIC_SUPABASE_URL;
    delete env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const invalidResult = validateProductionAuthConfig();
    expect(invalidResult.ok).toBe(false);
    if (!invalidResult.ok) {
      expect(invalidResult.reasons.length).toBe(2);
    }
    expect(() => assertProductionAuthConfig()).toThrow(/EDP_PROD_GUARD/);
    expect(() => resolveSessionSecret()).toThrow(/EDP_PROD_GUARD/);

    env.EDP_SESSION_SECRET = "prod-secret-key-at-least-16-chars";
    env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-value";
    expect(validateProductionAuthConfig()).toEqual({ ok: true });
    expect(resolveSessionSecret()).toBe("prod-secret-key-at-least-16-chars");
  });

  it("fails closed with 503 on /api/auth/login when production lacks Supabase or non-default secret", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    delete env.NEXT_PHASE;
    delete env.EDP_SESSION_SECRET;
    delete env.NEXT_PUBLIC_SUPABASE_URL;
    delete env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const req = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "01", password: "Demo@123" }),
    });
    const res = await loginPost(req);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("PRODUCTION_CONFIG_INVALID");
  });

  it("enforces login brute-force rate limit and resets after window expiry or login success", async () => {
    const baseNow = 1_700_000_000_000;
    for (let i = 0; i < LOGIN_PAIR_MAX_FAILURES; i += 1) {
      expect(
        checkLoginRateLimit({
          clientIp: "10.0.0.1",
          identifier: "01",
          now: baseNow + i * 1000,
        }).allowed
      ).toBe(true);
      recordLoginFailure({
        clientIp: "10.0.0.1",
        identifier: "01",
        now: baseNow + i * 1000,
      });
    }

    const blocked = checkLoginRateLimit({
      clientIp: "10.0.0.1",
      identifier: "01",
      now: baseNow + 10_000,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // After window expiry, rate limit lifts automatically
    const afterWindow = checkLoginRateLimit({
      clientIp: "10.0.0.1",
      identifier: "01",
      now: baseNow + LOGIN_WINDOW_MS + 1000,
    });
    expect(afterWindow.allowed).toBe(true);

    // HTTP 429 on /api/auth/login after 5 consecutive bad passwords
    resetAllLoginRateLimits();
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    resetSandboxDatabase(MASTER_USER);

    for (let i = 0; i < LOGIN_PAIR_MAX_FAILURES; i += 1) {
      const badReq = new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "203.0.113.55",
        },
        body: JSON.stringify({ identifier: "01", password: "wrong-password" }),
      });
      const badRes = await loginPost(badReq);
      expect(badRes.status).toBe(401);
    }

    const throttledReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.55",
      },
      body: JSON.stringify({ identifier: "01", password: "Demo@123" }),
    });
    const throttledRes = await loginPost(throttledReq);
    expect(throttledRes.status).toBe(429);
    expect(Number(throttledRes.headers.get("Retry-After"))).toBeGreaterThan(0);
    const throttledBody = (await throttledRes.json()) as { code?: string };
    expect(throttledBody.code).toBe("RATE_LIMITED");

    // Different IP can still log in and clears its pair bucket on success
    const okReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.88",
      },
      body: JSON.stringify({ identifier: "01", password: "Demo@123" }),
    });
    const okRes = await loginPost(okReq);
    expect(okRes.status).toBe(200);
  });

  it("returns 400 with Zod validation message on invalid login payload", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";

    const req = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "01", password: "" }),
    });
    const res = await loginPost(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("Vui lòng nhập mật khẩu");
  });

  it("supports full Excel round-trip for templates, date parsing, employee export, and ops 3-sheet export", async () => {
    resetSandboxDatabase(MASTER_USER);
    const { teams, positions } = getOrgMetadata();
    const existing = getRawEmployeesSnapshotForValidation();

    // 1. Template workbook -> parseAndValidateEmployeeExcel
    const templateBuf = await buildEmployeeTemplateWorkbook();
    const templatePreview = await parseAndValidateEmployeeExcel(
      templateBuf,
      existing,
      teams,
      positions
    );
    expect(templatePreview.errorCount).toBe(0);
    expect(templatePreview.validInsertCount).toBe(3);
    expect(templatePreview.rows.map((r) => r.cdCode)).toEqual([
      "211",
      "212",
      "213",
    ]);
    expect(templatePreview.rows[0].parsed?.hireDate).toBe("2024-03-15");
    expect(templatePreview.rows[0].parsed?.contractType).toBe("full_time");
    expect(templatePreview.rows[0].parsed?.caddieGrade).toBe("A");
    expect(templatePreview.rows[0].parsed?.languages.length).toBe(3);

    // 2. Custom workbook: single-digit normalization, DD/MM/YYYY, numeric Excel serial date (45366 = 2024-03-15)
    const wb = new ExcelJS.Workbook();
    addAoaWorksheet(wb, "RoundTrip", [
      [...EXCEL_TEMPLATE_HEADERS],
      [
        "301",
        "Nguyễn Văn An",
        "CD301",
        "15/03/2024",
        "T1",
        "Full-time",
        "B",
        "CADDIE_B",
        "active",
        "Tiếng Việt, Tiếng Anh",
        "Chu đáo",
        "Nam",
        45366,
        "0909301301",
      ],
      [
        "3",
        "Trùng Mã Số 03",
        "CD998",
        "2024-05-01",
        "T2",
        "Part-time",
        "C",
        "CADDIE_C",
        "active",
        "Tiếng Việt",
        "",
        "Nữ",
        "",
        "",
      ],
    ]);
    const customBuf = await workbookToBuffer(wb);

    const customPreview = await parseAndValidateEmployeeExcel(
      customBuf,
      existing,
      teams,
      positions
    );
    expect(customPreview.validInsertCount).toBe(1);
    expect(customPreview.errorCount).toBe(1);
    expect(customPreview.rows[0].parsed?.hireDate).toBe("2024-03-15");
    expect(customPreview.rows[0].parsed?.dateOfBirth).toBe("2024-03-15");
    expect(customPreview.rows[1].cdCode).toBe("03");
    expect(
      customPreview.rows[1].errors.some((e) => e.includes('Mã số CD "03"'))
    ).toBe(true);

    // 3. Employee export workbook (with & without PII/TotalScore)
    const employees = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    const fullExport = await buildEmployeeExportWorkbook(employees, {
      includePii: true,
      includeTotalScore: true,
    });
    const parsedFull = await loadExcelJsWorkbook(fullExport);
    expect(parsedFull.worksheets.map((ws) => ws.name)).toEqual(["DanhSach_CD"]);
    const fullHeaders = worksheetToMatrix(parsedFull.worksheets[0]!)[0] as string[];
    expect(fullHeaders).toContain("Điểm tổng EDP");
    expect(fullHeaders).toContain("Số điện thoại");

    // 4. Ops 3-sheet export
    const stats = getOpsStatisticsForUser(MASTER_USER, { month: "2026-12" });
    const opsBuf = await buildOpsStatisticsWorkbook(stats);
    const parsedOps = await loadExcelJsWorkbook(opsBuf);
    expect(parsedOps.worksheets.map((ws) => ws.name)).toEqual([
      "TongHop_TheoCD",
      "ChiTiet_Phat",
      "ChiTiet_Nghi_DoiCa",
    ]);
  });
});
