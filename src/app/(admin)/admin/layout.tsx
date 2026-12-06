import Link from "next/link";
import {
  ClipboardCheck,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  LayoutDashboard,
  QrCode,
  ScrollText,
  Shield,
  Target,
  TrendingUp,
  UserCircle,
  Users,
} from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { hasPermission, ROLE_META } from "@/lib/rbac/permissions";
import { LogoutButton } from "@/components/layout/LogoutButton";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAdminSession();
  const roleMeta = ROLE_META[session.primaryRole];

  const activeNav = [
    {
      href: "/admin",
      label: "Tổng quan Bộ phận",
      icon: LayoutDashboard,
      show: true,
    },
    {
      href: "/admin/employees",
      label: "Hồ sơ 200 Caddie",
      icon: Users,
      show: hasPermission(session, "employees:read"),
    },
    {
      href: "/admin/employees/import",
      label: "Import / Export Excel",
      icon: FileSpreadsheet,
      show: hasPermission(session, "employees:import_export"),
    },
    {
      href: "/admin/users",
      label: "Tài khoản & 7 Vai trò",
      icon: Shield,
      show:
        hasPermission(session, "users:manage") ||
        hasPermission(session, "audit_logs:read"),
    },
    {
      href: "/admin/audit-logs",
      label: "Nhật ký Audit Log",
      icon: ScrollText,
      show: hasPermission(session, "audit_logs:read"),
    },
  ].filter((item) => item.show);

  const roadmapNav = [
    { label: "Duyệt QR & In mã QR", phase: "Phase 2", icon: QrCode },
    { label: "Khung năng lực & Kỳ 6 tháng", phase: "Phase 3", icon: ClipboardCheck },
    { label: "Kế hoạch IDP & Đào tạo", phase: "Phase 4", icon: GraduationCap },
    { label: "Career Path & 9-Box", phase: "Phase 5", icon: TrendingUp },
  ];

  return (
    <div className="min-h-screen bg-[#f7f8f5] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-68 bg-[#092c22] text-emerald-50 shrink-0 flex flex-col justify-between">
        <div>
          <div className="px-5 py-5 border-b border-white/10">
            <Link href="/admin" className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#e7cf96] text-[#092c22] font-bold text-sm flex items-center justify-center">
                EDP
              </div>
              <div>
                <p className="font-bold text-sm text-white leading-tight">
                  EDP Caddie Admin
                </p>
                <p className="text-[11px] text-emerald-200/75">
                  Quản trị &amp; Phát triển 200 Caddie
                </p>
              </div>
            </Link>
          </div>

          {/* Active User & Role Scope Banner */}
          <div className="px-4 py-3.5 border-b border-white/10 bg-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#e7cf96] text-[#092c22]">
                {roleMeta.label}
              </span>
              <span className="text-[10px] font-mono text-emerald-200/80">
                {session.mode === "supabase" ? "LIVE" : "SANDBOX"}
              </span>
            </div>
            <p className="text-xs font-semibold text-white mt-1.5 truncate">
              {session.fullName}
            </p>
            <p className="text-[11px] text-emerald-200/75 mt-0.5 leading-snug">
              {roleMeta.canSeeTotalScoreNote}
            </p>
          </div>

          {/* Active Phase 1 Navigation */}
          <nav className="p-3 space-y-1">
            <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/60">
              Phase 1 · Đang hoạt động
            </p>
            {activeNav.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-emerald-50/90 hover:bg-white/10 hover:text-white transition"
                >
                  <Icon className="w-4 h-4 text-[#e7cf96]" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <p className="px-2.5 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/50">
              Lộ trình Phase 2–5
            </p>
            {roadmapNav.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs text-emerald-200/45 select-none"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-3.5 h-3.5" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="text-[10px] font-mono bg-white/5 px-1.5 py-0.5 rounded">
                    {item.phase}
                  </span>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Cross-Portal Links */}
        <div className="p-3 border-t border-white/10 space-y-1">
          <Link
            href="/caddies"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-emerald-100/80 hover:bg-white/10 hover:text-white"
          >
            <Globe className="w-3.5 h-3.5" />
            Xem Cổng Công khai (`/caddies`)
          </Link>
          {session.employeeId && (
            <Link
              href="/my-profile"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-emerald-100/80 hover:bg-white/10 hover:text-white"
            >
              <UserCircle className="w-3.5 h-3.5" />
              Hồ sơ Cá nhân (`/my-profile`)
            </Link>
          )}
          <div className="pt-1 flex items-center justify-between px-2">
            <span className="text-[11px] font-mono text-emerald-200/60 flex items-center gap-1">
              <Target className="w-3 h-3" /> Chu kỳ 6 tháng
            </span>
            <div className="bg-white/90 rounded-lg">
              <LogoutButton />
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
