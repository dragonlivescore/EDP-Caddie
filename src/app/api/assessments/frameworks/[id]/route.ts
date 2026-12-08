import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { handleAssessmentApiError } from "@/lib/assessments/http";
import { getAssessmentRepository } from "@/lib/assessments/provider";

const UpdateFrameworkSchema = z.object({
  name: z.string().min(3).max(180).optional(),
  description: z.string().max(500).optional(),
  isActive: z.boolean().optional(),
  groups: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(2).max(180).optional(),
        weightPercent: z.coerce.number().min(0).max(100),
        criteria: z
          .array(
            z.object({
              id: z.string().min(1),
              name: z.string().min(2).max(200).optional(),
              weightInGroup: z.coerce.number().positive().max(100).optional(),
              isRequired: z.boolean().optional(),
              allowNa: z.boolean().optional(),
              evaluatedByTrainer: z.boolean().optional(),
            })
          )
          .optional(),
      })
    )
    .optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateFrameworkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu khung năng lực không hợp lệ" },
        { status: 400 }
      );
    }
    const updated = await getAssessmentRepository().updateFrameworkForUser(
      session,
      id,
      parsed.data
    );
    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleAssessmentApiError(err);
  }
}
