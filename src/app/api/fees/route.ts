import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getFeeRepository } from "@/lib/fees/provider";
import { VALID_FEE_HOLES } from "@/lib/fees/period";
import { isValidIsoCalendarDate } from "@/lib/utils";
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

export async function GET(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
    const { searchParams } = new URL(request.url);
    const periodCode = searchParams.get("periodCode") || undefined;
    const teamId = searchParams.get("teamId") || undefined;
    const employeeId = searchParams.get("employeeId") || undefined;
    const categoryRaw = searchParams.get("category");
    const category =
      categoryRaw === "daily" ||
      categoryRaw === "booking" ||
      categoryRaw === "night" ||
      categoryRaw === "booking_night"
        ? (categoryRaw as FeeCategory)
        : undefined;
    const includeVoided = searchParams.get("includeVoided") !== "false";

    const overview = await getFeeRepository().getFeePeriodOverviewForUser(
      session,
      {
        periodCode,
        teamId,
        employeeId,
        category,
        includeVoided,
      }
    );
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

    const created = await getFeeRepository().signFeeForUser(
      session,
      parsed.data
    );
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể ghi nhận ký fee";
    const isForbidden =
      msg.startsWith("FORBIDDEN") || msg.includes("không có quyền");
    const isTransientServer =
      msg.startsWith("Lỗi đọc dữ liệu") ||
      msg.startsWith("Lỗi ghi dữ liệu") ||
      msg.startsWith("Lỗi cập nhật") ||
      msg.includes("Chưa xác thực phiên Supabase") ||
      msg.includes("fetch failed") ||
      msg.includes("ECONNREFUSED") ||
      msg.includes("timeout");
    const status = isForbidden ? 403 : isTransientServer ? 503 : 400;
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
