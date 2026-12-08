import { afterEach, describe, expect, it } from "vitest";
import {
  formatCompetencyGroupLabel,
  formatCompetencyGroupShortCode,
  formatCriterionDisplayCode,
} from "@/lib/assessments/scoring";
import {
  getEmployeeDetailForUser,
  loadSandboxDb,
  listProfileChangeRequestsForUser,
  recordAttendanceMarkForUser,
  recordPenaltyForUser,
  reviewProfileChangeRequestForUser,
  runWithDbSnapshot,
  submitProfileChangeRequestForUser,
} from "@/lib/data/repository";
import { generateSandboxDatabase } from "@/lib/data/seed-200";
import {
  attendanceMarkToRow,
  auditLogToRow,
  employeeToRow,
  penaltyRecordToRow,
  privateDetailsToRow,
  reportingLineToRow,
  type SqlRow,
} from "@/lib/data/supabase-mappers";
import { SupabaseDataRepository } from "@/lib/data/supabase-repository";
import {
  clearOfflineOpsQueue,
  enqueueOfflineOpsItem,
  flushOfflineOpsQueue,
  readOfflineOpsQueue,
} from "@/lib/offline/ops-queue";
import {
  canEditEmployee,
  canEditPii,
  canViewEmployee,
  canViewPii,
  canViewTalent9Box,
  canViewTotalScore,
  canWriteOpsForEmployee,
} from "@/lib/rbac/permissions";
import type {
  SupabaseLikeClient,
  SupabaseQueryBuilder,
  SupabaseQueryResult,
} from "@/lib/supabase/query-client";
import type { RoleCode, SessionUser, UserAccount } from "@/types/domain";

function toSessionUser(
  u: UserAccount,
  mode: "sandbox" | "supabase" = "sandbox"
): SessionUser {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    roles: u.roles,
    primaryRole: u.roles[0],
    scopedTeamIds: u.scopedTeamIds,
    employeeId: u.employeeId,
    mode,
  };
}

function resolveActors(mode: "sandbox" | "supabase" = "sandbox") {
  const db = loadSandboxDb();
  const findByRole = (role: RoleCode) => {
    const u = db.users.find((acc) => acc.roles.includes(role));
    if (!u) throw new Error(`Missing demo user for role ${role}`);
    return toSessionUser(u, mode);
  };

  const gom = findByRole("gom");
  const master = findByRole("caddy_master");
  const supervisor = findByRole("caddy_supervisor");
  const assistant = findByRole("caddy_assistant");
  const trainer = findByRole("caddy_trainer");
  const sysAdmin = findByRole("system_admin");
  const cdUser = findByRole("caddy_employee");

  const cdEmployee = db.employees.find((e) => e.id === cdUser.employeeId)!;
  const cdTeamId = cdEmployee.teamId!;

  // Ensure supervisor scoped to cdTeamId (or build a team-matching supervisor session)
  const scopedSupervisor: SessionUser = {
    ...supervisor,
    scopedTeamIds: [cdTeamId],
  };

  const otherTeam = db.teams.find(
    (t) => t.teamType === "caddie_squad" && t.id !== cdTeamId
  )!;
  const otherSupervisor: SessionUser = {
    ...supervisor,
    id: "usr-other-sup",
    email: "other.sup@edpcaddie.vn",
    fullName: "Tổ trưởng Tổ khác",
    scopedTeamIds: [otherTeam.id],
    employeeId: "emp-other-sup",
  };

  const sameTeamOtherCdEmp = db.employees.find(
    (e) =>
      e.teamId === cdTeamId &&
      e.id !== cdEmployee.id &&
      e.cdCode &&
      e.employmentStatus !== "resigned"
  )!;
  const otherCdSession: SessionUser = {
    id: "usr-other-cd",
    email: "othercd@edpcaddie.vn",
    fullName: sameTeamOtherCdEmp.fullName,
    roles: ["caddy_employee"],
    primaryRole: "caddy_employee",
    scopedTeamIds: [],
    employeeId: sameTeamOtherCdEmp.id,
    mode,
  };

  const otherTeamCdEmp = db.employees.find(
    (e) =>
      e.teamId === otherTeam.id &&
      e.cdCode &&
      e.employmentStatus !== "resigned"
  )!;

  return {
    db,
    gom,
    master,
    supervisor: scopedSupervisor,
    otherSupervisor,
    assistant,
    trainer,
    sysAdmin,
    cdUser,
    cdEmployee,
    otherCdSession,
    otherTeamCdEmp,
  };
}

