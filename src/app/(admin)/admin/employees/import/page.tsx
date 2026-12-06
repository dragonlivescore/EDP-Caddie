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
        Quay lại Danh sách Hồ sơ Caddie
      </Link>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Nhập liệu Hàng loạt · 200 Caddie
        </p>
        <h1 className="text-2xl font-bold text-[#13221d] mt-0.5">
          Import / Export Danh sách Nhân sự bằng Excel
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Kiểm tra trùng mã nhân viên, trùng số áo và tính hợp lệ của Tổ 1–4, Hạng A/B/C, Full-time/Part-time trước khi ghi vào hệ thống.
        </p>
      </div>

      <ExcelImportClient />
    </div>
  );
}
