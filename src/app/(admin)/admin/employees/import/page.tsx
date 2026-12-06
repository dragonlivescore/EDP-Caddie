import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermissionSession } from "@/lib/auth/session";
import { ExcelImportClient } from "@/components/admin/ExcelImportClient";

export const dynamic = "force-dynamic";

export default async function AdminExcelImportPage() {
  await requirePermissionSession("employees:import_export");

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <Link
        href="/admin/employees"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#54665f] hover:text-[#0f4c3a]"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Quay lại Danh bạ CD
      </Link>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Nhập liệu Hàng loạt · ~200 CD
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
          Import / Export Danh sách CD bằng Excel
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Chuẩn hóa tự động Mã số CD (03, 78, 212), kiểm tra trùng mã đang hoạt động và hợp lệ Tổ 1–4, Hạng A/B/C trước khi lưu.
        </p>
      </div>

      <ExcelImportClient />
    </div>
  );
}
