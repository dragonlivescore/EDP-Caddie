import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { buildEmployeeTemplateWorkbook } from "@/lib/excel/employees-excel";
import { hasPermission } from "@/lib/rbac/permissions";

export async function GET() {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;
  if (!hasPermission(session, "employees:import_export")) {
    return NextResponse.json(
      { error: "Bạn không có quyền tải file mẫu Import." },
      { status: 403 }
    );
  }
  const buffer = await buildEmployeeTemplateWorkbook();
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":
        'attachment; filename="EDP_Caddie_Mau_Import_200.xlsx"',
    },
  });
}
