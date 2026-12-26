import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { hasPermission } from "@/lib/rbac/permissions";
import type { PenaltyStatus } from "@/types/domain";

const VALID_PENALTY_STATUSES = new Set<PenaltyStatus>([
  "pending",
  "resolved",
  "report_submitted",
  "report_missing",
]);

const RecordPenaltySchema = z.object({
  employeeId: z.string().trim().min(1, "Vui lòng chọn CD"),
  incidentDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày mắc lỗi không hợp lệ (YYYY-MM-DD)"),
  violationContent: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập nội dung lỗi (tối thiểu 3 ký tự)")
    .max(500, "Nội dung lỗi tối đa 500 ký tự"),
  penaltyMode: z.enum(["days", "custom"]).optional(),
  penaltyDays: z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === "") return undefined;
      if (typeof val === "string") {
        const normalized = val.trim().replace(",", ".");
        return normalized === "" ? undefined : Number(normalized);
      }
      return val;
    },
    z
      .number({ message: "Số ngày bị phạt phải là số hợp lệ" })
      .finite("Số ngày bị phạt không hợp lệ")
      .min(0, "Số ngày bị phạt không được âm")
      .max(365, "Số ngày bị phạt tối đa 365 ngày")
      .optional()
  ),
  customHandling: z.string().trim().max(400).nullable().optional(),
  violationStatus: z
    .enum(["pending", "resolved", "report_submitted", "report_missing"])
    .optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  clientRequestId: z.string().trim().min(4).max(100).nullable().optional(),
});

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!hasPermission(session, "ops_records:read")) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem danh sách biên bản phạt." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const employeeIdParam = searchParams.get("employeeId") || undefined;

    if (
      session.primaryRole === "caddy_employee" &&
      employeeIdParam &&
      employeeIdParam !== session.employeeId
    ) {
      return NextResponse.json(
        { error: "Bạn chỉ được xem biên bản phạt của chính mình." },
        { status: 403 }
      );
    }

    const statusParam = searchParams.get("status");
    const status: PenaltyStatus | "all" =
      statusParam && VALID_PENALTY_STATUSES.has(statusParam as PenaltyStatus)
        ? (statusParam as PenaltyStatus)
        : "all";

    const data = await getDataRepository().listPenaltiesForUser(session, {
      search: searchParams.get("search") || undefined,
      status,
      teamId: searchParams.get("teamId") || undefined,
      employeeId:
        session.primaryRole === "caddy_employee"
          ? session.employeeId || undefined
          : employeeIdParam,
      month: searchParams.get("month") || undefined,
      fromDate: searchParams.get("fromDate") || undefined,
      toDate: searchParams.get("toDate") || undefined,
      includeVoided: searchParams.get("includeVoided") === "true",
    });

    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể tải danh sách phạt";
    const status =
      msg.startsWith("FORBIDDEN") || msg.includes("không có quyền") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  if (!hasPermission(session, "ops_records:write")) {
    return NextResponse.json(
      {
        error:
          "Bạn không có quyền ghi nhận biên bản phạt (chỉ Tổ trưởng, Caddie Assistant, CD Master, GOM hoặc Admin).",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = RecordPenaltySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu phạt không hợp lệ" },
        { status: 400 }
      );
    }

    const created = await getDataRepository().recordPenaltyForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể ghi nhận phạt";
    const isForbidden =
      msg.startsWith("FORBIDDEN") || msg.includes("không có quyền");
    const isNotFound = msg.includes("Không tìm thấy");
    const isTransientServer =
      msg.startsWith("Lỗi đọc dữ liệu") ||
      msg.startsWith("Lỗi ghi dữ liệu") ||
      msg.startsWith("Lỗi cập nhật") ||
      msg.includes("Chưa xác thực phiên Supabase") ||
      msg.includes("fetch failed") ||
      msg.includes("ECONNREFUSED") ||
      msg.includes("timeout");
    const status = isForbidden
      ? 403
      : isNotFound
        ? 404
        : isTransientServer
          ? 503
          : 400;
    return NextResponse.json(
      {
        error: isTransientServer
          ? "Hệ thống dữ liệu đang bận, vui lòng thử lại sau giây lát."
          : msg.replace(/^FORBIDDEN:\s*/, ""),
      },
      { status }
    );
  }
}
