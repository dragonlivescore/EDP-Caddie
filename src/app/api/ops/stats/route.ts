import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { hasPermission } from "@/lib/rbac/permissions";

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  if (!hasPermission(session, "ops_records:read")) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem thống kê Phạt, Xin nghỉ, Đổi ca." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const employeeIdParam = searchParams.get("employeeId") || undefined;

  // CD chỉ được xem thống kê của chính mình
  if (
    session.primaryRole === "caddy_employee" &&
    employeeIdParam &&
    employeeIdParam !== session.employeeId
  ) {
    return NextResponse.json(
      { error: "Bạn chỉ được xem thống kê của chính mình." },
      { status: 403 }
    );
  }

  const data = await getDataRepository().getOpsStatisticsForUser(session, {
    month: searchParams.get("month") || undefined,
    fromDate: searchParams.get("fromDate") || undefined,
    toDate: searchParams.get("toDate") || undefined,
    teamId: searchParams.get("teamId") || undefined,
    employeeId:
      session.primaryRole === "caddy_employee"
        ? session.employeeId || undefined
        : employeeIdParam,
    search: searchParams.get("search") || undefined,
    includeVoided: searchParams.get("includeVoided") === "true",
  });

  return NextResponse.json({ data });
}
