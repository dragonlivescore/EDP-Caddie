import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getTalentRepository } from "@/lib/talent/provider";

const SavePotentialSchema = z.object({
  employeeId: z.string().min(1),
  cycleId: z.string().nullable().optional(),
  criteriaScores: z.object({
    POT1: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    POT2: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    POT3: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    POT4: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    POT5: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    POT6: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    POT7: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    POT8: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  }),
  notes: z.string().max(500).nullable().optional(),
});

const MoveNineBoxSchema = z.object({
  employeeId: z.string().min(1),
  toBoxCode: z.enum(["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9"]),
  reason: z.string().min(5, "Vui lòng nhập lý do điều chỉnh (tối thiểu 5 ký tự)").max(400),
});

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const data = await getTalentRepository().getNineBoxOverviewForUser(session, {
      teamId: searchParams.get("teamId") || undefined,
      grade: searchParams.get("grade") || undefined,
      search: searchParams.get("search") || undefined,
    });
    return NextResponse.json({ data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể tải 9-Box";
    return NextResponse.json(
      { error: msg === "FORBIDDEN" ? "Chỉ GOM & CD Master mới có quyền xem 9-Box." : msg },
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
    const parsed = SavePotentialSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu Potential không hợp lệ" },
        { status: 400 }
      );
    }
    const data = await getTalentRepository().savePotentialAssessmentForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể lưu Potential";
    return NextResponse.json(
      { error: msg === "FORBIDDEN" ? "Chỉ GOM & CD Master mới có quyền thao tác 9-Box." : msg },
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
    const parsed = MoveNineBoxSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu di chuyển ô không hợp lệ" },
        { status: 400 }
      );
    }
    const data = await getTalentRepository().moveNineBoxPlacementForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể di chuyển ô 9-Box";
    return NextResponse.json(
      { error: msg === "FORBIDDEN" ? "Chỉ GOM & CD Master mới có quyền thao tác 9-Box." : msg },
      { status: msg === "FORBIDDEN" ? 403 : 400 }
    );
  }
}
