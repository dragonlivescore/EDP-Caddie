import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { selectAllRows } from "@/lib/data/supabase-snapshot";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import {
  canAccessAdminPortal,
  canViewEmployee,
} from "@/lib/rbac/permissions";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  compareVietnamese,
  getCdNameSearchRank,
  sortCdCodeAsc,
} from "@/lib/utils";

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  if (!canAccessAdminPortal(session)) {
    return NextResponse.json(
      { error: "Bạn không có quyền tìm kiếm nhân sự quản trị." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") || "").trim();
  const rawLimit = Number.parseInt(searchParams.get("limit") || "12", 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), 20)
    : 12;

  if (isPostgresConfigured() || isSupabaseConfigured()) {
    const client = isPostgresConfigured()
      ? getPostgresQueryClient()
      : ((await createSupabaseServerClient()) as unknown as SupabaseLikeClient | null);
    if (!client) {
      return NextResponse.json(
        { error: "Không thể kết nối cơ sở dữ liệu." },
        { status: 503 }
      );
    }

    const [empRows, teamRows, posRows] = await Promise.all([
      selectAllRows(client, "employees", {
        select:
          "id, employee_code, cd_code, full_name, full_name_normalized, employment_status, caddie_grade, team_id, position_id",
        orderBy: { column: "id", ascending: true },
      }),
      selectAllRows(client, "teams", {
        select: "id, code, name",
      }),
      selectAllRows(client, "positions", {
        select: "id, name",
      }),
    ]);

    const teamMap = new Map<string, { code: string; name: string }>();
    for (const t of teamRows) {
      if (typeof t.id === "string") {
        teamMap.set(t.id, {
          code: typeof t.code === "string" ? t.code : "",
          name: typeof t.name === "string" ? t.name : "",
        });
      }
    }
    const posMap = new Map<string, string>();
    for (const p of posRows) {
      if (typeof p.id === "string") {
        posMap.set(p.id, typeof p.name === "string" ? p.name : "");
      }
    }

    const matched: Array<{
      rank: number;
      id: string;
      cdCode: string | null;
      employeeCode: string;
      fullName: string;
      teamName: string | null;
      teamCode: string | null;
      positionName: string;
      caddieGrade: string | null;
      employmentStatus: string;
    }> = [];

    for (const r of empRows) {
      const id = typeof r.id === "string" ? r.id : "";
      const teamId = typeof r.team_id === "string" ? r.team_id : null;
      if (!id || !canViewEmployee(session, { id, teamId })) continue;

      const cdCode = typeof r.cd_code === "string" ? r.cd_code : null;
      const fullName = typeof r.full_name === "string" ? r.full_name : "";
      const fullNameNormalized =
        typeof r.full_name_normalized === "string"
          ? r.full_name_normalized
          : fullName;

      const rank = query
        ? getCdNameSearchRank({ cdCode, fullNameNormalized }, query)
        : 0;
      if (rank === null) continue;

      const team = teamId ? teamMap.get(teamId) : undefined;
      const posId = typeof r.position_id === "string" ? r.position_id : "";

      matched.push({
        rank,
        id,
        cdCode,
        employeeCode:
          typeof r.employee_code === "string" ? r.employee_code : "",
        fullName,
        teamName: team?.name ?? null,
        teamCode: team?.code ?? null,
        positionName: posMap.get(posId) ?? "",
        caddieGrade:
          typeof r.caddie_grade === "string" ? r.caddie_grade : null,
        employmentStatus:
          typeof r.employment_status === "string"
            ? r.employment_status
            : "active",
      });
    }

    matched.sort((a, b) => {
      if (query && a.rank !== b.rank) return a.rank - b.rank;
      const cdCmp = sortCdCodeAsc(a.cdCode, b.cdCode);
      if (cdCmp !== 0) return cdCmp;
      return compareVietnamese(a.fullName, b.fullName);
    });

    const data = matched.slice(0, limit).map((item) => ({
      id: item.id,
      cdCode: item.cdCode,
      employeeCode: item.employeeCode,
      fullName: item.fullName,
      teamName: item.teamName,
      teamCode: item.teamCode,
      positionName: item.positionName,
      caddieGrade: item.caddieGrade,
      employmentStatus: item.employmentStatus,
    }));

    return NextResponse.json({ data });
  }

  const employees = await getDataRepository().listEmployeesForUser(session, {
    search: query || undefined,
  });

  const data = employees.slice(0, limit).map((e) => ({
    id: e.id,
    cdCode: e.cdCode,
    employeeCode: e.employeeCode,
    fullName: e.fullName,
    teamName: e.teamName,
    teamCode: e.teamCode,
    positionName: e.positionName,
    caddieGrade: e.caddieGrade,
    employmentStatus: e.employmentStatus,
  }));

  return NextResponse.json({ data });
}
