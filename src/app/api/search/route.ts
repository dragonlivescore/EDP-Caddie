import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { canAccessAdminPortal } from "@/lib/rbac/permissions";

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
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
