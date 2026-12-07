import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import {
  cloneFrameworkVersionForUser,
  listFrameworksForUser,
} from "@/lib/assessments/repository";

const CloneFrameworkSchema = z.object({
  sourceFrameworkId: z.string().min(1),
  versionLabel: z.string().min(1, "Vui lòng nhập phiên bản mới (VD: v1.1)").max(20),
  name: z.string().max(180).optional(),
});

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const data = listFrameworksForUser(session);
    return NextResponse.json({ data });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = CloneFrameworkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }
    const created = cloneFrameworkVersionForUser(
      session,
      parsed.data.sourceFrameworkId,
      {
        versionLabel: parsed.data.versionLabel,
        name: parsed.data.name,
      }
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
