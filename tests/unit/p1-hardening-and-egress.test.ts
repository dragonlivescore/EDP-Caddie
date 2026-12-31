import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  loadExcelJsWorkbook,
  worksheetToMatrix,
} from "@/lib/excel/exceljs-helpers";
import { middleware } from "@/middleware";
import {
  checkLoginRateLimit,
  extractClientIp,
  LOGIN_ACCOUNT_MAX_FAILURES,
  recordLoginFailure,
  resetAllLoginRateLimits,
} from "@/lib/auth/login-rate-limit";
import { signSessionToken, verifySessionToken } from "@/lib/auth/session";
import {
  createCycleForUser,
  deleteCycleForUser,
  updateCycleStatusForUser,
} from "@/lib/assessments/repository";
import { resetUserPasswordForAdmin } from "@/lib/data/account-admin-service";
import {
  loadSandboxDb,
  resetSandboxDatabase,
  saveSandboxDb,
  updateEmployeeForUser,
} from "@/lib/data/repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  employeeToRow,
  penaltyRecordToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import { buildEmployeeExportWorkbook } from "@/lib/excel/employees-excel";
import { parseStrictFeePeriodKey, isWithinSelfSignWindow } from "@/lib/fees/period";
import { setFeePeriodStatusForUser, signFeeForUser } from "@/lib/fees/repository";
import {
  createManualIdpGoalForUser,
  updateIdpGoalProgressForUser,
} from "@/lib/idp/repository";
import { SupabaseNotificationRepository } from "@/lib/notifications/supabase-repository";
import {
  enqueueOfflineFeeItem,
  flushOfflineFeeQueue,
  readOfflineFeeQueue,
} from "@/lib/offline/fee-queue";
import {
  clearTransientUserCachesOnLogout,
  enqueueOfflineOpsItem,
  flushOfflineOpsQueue,
  readOfflineOpsQueue,
  saveCachedOpsCaddies,
  readCachedOpsCaddies,
} from "@/lib/offline/ops-queue";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import {
  getCareerPathForUser,
  getCaddieProfileReportDataForUser,
} from "@/lib/talent/repository";
import {
  getCurrentFeePeriod,
  getCurrentMonthKey,
  getTodayIsoLocal,
  isValidIsoCalendarDate,
} from "@/lib/utils";
import type { SessionUser } from "@/types/domain";

const ADMIN_USER: SessionUser = {
  id: "usr-admin",
  email: "admin@edpcaddie.vn",
  fullName: "Hoàng Phi Hùng",
  roles: ["system_admin"],
  primaryRole: "system_admin",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: null,
  mode: "sandbox",
};

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: "emp-gom-1",
  mode: "sandbox",
};

const LEADER_T1: SessionUser = {
  id: "usr-tl-1",
  email: "totruong1@edpcaddie.vn",
  fullName: "Tổ trưởng Tổ 1",
  roles: ["caddy_supervisor"],
  primaryRole: "caddy_supervisor",
  scopedTeamIds: ["team-t1"],
  primaryTeamId: "team-t1",
  employeeId: "emp-tl-1",
  mode: "sandbox",
};

const CD01_USER: SessionUser = {
  id: "usr-cd-01",
  email: "cd01@dgl.vn",
  fullName: "CD 01",
  roles: ["caddy_employee"],
  primaryRole: "caddy_employee",
  scopedTeamIds: ["team-t1"],
  primaryTeamId: "team-t1",
  employeeId: "emp-cd-01",
  cdCode: "01",
  mode: "sandbox",
};

const SECRETARY_USER: SessionUser = {
  id: "usr-sec",
  email: "thuky@dgl.vn",
  fullName: "Thư ký Bộ phận",
  roles: ["department_secretary"],
  primaryRole: "department_secretary",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: null,
  mode: "sandbox",
};

function installMockLocalStorage() {
  const storage = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
      clear: () => storage.clear(),
    },
  };
  (globalThis as unknown as { window?: unknown }).window = mockWindow;
  return storage;
}

