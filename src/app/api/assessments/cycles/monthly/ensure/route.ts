import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const EnsureMonthlySchema = z.object({
  periodKey: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Kỳ tháng phải có định dạng YYYY-MM hợp lệ (01–12)")
    .nullable()
    .optional(),
});

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = EnsureMonthlySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Kỳ tháng không hợp lệ" },
        { status: 400 }
      );
    }
    const repo = getAssessmentRepository();
    const cycle = await repo.ensureMonthlyCycleForUser(
      session,
      parsed.data.periodKey ?? null
    );
    const assignments = await repo.listAssignmentsForCycle(session, cycle.id);
    return NextResponse.json({ data: { cycle, assignments } });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
