import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getIdpRepository } from "@/lib/idp/provider";

const CriterionScoreSchema = z.object({
  code: z.string().min(1).max(32),
  groupCode: z.enum(["A", "B", "C", "E"]),
  label: z.string().min(2).max(200),
  score: z
    .union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === undefined ? null : v)),
});

const SubmitReportSchema = z.object({
  criterionScores: z.array(CriterionScoreSchema).max(50),
  followUpStatus: z.enum(["passed", "needs_follow_up", "failed"]).optional(),
  achievedNotes: z.string().max(1500).optional(),
  improvementNotes: z.string().max(1500).optional(),
  preTestScore: z.coerce.number().min(0).max(100).nullable().optional(),
  postTestScore: z.coerce.number().min(0).max(100).nullable().optional(),
  submit: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reportId: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const { reportId } = await context.params;
  try {
    const body = await request.json();
    const parsed = SubmitReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu phiếu báo cáo đào tạo không hợp lệ",
        },
        { status: 400 }
      );
    }
    const result = await getIdpRepository().submitTrainingSessionReportForUser(
      auth.session,
      reportId,
      parsed.data
    );
    return NextResponse.json({ data: result });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể lưu phiếu báo cáo đào tạo";
    const status =
      msg.includes("Chỉ ") || msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