type TableStore = Map<string, SqlRow[]>;

class FakeQueryBuilder implements SupabaseQueryBuilder<SqlRow> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: SqlRow | SqlRow[] | null = null;
  private conflictCols: string[] = ["id"];
  private filters: Array<(row: SqlRow) => boolean> = [];
  private orderCol: string | null = null;
  private orderAsc = true;
  private limitCount: number | null = null;

  constructor(
    private readonly store: TableStore,
    private readonly table: string
  ) {}

  private getRows(): SqlRow[] {
    if (!this.store.has(this.table)) {
      this.store.set(this.table, []);
    }
    return this.store.get(this.table) as SqlRow[];
  }

  select(_columns?: string): SupabaseQueryBuilder<SqlRow> {
    void _columns;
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

  upsert(
    values: SqlRow | SqlRow[],
    options?: { onConflict?: string }
  ): SupabaseQueryBuilder<SqlRow> {
    this.op = "upsert";
    this.payload = values;
    if (options?.onConflict) {
      this.conflictCols = options.onConflict.split(",").map((s) => s.trim());
    }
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

  order(
    column: string,
    options?: { ascending?: boolean }
  ): SupabaseQueryBuilder<SqlRow> {
    this.orderCol = column;
    this.orderAsc = options?.ascending ?? true;
    return this;
  }

  limit(count: number): SupabaseQueryBuilder<SqlRow> {
    this.limitCount = count;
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

    if (this.op === "upsert") {
      const list = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const out: SqlRow[] = [];
      for (const item of list) {
        const cloned = structuredClone(item);
        const idx = rows.findIndex((existing) =>
          this.conflictCols.every((col) => existing[col] === cloned[col])
        );
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...cloned };
          out.push(structuredClone(rows[idx]));
        } else {
          rows.push(cloned);
          out.push(cloned);
        }
      }
      return { data: out, error: null };
    }

    if (this.op === "update") {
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

    if (this.op === "delete") {
      const kept: SqlRow[] = [];
      const deleted: SqlRow[] = [];
      for (const row of rows) {
        if (this.filters.every((fn) => fn(row))) {
          deleted.push(row);
        } else {
          kept.push(row);
        }
      }
      this.store.set(this.table, kept);
      return { data: deleted, error: null };
    }

    let result = rows.filter((row) => this.filters.every((fn) => fn(row)));
    if (this.orderCol) {
      const col = this.orderCol;
      const asc = this.orderAsc;
      result = [...result].sort((a, b) => {
        const av = a[col];
        const bv = b[col];
        if (typeof av === "number" && typeof bv === "number") {
          return asc ? av - bv : bv - av;
        }
        return asc
          ? String(av ?? "").localeCompare(String(bv ?? ""))
          : String(bv ?? "").localeCompare(String(av ?? ""));
      });
    }
    if (this.limitCount !== null) {
      result = result.slice(0, this.limitCount);
    }
    return { data: result.map((r) => structuredClone(r)), error: null };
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

function createSeededMockSupabase(): {
  client: SupabaseLikeClient;
  tables: TableStore;
} {
  const seed = generateSandboxDatabase();
  const tables: TableStore = new Map();

  tables.set(
    "departments",
    seed.departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description ?? null,
    }))
  );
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
  tables.set(
    "positions",
    seed.positions.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      track: p.track,
      level_order: p.levelOrder,
      is_key_succession_role: p.isKeySuccessionRole,
      is_in_career_path: p.isInCareerPath,
      description: p.description ?? null,
    }))
  );
  tables.set(
    "users",
    seed.users.map((u) => ({
      id: u.id,
      email: u.email,
      full_name: u.fullName,
      is_active: u.isActive,
      last_login_at: u.lastLoginAt,
      created_at: u.createdAt,
    }))
  );
  tables.set(
    "user_roles",
    seed.users.flatMap<SqlRow>((u) =>
      u.roles.flatMap<SqlRow>((role) =>
        role === "caddy_supervisor" && u.scopedTeamIds.length > 0
          ? u.scopedTeamIds.map((teamId) => ({
              user_id: u.id,
              scope_team_id: teamId,
              roles: { code: role },
            }))
          : [{ user_id: u.id, scope_team_id: null, roles: { code: role } }]
      )
    )
  );
  tables.set("employees", seed.employees.map(employeeToRow));
  tables.set(
    "employee_private_details",
    seed.privateDetails.map(privateDetailsToRow)
  );
  tables.set("reporting_lines", seed.reportingLines.map(reportingLineToRow));
  tables.set("penalty_records", seed.penaltyRecords.map(penaltyRecordToRow));
  tables.set("penalty_supplements", []);
  tables.set("attendance_marks", seed.attendanceMarks.map(attendanceMarkToRow));
  tables.set("audit_logs", seed.auditLogs.map(auditLogToRow));
  tables.set("notifications", []);
  tables.set("profile_change_requests", []);

  const client: SupabaseLikeClient = {
    from(table: string) {
      return new FakeQueryBuilder(tables, table);
    },
  };

  return { client, tables };
}