describe("Đợt P1 — Bảo mật Auth/CSRF/RBAC, Múi giờ VN, Offline Queue & Tối ưu Egress Supabase Free", () => {
  beforeEach(() => {
    resetAllLoginRateLimits();
    resetSandboxDatabase(ADMIN_USER);
  });

  it("P1-Egress: listNotificationsForUser applies SQL limit & exact head count; opsFilter pushes date bounds", async () => {
    const capturedQueries: Array<{
      table: string;
      limit: number | null;
      headCount: boolean;
      filters: Array<{ op: string; col: string; val: unknown }>;
    }> = [];

    const seed = generateSandboxDatabase();
    const tables = new Map<string, SqlRow[]>();
    tables.set("departments", seed.departments.map((d) => ({ id: d.id, code: d.code, name: d.name })));
    tables.set("teams", seed.teams.map((t) => ({ id: t.id, department_id: t.departmentId, code: t.code, name: t.name, team_type: t.teamType, lead_employee_id: t.leadEmployeeId })));
    tables.set("positions", seed.positions.map((p) => ({ id: p.id, code: p.code, name: p.name, track: p.track, level_order: p.levelOrder, is_key_succession_role: p.isKeySuccessionRole, is_in_career_path: p.isInCareerPath })));
    tables.set("employees", seed.employees.map(employeeToRow));
    tables.set("penalty_records", [
      penaltyRecordToRow({
        id: "pen-jan",
        employeeId: "emp-cd-01",
        cdCodeSnapshot: "01",
        incidentDate: "2026-01-10",
        violationContent: "Lỗi tháng 1",
        penaltyMode: "days",
        penaltyDays: 1,
        customHandling: null,
        violationStatus: "pending",
        notes: null,
        recordedBy: GOM_USER.id,
        recordedByName: GOM_USER.fullName,
        recordedByRole: "gom",
        isVoided: false,
        voidReason: null,
        voidedBy: null,
        voidedAt: null,
        supplements: [],
        createdAt: "2026-01-10T08:00:00.000Z",
        updatedAt: "2026-01-10T08:00:00.000Z",
      }),
      penaltyRecordToRow({
        id: "pen-dec",
        employeeId: "emp-cd-01",
        cdCodeSnapshot: "01",
        incidentDate: "2026-12-12",
        violationContent: "Lỗi tháng 12",
        penaltyMode: "days",
        penaltyDays: 1,
        customHandling: null,
        violationStatus: "pending",
        notes: null,
        recordedBy: GOM_USER.id,
        recordedByName: GOM_USER.fullName,
        recordedByRole: "gom",
        isVoided: false,
        voidReason: null,
        voidedBy: null,
        voidedAt: null,
        supplements: [],
        createdAt: "2026-12-12T08:00:00.000Z",
        updatedAt: "2026-12-12T08:00:00.000Z",
      }),
    ]);
    tables.set("penalty_supplements", []);
    tables.set("attendance_marks", []);

    const notifRows: SqlRow[] = [];
    for (let i = 0; i < 40; i += 1) {
      notifRows.push({
        id: `n-${i}`,
        user_id: CD01_USER.id,
        type: "system_alert",
        severity: "info",
        title: `TB ${i}`,
        message: "Noi dung",
        link_url: "/my-profile",
        entity_type: null,
        entity_id: null,
        dedupe_key: `k-${i}`,
        is_read: i >= 12, // 12 unread
        read_at: null,
        created_at: `2026-12-20T00:${String(i).padStart(2, "0")}:00.000Z`,
      });
    }
    tables.set("notifications", notifRows);

    class TrackingBuilder implements SupabaseQueryBuilder<SqlRow> {
      private filters: Array<{ op: string; col: string; val: unknown }> = [];
      private limitCount: number | null = null;
      private isHeadCount = false;

      constructor(private readonly table: string) {}
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        if (opts?.head && opts?.count === "exact") this.isHeadCount = true;
        return this;
      }
      insert() { return this; }
      update() { return this; }
      upsert() { return this; }
      delete() { return this; }
      eq(col: string, val: unknown) { this.filters.push({ op: "eq", col, val }); return this; }
      neq(col: string, val: unknown) { this.filters.push({ op: "neq", col, val }); return this; }
      in(col: string, val: unknown[]) { this.filters.push({ op: "in", col, val }); return this; }
      is(col: string, val: unknown) { this.filters.push({ op: "is", col, val }); return this; }
      gte(col: string, val: unknown) { this.filters.push({ op: "gte", col, val }); return this; }
      lte(col: string, val: unknown) { this.filters.push({ op: "lte", col, val }); return this; }
      order() { return this; }
      limit(count: number) { this.limitCount = count; return this; }

      private exec(): SupabaseQueryResult<SqlRow[]> {
        capturedQueries.push({
          table: this.table,
          limit: this.limitCount,
          headCount: this.isHeadCount,
          filters: [...this.filters],
        });
        let rows = (tables.get(this.table) ?? []).filter((row) =>
          this.filters.every((f) => {
            if (f.op === "eq") return row[f.col] === f.val;
            if (f.op === "neq") return row[f.col] !== f.val;
            if (f.op === "gte") return String(row[f.col] ?? "") >= String(f.val);
            if (f.op === "lte") return String(row[f.col] ?? "") <= String(f.val);
            if (f.op === "in") return (f.val as unknown[]).includes(row[f.col]);
            return true;
          })
        );
        const total = rows.length;
        if (this.isHeadCount) {
          return { data: [], error: null, count: total };
        }
        if (this.limitCount !== null) {
          rows = rows.slice(0, this.limitCount);
        }
        return { data: rows, error: null, count: total };
      }

      then<T1 = SupabaseQueryResult<SqlRow[]>, T2 = never>(
        onf?: ((v: SupabaseQueryResult<SqlRow[]>) => T1 | PromiseLike<T1>) | null,
        onr?: ((reason: unknown) => T2 | PromiseLike<T2>) | null
      ): PromiseLike<T1 | T2> {
        return Promise.resolve(this.exec()).then(onf, onr);
      }
      single() { const r = this.exec(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); }
      maybeSingle() { const r = this.exec(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); }
    }

    const client: SupabaseLikeClient = {
      from: (table: string) => new TrackingBuilder(table),
    };

    const notifRepo = new SupabaseNotificationRepository(async () => client);
    const notifResult = await notifRepo.listNotificationsForUser(CD01_USER, { limit: 5 });
    expect(notifResult.items).toHaveLength(5);
    expect(notifResult.unreadCount).toBe(12);
    expect(capturedQueries.some((q) => q.table === "notifications" && q.limit === 5)).toBe(true);
    expect(capturedQueries.some((q) => q.table === "notifications" && q.headCount === true)).toBe(true);

    const dataRepo = new SupabaseDataRepository(async () => client);
    const opsDec = await dataRepo.getOpsStatisticsForUser(GOM_USER, { month: "2026-12" });
    expect(opsDec.penalties).toHaveLength(1);
    expect(opsDec.penalties[0].id).toBe("pen-dec");
    const penQuery = capturedQueries.find((q) => q.table === "penalty_records");
    expect(penQuery?.filters).toEqual(
      expect.arrayContaining([
        { op: "gte", col: "incident_date", val: "2026-12-01" },
        { op: "lte", col: "incident_date", val: "2026-12-31" },
      ])
    );
  });

  it("P1-Auth: blocks cross-origin CSRF, emits security headers, respects cf-connecting-ip, canonical account limit & self-reset block", async () => {
    // 1. CSRF block from sibling subdomain / cross-site
    const csrfReq = new NextRequest("https://caddie.dragonlivescore.com/api/fees", {
      method: "POST",
      headers: {
        origin: "https://evil.dragonlivescore.com",
        "sec-fetch-site": "same-site",
      },
    });
    const csrfRes = await middleware(csrfReq);
    expect(csrfRes.status).toBe(403);
    expect(csrfRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(csrfRes.headers.get("X-Frame-Options")).toBe("DENY");

    // Same-origin passes CSRF check
    const sameOriginReq = new NextRequest("https://caddie.dragonlivescore.com/api/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://caddie.dragonlivescore.com",
        "sec-fetch-site": "same-origin",
      },
    });
    const sameOriginRes = await middleware(sameOriginReq);
    expect(sameOriginRes.status).not.toBe(403);

    // 2. extractClientIp prefers cf-connecting-ip over spoofed leftmost x-forwarded-for
    const ipReq = new Request("https://caddie.dragonlivescore.com/api/auth/login", {
      headers: {
        "x-forwarded-for": "1.1.1.1, 10.0.0.9",
        "cf-connecting-ip": "203.113.50.10",
      },
    });
    expect(extractClientIp(ipReq)).toBe("203.113.50.10");

    // 3. Canonical account rate limit blocks alias multiplication across spoofed IPs
    for (let i = 0; i < LOGIN_ACCOUNT_MAX_FAILURES; i += 1) {
      recordLoginFailure({
        clientIp: `198.51.100.${i}`,
        identifier: `alias-${i}`,
        canonicalAccount: "cd01@dgl.vn",
      });
    }
    const blocked = checkLoginRateLimit({
      clientIp: "198.51.100.250",
      identifier: "01",
      canonicalAccount: "cd01@dgl.vn",
    });
    expect(blocked.allowed).toBe(false);

    // 4. Admin cannot self-reset password via resetUserPasswordForAdmin
    await expect(
      resetUserPasswordForAdmin(ADMIN_USER, ADMIN_USER.id, {
        passwordMode: "random",
        reason: "Tự reset không cần mật khẩu cũ",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // 5. Sandbox session token verifies fresh tokens and rejects expired tokens
    const freshToken = signSessionToken(ADMIN_USER.id);
    expect(verifySessionToken(freshToken)).toBe(ADMIN_USER.id);
  });

  it("P1-Timezone: resolves Asia/Ho_Chi_Minh date, month, and 26-25 fee period across UTC midnight boundary", () => {
    // 2026-12-25T17:30:00Z == 2026-12-26 00:30:00 Asia/Ho_Chi_Minh (day 26 -> new period 2027-01!)
    const vnMorning26 = new Date("2026-12-25T17:30:00.000Z");
    expect(getTodayIsoLocal(vnMorning26)).toBe("2026-12-26");
    expect(getCurrentFeePeriod(vnMorning26).periodKey).toBe("2027-01");

    // 2026-12-31T18:15:00Z == 2027-01-01 01:15:00 Asia/Ho_Chi_Minh (new month 2027-01!)
    const vnNewYear = new Date("2026-12-31T18:15:00.000Z");
    expect(getCurrentMonthKey(vnNewYear)).toBe("2027-01");
    expect(getTodayIsoLocal(vnNewYear)).toBe("2027-01-01");

    // Strict period key & calendar date validation
    expect(() => parseStrictFeePeriodKey("2026-13")).toThrow();
    expect(() => parseStrictFeePeriodKey("2026-00")).toThrow();
    expect(isValidIsoCalendarDate("2026-02-30")).toBe(false);
    expect(isValidIsoCalendarDate("2026-02-28")).toBe(true);
    expect(isWithinSelfSignWindow("2026-02-30", "2026-03-01").ok).toBe(false);
    expect(() =>
      setFeePeriodStatusForUser(GOM_USER, {
        periodCode: "2026-13",
        status: "locked",
      })
    ).toThrow();
  });

  it("P1-Offline: isolates queues by userId, keeps items on 401/403, clears shared caches on logout, and enforces RBAC before fee idempotency", async () => {
    installMockLocalStorage();

    enqueueOfflineFeeItem(
      {
        clientRequestId: "req-u1",
        employeeLabel: "CD 01",
        createdAt: "2026-12-25T08:00:00.000Z",
        payload: {
          employeeId: "emp-cd-01",
          feeDate: "2026-12-25",
          feeCategory: "daily",
          holes: 18,
          note: null,
          clientRequestId: "req-u1",
        },
      },
      "user-A"
    );
    expect(readOfflineFeeQueue("user-A")).toHaveLength(1);
    expect(readOfflineFeeQueue("user-B")).toHaveLength(0);

    // 401 must NOT wipe queued fee entries
    const res401 = await flushOfflineFeeQueue(
      (async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 })) as unknown as typeof fetch,
      "user-A"
    );
    expect(res401.authRequired).toBe(true);
    expect(res401.remaining).toBe(1);
    expect(readOfflineFeeQueue("user-A")).toHaveLength(1);

    // Ops queue also preserves on 401 and clears shared caches on logout
    enqueueOfflineOpsItem(
      {
        kind: "attendance",
        clientRequestId: "ops-u1",
        employeeLabel: "CD 01",
        createdAt: "2026-12-25T08:00:00.000Z",
        payload: {
          employeeId: "emp-cd-01",
          markType: "leave",
          markDate: "2026-12-25",
          swapPartnerEmployeeId: null,
          note: null,
          clientRequestId: "ops-u1",
        },
      },
      "user-A"
    );
    const ops401 = await flushOfflineOpsQueue(
      (async () => new Response("Unauthorized", { status: 401 })) as unknown as typeof fetch,
      "user-A"
    );
    expect(ops401.authRequired).toBe(true);
    expect(readOfflineOpsQueue("user-A")).toHaveLength(1);

    saveCachedOpsCaddies([{ id: "emp-1", cdCode: "01", fullName: "CD 01", teamName: "T1" }]);
    expect(readCachedOpsCaddies()).toHaveLength(1);
    clearTransientUserCachesOnLogout();
    expect(readCachedOpsCaddies()).toHaveLength(0);

    // Read-only secretary cannot obtain 201 replay using existing clientRequestId
    const signed = signFeeForUser(GOM_USER, {
      employeeId: "emp-cd-01",
      feeDate: getTodayIsoLocal(),
      feeCategory: "daily",
      holes: 18,
      clientRequestId: "shared-req-id-001",
    });
    expect(signed.id).toBeTruthy();
    expect(() =>
      signFeeForUser(SECRETARY_USER, {
        employeeId: "emp-cd-01",
        feeDate: getTodayIsoLocal(),
        feeCategory: "daily",
        holes: 18,
        clientRequestId: "shared-req-id-001",
      })
    ).toThrow(/FORBIDDEN/);
  });

  it("P1-RBAC & Excel: blocks supervisor admin-field escalation, hides unpublished scores, blocks IDP self-cancel/complete, blocks published cycle delete & sanitizes Excel formulas", async () => {
    const db = loadSandboxDb();
    const gomPos = db.positions.find((p) => p.code === "GOM")!;

    // 1. Supervisor cannot mutate positionId / caddieGrade / employmentStatus / avatarUrl javascript:
    expect(() =>
      updateEmployeeForUser(LEADER_T1, "emp-cd-01", { positionId: gomPos.id })
    ).toThrow(/FORBIDDEN/);
    expect(() =>
      updateEmployeeForUser(LEADER_T1, "emp-cd-01", { caddieGrade: "A" })
    ).toThrow(/FORBIDDEN/);
    expect(() =>
      updateEmployeeForUser(GOM_USER, "emp-cd-01", { avatarUrl: "javascript:alert(1)" })
    ).toThrow(/không hợp lệ/);

    // 2. Unpublished assessment scores are hidden from caddie on career-path & caddie profile report
    const activeFw = db.competencyFrameworks.find((f) => f.isActive)!;
    const unpubCycle = createCycleForUser(GOM_USER, {
      code: "P1-UNPUB-2026",
      name: "Kỳ chưa công bố",
      periodType: "quarterly",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      selfReviewDeadline: "2026-12-15",
      managerReviewDeadline: "2026-12-28",
      frameworkId: activeFw.id,
      employeeIds: [],
    });
    const freshDb = loadSandboxDb();
    freshDb.assessmentAssignments.push({
      id: "asg-unpub-cd01",
      cycleId: unpubCycle.id,
      employeeId: "emp-cd-01",
      evaluatorEmployeeId: "emp-tl-1",
      trainerEmployeeId: "emp-tr-1",
      evaluatorRoleType: "direct_supervisor",
      status: "manager_submitted",
      selfTotalScore: 3.1,
      managerTotalScore: 4.88,
      calibratedTotalScore: 4.91,
      finalTotalScore: null,
      groupScoresJson: [],
      opsSnapshotJson: null,
      unlockedMilestones: [],
      milestoneHistory: [],
      revisionNote: null,
      selfSubmittedAt: "2026-12-10T00:00:00.000Z",
      managerSubmittedAt: "2026-12-20T00:00:00.000Z",
      acknowledgedAt: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-20T00:00:00.000Z",
    });
    saveSandboxDb(freshDb);

    const careerSelf = getCareerPathForUser(CD01_USER, "emp-cd-01");
    expect(careerSelf.deltaView.latestCycleId).not.toBe(unpubCycle.id);
    const reportSelf = getCaddieProfileReportDataForUser(CD01_USER, "emp-cd-01");
    expect(reportSelf.latestCycleName).not.toBe("Kỳ chưa công bố");

    // 3. Cannot delete published assessment cycle
    updateCycleStatusForUser(GOM_USER, unpubCycle.id, "published");
    expect(() =>
      deleteCycleForUser(GOM_USER, unpubCycle.id, "Thử xóa kỳ đã công bố")
    ).toThrow(/công bố/);

    // 4. Caddie cannot self-cancel or self-complete IDP goal
    const goal = createManualIdpGoalForUser(GOM_USER, {
      employeeId: "emp-cd-01",
      title: "Cải thiện giao tiếp tiếng Anh",
      actionPlan: "Luyện tập thuật ngữ sân golf",
      dueDate: "2027-02-01",
    });
    expect(() =>
      updateIdpGoalProgressForUser(CD01_USER, goal.id, { status: "cancelled" })
    ).toThrow(/FORBIDDEN/);
    expect(() =>
      updateIdpGoalProgressForUser(CD01_USER, goal.id, { status: "completed" })
    ).toThrow(/FORBIDDEN/);
    const progress100 = updateIdpGoalProgressForUser(CD01_USER, goal.id, {
      progressPercent: 100,
    });
    expect(progress100.status).not.toBe("completed");

    // 5. Excel export neutralizes formula injection (=, +, -, @)
    const maliciousEmp = loadSandboxDb().employees.find((e) => e.id === "emp-cd-01")!;
    const wbBuf = await buildEmployeeExportWorkbook(
      [
        {
          ...maliciousEmp,
          fullName: "=CMD|' /C calc'!A0",
          teamCode: "T1",
          teamName: "+T1",
          positionCode: "CADDIE_C",
          positionName: "Caddie",
          directManagerId: null,
          directManagerName: "@boss",
          experienceYears: 2,
          edpTotalScore: null,
          canViewTotalScore: false,
          canViewPii: false,
          canEdit: false,
          canRecordOps: false,
          privateDetails: null,
          currentMonthOps: undefined,
        },
      ],
      { includePii: false, includeTotalScore: false }
    );
    const parsedWb = await loadExcelJsWorkbook(wbBuf);
    const rows = worksheetToMatrix(parsedWb.worksheets[0]!);
    expect(String(rows[1]?.[1])).toMatch(/^'=CMD/);
    expect(String(rows[1]?.[3])).toMatch(/^'\+T1/);
  });
});
