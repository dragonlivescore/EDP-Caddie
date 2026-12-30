import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { loadSandboxDb } from "@/lib/data/repository";
import { getFeeRepository } from "@/lib/fees/provider";
import { VALID_FEE_HOLES } from "@/lib/fees/period";
import { canSignSelfFee, hasPermission } from "@/lib/rbac/permissions";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { formatDateVi, isValidIsoCalendarDate } from "@/lib/utils";
import type { FeeCategory } from "@/types/domain";

const SignFeeSchema = z.object({
  employeeId: z.string().trim().min(1).optional(),
  cdCode: z.string().trim().min(1).max(20).optional(),
  feeDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày phục vụ không hợp lệ (YYYY-MM-DD)")
    .refine((v) => isValidIsoCalendarDate(v), {
      message: "Ngày phục vụ không tồn tại trên lịch dương.",
    }),
  feeCategory: z.enum(["daily", "booking", "night", "booking_night"]),
  holes: z.coerce
    .number()
    .refine((v) => VALID_FEE_HOLES.has(v), {
      message:
        "Số hố không hợp lệ (chỉ chấp nhận 9, 18, 27, 36, 45, 54, 63 hoặc 72 hố).",
    }),
  note: z.string().max(300).nullable().optional(),
  guestName: z.string().trim().max(120).nullable().optional(),
  bdcLast4: z
    .string()
    .trim()
    .max(4, "4 số cuối BDC tối đa 4 chữ số")
    .refine((v) => v === "" || /^\d{1,4}$/.test(v), {
      message: "4 số cuối BDC chỉ gồm chữ số.",
    })
    .nullable()
    .optional(),
  cartNumber: z.string().trim().max(32).nullable().optional(),
  clientRequestId: z.string().trim().min(4).max(100).nullable().optional(),
});

const UpdateFeeSchema = z.object({
  entryId: z.string().trim().min(1, "Thiếu mã lượt ký fee cần chỉnh sửa"),
  feeDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày phục vụ không hợp lệ (YYYY-MM-DD)")
    .refine((v) => isValidIsoCalendarDate(v), {
      message: "Ngày phục vụ không tồn tại trên lịch dương.",
    }),
  feeCategory: z.enum(["daily", "booking", "night", "booking_night"]),
  holes: z.coerce.number().refine((v) => VALID_FEE_HOLES.has(v), {
    message:
      "Số hố không hợp lệ (chỉ chấp nhận 9, 18, 27, 36, 45, 54, 63 hoặc 72 hố).",
  }),
  note: z.string().max(300).nullable().optional(),
  guestName: z.string().trim().max(120).nullable().optional(),
  bdcLast4: z
    .string()
    .trim()
    .max(4, "4 số cuối BDC tối đa 4 chữ số")
    .refine((v) => v === "" || /^\d{1,4}$/.test(v), {
      message: "4 số cuối BDC chỉ gồm chữ số.",
    })
    .nullable()
    .optional(),
  cartNumber: z.string().trim().max(32).nullable().optional(),
});

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val: string): boolean {
  return UUID_REGEX.test(val);
}

function classifyFeeMutationError(err: unknown, fallback: string): {
  status: number;
  message: string;
} {
  const msg = err instanceof Error ? err.message : fallback;
  const isForbidden =
    msg.startsWith("FORBIDDEN") ||
    msg.includes("không có quyền") ||
    msg.includes("42501") ||
    msg.includes("row-level security");
  if (isForbidden) {
    return { status: 403, message: msg.replace(/^FORBIDDEN:\s*/, "") };
  }
  const isClientValidationOrDomain =
    msg.includes("P0001") ||
    msg.includes("23514") ||
    msg.includes("22P02") ||
    msg.includes("23503") ||
    msg.includes("23505") ||
    msg.includes("Không thể chỉnh sửa") ||
    msg.includes("Không được phép chỉnh sửa") ||
    msg.includes("Vui lòng nhập") ||
    msg.includes("không hợp lệ");
  if (isClientValidationOrDomain) {
    return { status: 400, message: msg };
  }
  const isTransientServer =
    msg.startsWith("Lỗi đọc dữ liệu") ||
    msg.startsWith("Lỗi ghi dữ liệu") ||
    msg.startsWith("Lỗi cập nhật") ||
    msg.includes("Chưa xác thực phiên Supabase") ||
    msg.includes("fetch failed") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("timeout");
  if (isTransientServer) {
    return {
      status: 503,
      message: "Hệ thống dữ liệu đang bận, vui lòng thử lại sau giây lát.",
    };
  }
  return { status: 400, message: msg };
}

