import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { buildEmployeeTemplateWorkbook } from "@/lib/excel/employees-excel";
import { hasPermission } from "@/lib/rbac/permissions";

export async function GET() {
  const session = await getSessionUser();
  if (!session || !hasPermission(session, "employees:import_export")) {
    return NextResponse.json(
      { error: "Bạn không có quyền tải file mẫu Import." },
      { status: 403 }
    );
  }
  const buffer = buildEmployeeTemplateWorkbook();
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
