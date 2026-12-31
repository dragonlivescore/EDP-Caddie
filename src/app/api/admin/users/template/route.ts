import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { buildUsersImportTemplateWorkbook } from "@/lib/excel/users-excel";
import { canManageUserAccounts } from "@/lib/rbac/permissions";

export async function GET() {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;

  if (!canManageUserAccounts(auth.session)) {
    return NextResponse.json(
      { error: "Chỉ System Admin hoặc Caddie Master mới có quyền tải file mẫu tài khoản." },
      { status: 403 }
    );
  }

  try {
    const { teams } = await getDataRepository().getOrgMetadata();
    const buffer = await buildUsersImportTemplateWorkbook(teams);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="EDP_Caddie_Mau_Nhap_TaiKhoan.xlsx"',
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể tạo file mẫu.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