describe("Phase 6 — Competency Group Display, Self-Service C7, Offline C5 & Master RBAC Matrix", () => {
  afterEach(() => {
    if ("window" in globalThis) {
      delete (globalThis as { window?: unknown }).window;
    }
  });

  it("maps internal A/B/C/E competency codes to Nhóm 1–4 & N1–N4 without touching Caddie grade codes", () => {
    expect(formatCompetencyGroupShortCode("A")).toBe("N1");
    expect(formatCompetencyGroupShortCode("B")).toBe("N2");
    expect(formatCompetencyGroupShortCode("C")).toBe("N3");
    expect(formatCompetencyGroupShortCode("E")).toBe("N4");

    expect(formatCompetencyGroupLabel("A")).toContain("Nhóm 1");
    expect(formatCompetencyGroupLabel("C")).toContain("Nhóm 3");
    expect(formatCompetencyGroupLabel("E")).toContain("Nhóm 4");

    expect(formatCriterionDisplayCode("A1")).toBe("1.1");
    expect(formatCriterionDisplayCode("B5")).toBe("2.5");
    expect(formatCriterionDisplayCode("C4")).toBe("3.4");
    expect(formatCriterionDisplayCode("E3")).toBe("4.3");
  });

  it("enforces C7 Self-Service workflow, team scope, and SoD in Sandbox mode", () => {
    runWithDbSnapshot(generateSandboxDatabase(), () => {
      const {
        db,
        gom,
        master,
        supervisor,
        otherSupervisor,
        cdUser,
        cdEmployee,
        otherCdSession,
      } = resolveActors();

      const created = submitProfileChangeRequestForUser(cdUser, {
        requestedFields: {
          phone: "0988777666",
          educationLevel: "Đại học Ngoại ngữ",
          personalityTags: ["Nhanh nhẹn", "Chu đáo"],
        },
        note: "Cập nhật SĐT mới và bằng cấp",
      });

      expect(created.status).toBe("pending");
      expect(created.requestedFields.phone).toBe("0988777666");
      expect(created.requestedFields.educationLevel).toBe("Đại học Ngoại ngữ");

      // Visibility matrix: requester, team supervisor, CD Master & GOM see it; other-team supervisor & other CD cannot
      expect(
        listProfileChangeRequestsForUser(cdUser).some((r) => r.id === created.id)
      ).toBe(true);
      expect(
        listProfileChangeRequestsForUser(supervisor).some(
          (r) => r.id === created.id
        )
      ).toBe(true);
      expect(
        listProfileChangeRequestsForUser(master).some((r) => r.id === created.id)
      ).toBe(true);
      expect(
        listProfileChangeRequestsForUser(gom).some((r) => r.id === created.id)
      ).toBe(true);
      expect(
        listProfileChangeRequestsForUser(otherSupervisor).some(
          (r) => r.id === created.id
        )
      ).toBe(false);
      expect(
        listProfileChangeRequestsForUser(otherCdSession).some(
          (r) => r.id === created.id
        )
      ).toBe(false);

      // Segregation of Duties: CD cannot self-approve; other-team supervisor cannot approve
      expect(() =>
        reviewProfileChangeRequestForUser(cdUser, created.id, {
          action: "approve",
        })
      ).toThrow(/không có quyền duyệt/);

      expect(() =>
        reviewProfileChangeRequestForUser(otherSupervisor, created.id, {
          action: "approve",
        })
      ).toThrow(/không có quyền duyệt/);

      // Same-team supervisor approves -> employee profile + PII + requester notification updated
      const approved = reviewProfileChangeRequestForUser(supervisor, created.id, {
        action: "approve",
        reviewNote: "Đã xác nhận giấy tờ",
      });
      expect(approved.status).toBe("approved");

      const updatedDetail = getEmployeeDetailForUser(master, cdEmployee.id)!;
      expect(updatedDetail.employee.privateDetails?.phone).toBe("0988777666");
      expect(updatedDetail.employee.educationLevel).toBe("Đại học Ngoại ngữ");
      expect(updatedDetail.employee.personalityTags).toEqual([
        "Nhanh nhẹn",
        "Chu đáo",
      ]);

      const requesterNotif = db.notifications.find(
        (n) =>
          n.userId === cdUser.id && n.dedupeKey === `profile_req_review:${created.id}`
      );
      expect(requesterNotif).toBeTruthy();

      // Reject flow requires reason >= 3 chars
      const secondReq = submitProfileChangeRequestForUser(cdUser, {
        requestedFields: { address: "Đồ Sơn, Hải Phòng" },
      });
      expect(() =>
        reviewProfileChangeRequestForUser(master, secondReq.id, {
          action: "reject",
          reviewNote: "no",
        })
      ).toThrow(/tối thiểu 3 ký tự/);

      const rejected = reviewProfileChangeRequestForUser(master, secondReq.id, {
        action: "reject",
        reviewNote: "Vui lòng ghi rõ số nhà",
      });
      expect(rejected.status).toBe("rejected");
    });
  });

  it("enforces C7 Self-Service and C5 clientRequestId idempotency via SupabaseDataRepository", async () => {
    const { client, tables } = createSeededMockSupabase();
    const repo = new SupabaseDataRepository(async () => client);
    const { master, supervisor, cdUser, cdEmployee } = runWithDbSnapshot(
      generateSandboxDatabase(),
      () => resolveActors("supabase")
    );

    const submitted = await repo.submitProfileChangeRequestForUser(cdUser, {
      requestedFields: {
        phone: "0911222333",
        educationLevel: "Cử nhân Golf",
      },
      note: "Supabase parity check",
    });
    expect(tables.get("profile_change_requests")?.length).toBe(1);

    const listedBySupervisor = await repo.listProfileChangeRequestsForUser(
      supervisor
    );
    expect(listedBySupervisor.some((r) => r.id === submitted.id)).toBe(true);

    // Approve via CD Master -> persists request status + PII + employee educationLevel
    const approved = await repo.reviewProfileChangeRequestForUser(
      master,
      submitted.id,
      { action: "approve" }
    );
    expect(approved.status).toBe("approved");
    const empRow = tables
      .get("employees")
      ?.find((r) => r.id === cdEmployee.id);
    expect(empRow?.education_level).toBe("Cử nhân Golf");
    const piiRow = tables
      .get("employee_private_details")
      ?.find((r) => r.employee_id === cdEmployee.id);
    expect(piiRow?.phone).toBe("0911222333");

    // C5 idempotency in SupabaseDataRepository
    const beforePenCount = tables.get("penalty_records")?.length ?? 0;
    const penKey = "offline-pen-supa-001";
    const firstPen = await repo.recordPenaltyForUser(supervisor, {
      employeeId: cdEmployee.id,
      incidentDate: "2026-12-01",
      violationContent: "Đi trễ họp đầu ca",
      penaltyMode: "days",
      penaltyDays: 1,
      clientRequestId: penKey,
    });
    const replayPen = await repo.recordPenaltyForUser(supervisor, {
      employeeId: cdEmployee.id,
      incidentDate: "2026-12-01",
      violationContent: "Đi trễ họp đầu ca",
      penaltyMode: "days",
      penaltyDays: 1,
      clientRequestId: penKey,
    });
    expect(replayPen.id).toBe(firstPen.id);
    expect(tables.get("penalty_records")?.length).toBe(beforePenCount + 1);
  });

  it("enforces C5 idempotency in Sandbox and flushes offline queue cleanly", async () => {
    const { supervisor, cdEmployee } = runWithDbSnapshot(
      generateSandboxDatabase(),
      () => {
        const res = resolveActors();
        const penCountBefore = res.db.penaltyRecords.length;
        const attCountBefore = res.db.attendanceMarks.length;

        const p1 = recordPenaltyForUser(res.supervisor, {
          employeeId: res.cdEmployee.id,
          incidentDate: "2026-12-02",
          violationContent: "Thiếu bảng tên khi lên tee",
          penaltyMode: "days",
          penaltyDays: 0.5,
          clientRequestId: "c5-pen-key-01",
        });
        const p2 = recordPenaltyForUser(res.supervisor, {
          employeeId: res.cdEmployee.id,
          incidentDate: "2026-12-02",
          violationContent: "Thiếu bảng tên khi lên tee",
          penaltyMode: "days",
          penaltyDays: 0.5,
          clientRequestId: "c5-pen-key-01",
        });
        expect(p2.id).toBe(p1.id);
        expect(res.db.penaltyRecords.length).toBe(penCountBefore + 1);

        const a1 = recordAttendanceMarkForUser(res.supervisor, {
          employeeId: res.cdEmployee.id,
          markType: "leave",
          markDate: "2026-12-03",
          note: "Nghỉ phép việc gia đình",
          clientRequestId: "c5-att-key-01",
        });
        const a2 = recordAttendanceMarkForUser(res.supervisor, {
          employeeId: res.cdEmployee.id,
          markType: "leave",
          markDate: "2026-12-03",
          note: "Nghỉ phép việc gia đình",
          clientRequestId: "c5-att-key-01",
        });
        expect(a2.id).toBe(a1.id);
        expect(res.db.attendanceMarks.length).toBe(attCountBefore + 1);
        return res;
      }
    );
    void supervisor;

    // Test localStorage offline queue + sequential replay
    const storageMap = new Map<string, string>();
    (globalThis as unknown as { window: { localStorage: Storage } }).window = {
      localStorage: {
        get length() {
          return storageMap.size;
        },
        clear: () => storageMap.clear(),
        key: (index: number) => Array.from(storageMap.keys())[index] ?? null,
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storageMap.set(k, v);
        },
        removeItem: (k: string) => {
          storageMap.delete(k);
        },
      },
    };

    clearOfflineOpsQueue();
    enqueueOfflineOpsItem({
      kind: "penalty",
      clientRequestId: "q-1",
      employeeLabel: "CD 01",
      createdAt: "2026-12-03T07:00:00Z",
      payload: {
        employeeId: cdEmployee.id,
        incidentDate: "2026-12-03",
        violationContent: "Lỗi kiểm thử offline",
        penaltyMode: "days",
        penaltyDays: 1,
        customHandling: null,
        notes: null,
        clientRequestId: "q-1",
      },
    });
    enqueueOfflineOpsItem({
      kind: "attendance",
      clientRequestId: "q-2",
      employeeLabel: "CD 01",
      createdAt: "2026-12-03T07:01:00Z",
      payload: {
        employeeId: cdEmployee.id,
        markType: "leave",
        markDate: "2026-12-04",
        swapPartnerEmployeeId: null,
        note: "Offline leave",
        clientRequestId: "q-2",
      },
    });
    expect(readOfflineOpsQueue().length).toBe(2);

    let callCount = 0;
    const mockFetch = async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(JSON.stringify({ data: { id: "ok" } }), {
          status: 201,
        });
      }
      throw new TypeError("Network offline again");
    };

    const res1 = await flushOfflineOpsQueue(mockFetch as typeof fetch);
    expect(res1).toEqual({ synced: 1, failed: 0, remaining: 1 });
    expect(readOfflineOpsQueue().map((i) => i.clientRequestId)).toEqual(["q-2"]);

    const res2 = await flushOfflineOpsQueue(
      (async () =>
        new Response(JSON.stringify({ data: { id: "ok2" } }), {
          status: 201,
        })) as typeof fetch
    );
    expect(res2).toEqual({ synced: 1, failed: 0, remaining: 0 });
    expect(readOfflineOpsQueue().length).toBe(0);
  });

  it("enforces the Master Test Plan 7-role RBAC permission & SoD matrix", () => {
    runWithDbSnapshot(generateSandboxDatabase(), () => {
      const {
        gom,
        master,
        supervisor,
        assistant,
        trainer,
        sysAdmin,
        cdUser,
        cdEmployee,
        otherTeamCdEmp,
      } = resolveActors();

      // 1. 9-Box restricted strictly to GOM & CD Master
      expect(canViewTalent9Box(gom)).toBe(true);
      expect(canViewTalent9Box(master)).toBe(true);
      expect(canViewTalent9Box(supervisor)).toBe(false);
      expect(canViewTalent9Box(assistant)).toBe(false);
      expect(canViewTalent9Box(trainer)).toBe(false);
      expect(canViewTalent9Box(sysAdmin)).toBe(false);
      expect(canViewTalent9Box(cdUser)).toBe(false);

      // 2. PII view/edit boundaries
      expect(canViewPii(gom, cdEmployee)).toBe(true);
      expect(canEditPii(gom)).toBe(true);
      expect(canViewPii(master, cdEmployee)).toBe(true);
      expect(canEditPii(master)).toBe(true);
      expect(canViewPii(supervisor, cdEmployee)).toBe(false);
      expect(canViewPii(assistant, cdEmployee)).toBe(false);
      expect(canViewPii(trainer, cdEmployee)).toBe(false);
      expect(canViewPii(cdUser, cdEmployee)).toBe(true); // own profile
      expect(canViewPii(cdUser, otherTeamCdEmp)).toBe(false);

      // 3. Employee directory view/edit + team isolation + SoD
      expect(canViewEmployee(supervisor, cdEmployee)).toBe(true);
      expect(canEditEmployee(supervisor, cdEmployee)).toBe(true);
      expect(canViewEmployee(supervisor, otherTeamCdEmp)).toBe(false);
      expect(canEditEmployee(supervisor, otherTeamCdEmp)).toBe(false);
      expect(
        canEditEmployee(supervisor, {
          id: supervisor.employeeId!,
          teamId: supervisor.scopedTeamIds[0],
        })
      ).toBe(false); // SoD
      expect(canViewEmployee(assistant, cdEmployee)).toBe(true);
      expect(canEditEmployee(assistant, cdEmployee)).toBe(false);
      expect(canEditEmployee(trainer, cdEmployee)).toBe(false);

      // 4. Total EDP score visibility (per v3.1: Assistant & Trainer can view score/star, while PII & 9-Box stay hidden)
      expect(canViewTotalScore(gom, cdEmployee)).toBe(true);
      expect(canViewTotalScore(master, cdEmployee)).toBe(true);
      expect(canViewTotalScore(supervisor, cdEmployee)).toBe(true);
      expect(canViewTotalScore(supervisor, otherTeamCdEmp)).toBe(false);
      expect(canViewTotalScore(assistant, cdEmployee)).toBe(true);
      expect(canViewTotalScore(trainer, cdEmployee)).toBe(true);
      expect(canViewTotalScore(cdUser, cdEmployee)).toBe(true);
      expect(canViewTotalScore(cdUser, otherTeamCdEmp)).toBe(false);

      // 5. Ops write permissions (Supervisor team-scoped; Assistant/Master/GOM all; Trainer/CD false)
      expect(canWriteOpsForEmployee(supervisor, cdEmployee)).toBe(true);
      expect(canWriteOpsForEmployee(supervisor, otherTeamCdEmp)).toBe(false);
      expect(canWriteOpsForEmployee(assistant, cdEmployee)).toBe(true);
      expect(canWriteOpsForEmployee(assistant, otherTeamCdEmp)).toBe(true);
      expect(canWriteOpsForEmployee(trainer, cdEmployee)).toBe(false);
      expect(canWriteOpsForEmployee(cdUser, cdEmployee)).toBe(false);
    });
  });
});
