import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { buildCaddieProfilePdfBuffer } from "@/lib/reports/simple-pdf";
import { getTalentRepository } from "@/lib/talent/provider";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const data = await getTalentRepository().getCaddieProfileReportDataForUser(
      session,
      id
    );
    const pdfBuffer = buildCaddieProfilePdfBuffer(data);
    const fileLabel = data.employee.cdCode
      ? `CD_${data.employee.cdCode}`
      : data.employee.employeeCode;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="EDP_HoSo_${fileLabel}.pdf"`,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể xuất PDF";
    return NextResponse.json(
      { error: msg },
      { status: msg === "FORBIDDEN" ? 403 : 400 }
    );
  }
}
