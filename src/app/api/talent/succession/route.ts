import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getTalentRepository } from "@/lib/talent/provider";

const NominateSchema = z.object({
  targetPositionCode: z.enum(["TEAM_LEADER", "CADDIE_SUPERVISOR", "CADDIE_MASTER"]),
  targetTeamId: z.string().nullable().optional(),
  candidateEmployeeId: z.string().min(1, "Vui lòng chọn ứng viên"),
  readiness: z.enum(["ready_now", "ready_1_2_years", "developing"]),
  notes: z.string().max(500).nullable().optional(),
});

const ReviewSchema = z.object({
  planId: z.string().min(1),
  decision: z.enum(["approved", "rejected"]),
  note: z.string().max(500).optional(),
});

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const data = await getTalentRepository().getSuccessionOverviewForUser(session);
    return NextResponse.json({ data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể tải kế nhiệm";
    return NextResponse.json(
      { error: msg === "FORBIDDEN" ? "Chỉ GOM & CD Master mới được xem Kế hoạch kế nhiệm." : msg },
      { status: msg === "FORBIDDEN" ? 403 : 400 }
    );
  }
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = NominateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu đề cử không hợp lệ" },
        { status: 400 }
      );
    }
    const data = await getTalentRepository().nominateSuccessionCandidateForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể đề cử kế nhiệm";
    return NextResponse.json(
      { error: msg },
      { status: msg === "FORBIDDEN" ? 403 : 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = ReviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu phê duyệt không hợp lệ" },
        { status: 400 }
      );
    }
    const data = await getTalentRepository().reviewSuccessionPlanForUser(
      session,
      parsed.data.planId,
      parsed.data.decision,
      parsed.data.note
    );
    return NextResponse.json({ data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể phê duyệt kế nhiệm";
    const status = msg.includes("Chỉ GOM") || msg === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
