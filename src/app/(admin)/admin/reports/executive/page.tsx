import Link from "next/link";
import { AlertTriangle, ArrowLeft, Clock, Download, Lock } from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { canViewTalent9Box } from "@/lib/rbac/permissions";
import { NINE_BOX_DEFINITIONS } from "@/lib/talent/constants";
import { getTalentRepository } from "@/lib/talent/provider";
import { formatDateTimeVi, formatDateVi } from "@/lib/utils";
import { PrintReportButton } from "@/components/reports/PrintReportButton";

export const dynamic = "force-dynamic";

export default async function ExecutiveReportPrintPage() {
  const session = await requireAdminSession();
  if (!isEdpModulesEnabled()) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#dce9e1] p-8 text-center space-y-3 shadow-xs">
        <Clock className="w-10 h-10 text-[#08634e] mx-auto" />
        <h1 className="text-lg font-bold text-[#15342d]">
          Phân hệ Đánh giá &amp; Phát triển đang tạm ẩn
        </h1>
        <p className="text-xs sm:text-sm text-[#536d64]">
          Hệ thống hiện ưu tiên vận hành Ký fee, Hồ sơ nhân sự và Phạt – Nghỉ – Đổi ca. Báo cáo điều hành 9-Box &amp; Kế nhiệm sẽ được mở lại ở giai đoạn sau.
        </p>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-bold px-4 py-2.5 rounded-xl bg-[#08634e] text-white hover:bg-[#0f4c3a] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Tổng quan
        </Link>
      </div>
    );
  }

  if (!canViewTalent9Box(session)) {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center space-y-3">
        <Lock className="w-10 h-10 text-amber-600 mx-auto" />
        <h1 className="text-lg font-bold text-[#13221d]">
          Không có quyền truy cập Báo cáo Điều hành
        </h1>
        <p className="text-xs text-[#54665f]">
          Chỉ GOM &amp; Caddie Master mới được phép xem Báo cáo Điều hành 9-Box &amp; Kế nhiệm.
        </p>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0f4c3a] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Cổng Quản trị
        </Link>
      </div>
    );
  }

  const data = await getTalentRepository().getExecutiveReportDataForUser(session);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href="/admin/talent"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#54665f] hover:text-[#0f4c3a]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Quay lại 9-Box &amp; Kế nhiệm
        </Link>
        <div className="flex items-center gap-2">
          <PrintReportButton />
          <a
            href="/api/reports/executive/pdf"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44]"
          >
            <Download className="w-4 h-4" />
            Tải PDF Điều hành
          </a>
        </div>
      </div>

      <article className="bg-white rounded-2xl border border-[#e3e8e2] p-6 space-y-5 print:border-0 print:shadow-none print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e3e8e2] pb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4c3a]">
              Dragon Golf Links · Báo cáo Điều hành Nhân sự Caddie
            </p>
            <h1 className="text-xl font-bold text-[#13221d] mt-1">
              Tổng quan 9-Box, Năng lực Theo Tổ &amp; Kế hoạch Kế nhiệm
            </h1>
          </div>
          <div className="text-xs text-[#54665f] text-right">
            <p>Ngày xuất: {formatDateVi(data.generatedAt)}</p>
            <p className="font-mono text-[11px]">{formatDateTimeVi(data.generatedAt)}</p>
          </div>
        </header>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-[#e3e8e2] bg-[#f7f8f5] p-3">
            <p className="text-[11px] text-[#54665f]">CD Đang hoạt động</p>
            <p className="text-xl font-bold font-mono text-[#13221d] mt-0.5">
              {data.totalActiveCaddies}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-[11px] text-emerald-900">Ngôi sao (Ô B9)</p>
            <p className="text-xl font-bold font-mono text-emerald-950 mt-0.5">
              {data.boxCounts.B9}
            </p>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50 p-3">
            <p className="text-[11px] text-red-900">Cần kèm sát (Ô B1)</p>
            <p className="text-xl font-bold font-mono text-red-950 mt-0.5">
              {data.boxCounts.B1}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-[11px] text-amber-900">Vị trí chưa có kế nhiệm</p>
            <p className="text-xl font-bold font-mono text-amber-950 mt-0.5">
              {data.successionZeroAlerts.length}
            </p>
          </div>
        </section>

        {data.successionZeroAlerts.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Cảnh báo vị trí trọng yếu chưa có ứng viên kế nhiệm:</p>
              <p className="mt-0.5">{data.successionZeroAlerts.join(" · ")}</p>
            </div>
          </div>
        )}

        {/* 9-Box Matrix Summary */}
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#13221d]">
            Phân bố Ma trận 9-Box
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {NINE_BOX_DEFINITIONS.map((def) => (
              <div
                key={def.code}
                className={`rounded-xl border p-2.5 text-xs ${def.badgeClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold">{def.code}</span>
                  <span className="font-mono font-bold text-sm">
                    {data.boxCounts[def.code]}
                  </span>
                </div>
                <p className="font-semibold mt-0.5 leading-tight">{def.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Team Breakdown */}
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#13221d]">
            Thống kê nhân sự &amp; Điểm EDP theo Tổ
          </h2>
          <table className="w-full text-xs border border-[#e3e8e2] rounded-xl overflow-hidden">
            <thead className="bg-[#f7f8f5] text-[#54665f]">
              <tr>
                <th className="text-left px-3 py-2 font-semibold">Mã Tổ</th>
                <th className="text-left px-3 py-2 font-semibold">Tên Tổ</th>
                <th className="text-right px-3 py-2 font-semibold">Quân số</th>
                <th className="text-right px-3 py-2 font-semibold">Điểm EDP TB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {data.teamBreakdown.map((t) => (
                <tr key={t.teamCode}>
                  <td className="px-3 py-2 font-mono font-bold text-[#0f4c3a]">
                    {t.teamCode}
                  </td>
                  <td className="px-3 py-2 text-[#13221d]">{t.teamName}</td>
                  <td className="px-3 py-2 text-right font-mono">{t.count}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-[#0f4c3a]">
                    {t.avgScore !== null ? t.avgScore.toFixed(2) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Top Performers & Watch List */}
        <section className="grid md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-emerald-200 p-4 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
              Nhóm Nổi bật (B9 / B6 / B8)
            </h2>
            {data.topPerformers.length === 0 ? (
              <p className="text-xs text-[#54665f] italic">Chưa có dữ liệu.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {data.topPerformers.map((c) => (
                  <li
                    key={c.employeeId}
                    className="flex items-center justify-between gap-2 bg-emerald-50/60 rounded-lg px-2.5 py-1.5"
                  >
                    <span className="truncate font-medium text-[#13221d]">
                      CD {c.cdCode || c.employeeCode} · {c.fullName}
                    </span>
                    <span className="shrink-0 font-mono font-bold text-emerald-900">
                      {c.boxCode} · {c.performanceScore?.toFixed(2) ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-red-200 p-4 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-red-900">
              Nhóm Cần Theo dõi / Kèm cặp (B1 / B4)
            </h2>
            {data.watchList.length === 0 ? (
              <p className="text-xs text-[#54665f] italic">Không có CD trong nhóm cảnh báo.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {data.watchList.map((c) => (
                  <li
                    key={c.employeeId}
                    className="flex items-center justify-between gap-2 bg-red-50/60 rounded-lg px-2.5 py-1.5"
                  >
                    <span className="truncate font-medium text-[#13221d]">
                      CD {c.cdCode || c.employeeCode} · {c.fullName}
                    </span>
                    <span className="shrink-0 font-mono font-bold text-red-900">
                      {c.boxCode} · {c.performanceScore?.toFixed(2) ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Succession Slots */}
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#13221d]">
            Hiện trạng Kế hoạch Kế nhiệm
          </h2>
          <table className="w-full text-xs border border-[#e3e8e2] rounded-xl overflow-hidden">
            <thead className="bg-[#f7f8f5] text-[#54665f]">
              <tr>
                <th className="text-left px-3 py-2 font-semibold">Vị trí đích</th>
                <th className="text-left px-3 py-2 font-semibold">Đương nhiệm</th>
                <th className="text-right px-3 py-2 font-semibold">Ứng viên</th>
                <th className="text-right px-3 py-2 font-semibold">Đã duyệt (GOM)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {data.successionSlots.map((slot) => (
                <tr key={slot.slotKey}>
                  <td className="px-3 py-2 font-semibold text-[#13221d]">
                    {slot.slotLabel}
                  </td>
                  <td className="px-3 py-2 text-[#54665f]">
                    {slot.incumbentName || "Đang trống"}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {slot.candidates.length}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-[#0f4c3a]">
                    {slot.approvedCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </article>
    </div>
  );
}