async function countDuplicateBdcOnDate(
  repo: ReturnType<typeof getFeeRepository>,
  feeDate: string,
  bdcLast4: string,
  excludeEntryId?: string
): Promise<number> {
  if (!bdcLast4) return 0;
  if (repo.mode === "postgres" || repo.mode === "supabase") {
    const dbClient =
      repo.mode === "postgres"
        ? getPostgresQueryClient()
        : createSupabaseAdminClient();
    if (!dbClient) return 0;
    try {
      let query = dbClient
        .from("fee_entries")
        .select("id", { count: "exact", head: true })
        .eq("fee_date", feeDate)
        .eq("bdc_last4", bdcLast4)
        .eq("is_voided", false);
      if (excludeEntryId && isUuid(excludeEntryId)) {
        query = query.neq("id", excludeEntryId);
      }
      const { count } = await query;
      return count ?? 0;
    } catch {
      return 0;
    }
  }
  const db = loadSandboxDb();
  return db.feeEntries.filter(
    (e) =>
      !e.isVoided &&
      (!excludeEntryId || e.id !== excludeEntryId) &&
      e.feeDate === feeDate &&
      (e.bdcLast4 ?? "").trim() === bdcLast4
  ).length;
}

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const { searchParams } = new URL(request.url);
    const repo = getFeeRepository();

    // 1. Kiểm tra nhanh trùng mã BDC trong đúng 1 ngày feeDate (không lộ PII người khác)
    const checkBdc = (searchParams.get("checkBdc") || "").trim();
    if (checkBdc) {
      if (
        !hasPermission(session, "fee_records:read") &&
        !canSignSelfFee(session)
      ) {
        return NextResponse.json(
          { error: "Bạn không có quyền kiểm tra mã BDC." },
          { status: 403 }
        );
      }
      const feeDate = (searchParams.get("feeDate") || "").trim();
      if (!isValidIsoCalendarDate(feeDate)) {
        return NextResponse.json(
          { error: "Ngày phục vụ không hợp lệ (YYYY-MM-DD)." },
          { status: 400 }
        );
      }
      if (!/^\d{1,4}$/.test(checkBdc)) {
        return NextResponse.json(
          { error: "4 số cuối BDC chỉ gồm 1–4 chữ số." },
          { status: 400 }
        );
      }
      const excludeEntryId = (searchParams.get("excludeEntryId") || "").trim() || undefined;
      if (
        excludeEntryId &&
        (repo.mode === "postgres" || repo.mode === "supabase") &&
        !isUuid(excludeEntryId)
      ) {
        return NextResponse.json(
          { error: "Mã lượt ký loại trừ không hợp lệ." },
          { status: 400 }
        );
      }
      const duplicateCount = await countDuplicateBdcOnDate(
        repo,
        feeDate,
        checkBdc,
        excludeEntryId
      );
      return NextResponse.json(
        { data: { feeDate, bdcLast4: checkBdc, duplicateCount } },
        { status: 200 }
      );
    }

    const periodCode = searchParams.get("periodCode") || undefined;
    const teamId = searchParams.get("teamId") || undefined;
    const employeeId = searchParams.get("employeeId") || undefined;
    const includeVoided = searchParams.get("includeVoided") !== "false";

    // 2. Tải siêu nhẹ chỉ danh sách lượt ký của đúng 1 ngày (khi đổi ngày trên thanh lịch 26->25)
    const dayOnly = searchParams.get("dayOnly") === "1";
    const feeDateParam =
      searchParams.get("feeDate") || searchParams.get("selectedDate") || "";
    if (dayOnly) {
      if (!isValidIsoCalendarDate(feeDateParam.trim())) {
        return NextResponse.json(
          { error: "Ngày xem fee không hợp lệ (YYYY-MM-DD)." },
          { status: 400 }
        );
      }
      const dayResult = await repo.getFeeDayEntriesForUser(session, {
        periodCode,
        feeDate: feeDateParam.trim(),
        teamId,
        employeeId,
        includeVoided,
      });
      return NextResponse.json({ data: dayResult }, { status: 200 });
    }

    // 3. Tải tổng hợp kỳ + chi tiết theo ngày (hoặc xem gộp cả kỳ khi selectedDate=all)
    const categoryRaw = searchParams.get("category");
    const category =
      categoryRaw === "daily" ||
      categoryRaw === "booking" ||
      categoryRaw === "night" ||
      categoryRaw === "booking_night"
        ? (categoryRaw as FeeCategory)
        : undefined;
    const selectedDateRaw = searchParams.get("selectedDate");
    const selectedDate =
      selectedDateRaw === "all" || !selectedDateRaw
        ? null
        : isValidIsoCalendarDate(selectedDateRaw.trim())
          ? selectedDateRaw.trim()
          : null;

    const overview = await repo.getFeePeriodOverviewForUser(session, {
      periodCode,
      teamId,
      employeeId,
      category,
      includeVoided,
      selectedDate,
    });
    return NextResponse.json({ data: overview }, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể tải dữ liệu bảng Ký fee";
    const status = msg.startsWith("FORBIDDEN") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const body = await request.json();
    const parsed = SignFeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu ký fee không hợp lệ",
        },
        { status: 400 }
      );
    }

    const repo = getFeeRepository();
    const created = await repo.signFeeForUser(session, parsed.data);

    const warnings: string[] = [];
    const bdcTrimmed = (created.bdcLast4 ?? "").trim();
    if (bdcTrimmed) {
      const otherBdcCount = await countDuplicateBdcOnDate(
        repo,
        created.feeDate,
        bdcTrimmed,
        created.id
      );

      if (otherBdcCount > 0) {
        warnings.push(
          `Cảnh báo: Số BDC ${bdcTrimmed} đã xuất hiện ở ${otherBdcCount} lượt ký khác trong ngày ${formatDateVi(created.feeDate)}. Vui lòng kiểm tra lại để tránh nhập trùng!`
        );
      }
    }

    return NextResponse.json(
      warnings.length > 0 ? { data: created, warnings } : { data: created },
      { status: 201 }
    );
  } catch (err) {
    const { status, message } = classifyFeeMutationError(
      err,
      "Không thể ghi nhận ký fee"
    );
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const body = await request.json();
    const parsed = UpdateFeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu chỉnh sửa lượt ký fee không hợp lệ",
        },
        { status: 400 }
      );
    }

    const repo = getFeeRepository();
    const updated = await repo.updateFeeEntryForUser(session, parsed.data);

    const warnings: string[] = [];
    const bdcTrimmed = (updated.bdcLast4 ?? "").trim();
    if (bdcTrimmed) {
      const otherBdcCount = await countDuplicateBdcOnDate(
        repo,
        updated.feeDate,
        bdcTrimmed,
        updated.id
      );
      if (otherBdcCount > 0) {
        warnings.push(
          `Cảnh báo: Số BDC ${bdcTrimmed} đã xuất hiện ở ${otherBdcCount} lượt ký khác trong ngày ${formatDateVi(updated.feeDate)}. Vui lòng kiểm tra lại để tránh nhập trùng!`
        );
      }
    }

    return NextResponse.json(
      warnings.length > 0 ? { data: updated, warnings } : { data: updated },
      { status: 200 }
    );
  } catch (err) {
    const { status, message } = classifyFeeMutationError(
      err,
      "Không thể chỉnh sửa lượt ký fee"
    );
    return NextResponse.json({ error: message }, { status });
  }
}
