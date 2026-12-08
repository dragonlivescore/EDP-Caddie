import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getTalentRepository } from "@/lib/talent/provider";

export async function GET(
  _request: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const { employeeId } = await context.params;
    const data = await getTalentRepository().getCareerPathForUser(
      session,
      employeeId
    );
    return NextResponse.json({ data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể tải Career Path";
    return NextResponse.json(
      { error: msg },
      { status: msg === "FORBIDDEN" ? 403 : 400 }
    );
  }
}
