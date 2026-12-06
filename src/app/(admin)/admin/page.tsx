import Link from "next/link";
import {
  ArrowRight,
  FileSpreadsheet,
  Lock,
  ScrollText,
  ShieldCheck,
  Users,
} from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { getAdminDashboardStats } from "@/lib/data/repository";
import {
  canViewTalent9Box,
  hasPermission,
  ROLE_META,
} from "@/lib/rbac/permissions";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const session = await requireAdminSession();
  const params = await searchParams;
  const stats = getAdminDashboardStats(session);
  const roleMeta = ROLE_META[session.primaryRole];
  const canSeeAnyTotalScore = hasPermission(
    session,
    "assessment_total_score:read"
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {params.denied && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          Vai trò <strong>{roleMeta.label}</strong> không có quyền truy cập chức năng bạn vừa chọn.
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
            Cổng Quản trị EDP · Phase 1
          </p>
          <h1 className="text-2xl font-bold text-[#13221d] mt-0.5">
            Tổng quan Đội ngũ Caddie
          </h1>
          <p className="text-sm text-[#54665f] mt-1">
            Phạm vi hiển thị theo vai trò <strong>{roleMeta.label}</strong>: {roleMeta.scopeNote}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/employees"
            className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#0f4c3a] text-white px-4 py-2.5 rounded-xl hover:bg-[#145a44] transition"
          >
            <Users className="w-4 h-4" />
            Danh sách Hồ sơ
          </Link>
          {hasPermission(session, "employees:import_export") && (
            <Link
              href="/admin/employees/import"
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white border border-[#d6ddd5] text-[#13221d] px-4 py-2.5 rounded-xl hover:bg-stone-50 transition"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#0f4c3a]" />
              Import Excel
            </Link>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm">
          <p className="text-xs text-[#54665f]">Caddie trong phạm vi</p>
          <p className="text-3xl font-bold font-mono text-[#0f4c3a] mt-1">
            {stats.totalVisibleCaddies}
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            Tổng hồ sơ hiển thị: {stats.totalVisibleEmployees} (gồm quản lý/đội)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm">
          <p className="text-xs text-[#54665f]">Full-time / Part-time</p>
          <p className="text-3xl font-bold font-mono text-[#13221d] mt-1">
            {stats.fullTime}
            <span className="text-base font-normal text-[#54665f]"> / {stats.partTime}</span>
          </p>
          <p className="text-[11px] text-[#54665f] mt-1">
            Đang làm: {stats.activeCaddies} · Thử việc: {stats.probationCaddies}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm">
          <p className="text-xs text-[#54665f]">Phân bổ Hạng A / B / C</p>
          <div className="flex items-baseline gap-2.5 mt-1.5 font-mono">
            {stats.byGrade.map((g) => (
              <span key={g.grade} className="text-sm">
                <strong className="text-[#0f4c3a] text-xl">{g.count}</strong>
                <span className="text-xs text-[#54665f] ml-0.5">({g.grade})</span>
              </span>
            ))}
          </div>
          <p className="text-[11px] text-[#54665f] mt-1">
            Lộ trình: C → B → A → Assistant → Trainer → Tổ trưởng → Master
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm">
          <p className="text-xs text-[#54665f]">Quyền Điểm tổng &amp; 9-Box [Q8]</p>
          <div className="mt-1.5 space-y-1">
            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                canSeeAnyTotalScore
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-stone-100 text-stone-700 border border-stone-200"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {canSeeAnyTotalScore ? "Được xem điểm tổng (theo phạm vi)" : "Ẩn điểm tổng theo [Q8]"}
            </span>
            <p className="text-[11px] text-[#54665f]">
              9-Box / Talent Pool: {canViewTalent9Box(session) ? "Toàn quyền (Caddie Master)" : "Không có quyền truy cập"}
            </p>
          </div>
        </div>
      </div>

      {/* 4 Squads Breakdown (Tổ 1 - Tổ 4) */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#eef1ed] flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#13221d]">
              Cơ cấu 4 Tổ Caddie (Tổ 1 – Tổ 4)
            </h2>
            <p className="text-xs text-[#54665f]">
              {session.primaryRole === "caddy_supervisor"
                ? "Tổ trưởng chỉ thấy dữ liệu của riêng Tổ mình phụ trách — 3 tổ còn lại bị cô lập hoàn toàn bởi RBAC/RLS."
                : "Phân bổ quân số, hình thức làm việc và hạng A/B/C theo từng tổ."}
            </p>
          </div>
          <Link
            href="/admin/employees"
            className="text-xs font-semibold text-[#0f4c3a] inline-flex items-center gap-1 hover:underline"
          >
            Xem danh sách chi tiết
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#f7f8f5] text-left text-xs font-semibold text-[#54665f] border-b border-[#e3e8e2]">
                <th className="px-6 py-3">Tổ</th>
                <th className="px-4 py-3 text-right">Tổng Caddie</th>
                <th className="px-4 py-3 text-right">Full-time</th>
                <th className="px-4 py-3 text-right">Part-time</th>
                <th className="px-4 py-3 text-right">Hạng A</th>
                <th className="px-4 py-3 text-right">Hạng B</th>
                <th className="px-4 py-3 text-right">Hạng C</th>
                <th className="px-6 py-3 text-right">Điểm tổng TB [Q8]</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {stats.byTeam.map((t) => (
                <tr key={t.code} className="hover:bg-[#f3f9f6]/40">
                  <td className="px-6 py-3.5 font-semibold text-[#13221d]">
                    {t.name}{" "}
                    <span className="font-mono text-xs text-[#54665f]">({t.code})</span>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono font-semibold">
                    {t.total}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-[#54665f]">
                    {t.fullTime}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-[#54665f]">
                    {t.partTime}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-[#a87e29] font-semibold">
                    {t.gradeA}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-[#0f4c3a]">
                    {t.gradeB}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-[#54665f]">
                    {t.gradeC}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono">
                    {canSeeAnyTotalScore ? (
                      t.avgScore !== null ? (
                        <span className="font-semibold text-[#0f4c3a]">
                          {t.avgScore.toFixed(2)} / 5
                        </span>
                      ) : (
                        <span className="text-xs text-[#54665f]">Ngoài phạm vi</span>
                      )
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">
                        <Lock className="w-3 h-3" /> Ẩn theo [Q8]
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit & Governance shortcut */}
      {stats.recentAuditCount !== null && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] flex items-center justify-center shrink-0">
              <ScrollText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#13221d]">
                Nhật ký Kiểm toán Bất biến (Audit Log)
              </h3>
              <p className="text-xs text-[#54665f] mt-0.5">
                Đang lưu <strong className="font-mono text-[#13221d]">{stats.recentAuditCount}</strong> bản ghi thao tác (đăng nhập, sửa hồ sơ, Import/Export Excel, thay đổi phân quyền).
              </p>
            </div>
          </div>
          <Link
            href="/admin/audit-logs"
            className="text-xs font-semibold text-[#0f4c3a] border border-[#0f4c3a]/30 px-4 py-2 rounded-xl hover:bg-[#f3f9f6] self-start sm:self-center"
          >
            Xem Nhật ký Audit Log →
          </Link>
        </div>
      )}
    </div>
  );
}
