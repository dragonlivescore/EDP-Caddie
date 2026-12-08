import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { buildExecutiveReportPdfBuffer } from "@/lib/reports/simple-pdf";
import { getTalentRepository } from "@/lib/talent/provider";

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  try {
    const data = await getTalentRepository().getExecutiveReportDataForUser(
      session
    );
    const pdfBuffer = buildExecutiveReportPdfBuffer(data);
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="EDP_BaoCao_DieuHanh_${data.generatedAt.slice(0, 10)}.pdf"`,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể xuất báo cáo";
    return NextResponse.json(
      { error: msg === "FORBIDDEN" ? "Chỉ GOM & CD Master mới được xuất báo cáo điều hành." : msg },
      { status: msg === "FORBIDDEN" ? 403 : 400 }
    );
  }
}
