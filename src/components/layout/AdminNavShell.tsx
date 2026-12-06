"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarClock,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  Menu,
  QrCode,
  ScrollText,
  Shield,
  Target,
  TrendingUp,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { cn } from "@/lib/utils";

export interface AdminNavItem {
  href: string;
  label: string;
  shortLabel: string;
  iconKey:
    | "dashboard"
    | "employees"
    | "ops"
    | "import"
    | "users"
    | "audit";
  badge?: string;
}

const ICONS = {
  dashboard: LayoutDashboard,
  employees: Users,
  ops: CalendarClock,
  import: FileSpreadsheet,
  users: Shield,
  audit: ScrollText,
};

const ROADMAP_ITEMS = [
  { label: "Khung năng lực & Kỳ 6 tháng", phase: "Phase 3", icon: ClipboardCheck },
  { label: "Kế hoạch IDP & Đào tạo", phase: "Phase 4", icon: GraduationCap },
  { label: "Career Path (đến CD Master) & 9-Box", phase: "Phase 5", icon: TrendingUp },
  { label: "Công khai & Đánh giá QR", phase: "Phase 7 (Hoãn)", icon: QrCode },
];

export function AdminNavShell({
  navItems,
  roleLabel,
  roleShortLabel,
  userName,
  scopeNote,
  mode,
  hasEmployeeProfile,
  children,
}: {
  navItems: AdminNavItem[];
  roleLabel: string;
  roleShortLabel: string;
  userName: string;
  scopeNote: string;
  mode: "supabase" | "sandbox";
  hasEmployeeProfile: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/admin") return pathname === "/admin";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // 4 mục chính trên thanh điều hướng đáy Mobile (thao tác 1 tay)
  const mobileBottomPrimary = navItems.slice(0, 3);

  return (
    <div className="min-h-screen bg-[#f7f8f5] flex flex-col lg:flex-row">
      {/* MOBILE TOP BAR (< lg) */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#092c22] text-white border-b border-white/10">
        <div className="px-3.5 h-14 flex items-center justify-between gap-2">
          <Link href="/admin" className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="sm" surface="dark" />
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight truncate">Dragon Golf Links</p>
              <p className="text-[10px] text-[#e7cf96] font-medium truncate">
                {roleShortLabel} · {userName.split("(")[0].trim()}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Mở menu quản trị"
              className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center active:bg-white/20 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* MOBILE DRAWER MENU */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 w-80 max-w-[85vw] bg-[#092c22] text-emerald-50 flex flex-col justify-between h-full shadow-2xl overflow-y-auto">
            <div>
              <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandLogo size="sm" surface="dark" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#e7cf96] text-[#092c22]">
                      {roleLabel}
                    </span>
                    <p className="text-sm font-bold text-white mt-1 truncate">{userName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 space-y-1">
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/60">
                  Quản lý Nội bộ (Phase 1–2)
                </p>
                {navItems.map((item) => {
                  const Icon = ICONS[item.iconKey];
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      className={cn(
                        "flex items-center justify-between gap-2.5 px-3 py-3 rounded-xl text-sm font-medium transition",
                        active
                          ? "bg-[#e7cf96] text-[#092c22] font-bold"
                          : "text-emerald-50/90 hover:bg-white/10"
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span
                          className={cn(
                            "text-[10px] font-mono px-1.5 py-0.5 rounded",
                            active
                              ? "bg-[#092c22]/15 text-[#092c22]"
                              : "bg-white/10 text-[#e7cf96]"
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}

                <p className="px-2.5 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/50">
                  Lộ trình tiếp theo
                </p>
                {ROADMAP_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-emerald-200/45"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="text-[10px] font-mono bg-white/5 px-1.5 py-0.5 rounded shrink-0">
                        {item.phase}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-white/10 space-y-2">
              {hasEmployeeProfile && (
                <Link
                  href="/my-profile"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium bg-white/10 text-white"
                >
                  <UserCircle className="w-4 h-4 text-[#e7cf96]" />
                  Hồ sơ Cá nhân (`/my-profile`)
                </Link>
              )}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-mono text-emerald-200/70">
                  {mode === "supabase" ? "LIVE" : "SANDBOX"}
                </span>
                <div className="bg-white rounded-lg">
                  <LogoutButton />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DESKTOP SIDEBAR (lg+) */}
      <aside className="hidden lg:flex lg:w-72 bg-[#092c22] text-emerald-50 shrink-0 flex-col justify-between sticky top-0 h-screen overflow-y-auto">
        <div>
          <div className="px-5 py-5 border-b border-white/10">
            <Link href="/admin" className="flex items-center gap-3">
              <BrandLogo size="md" surface="dark" />
              <div className="min-w-0">
                <p className="font-bold text-sm text-white leading-tight truncate">
                  Dragon Golf Links
                </p>
                <p className="text-[11px] text-emerald-200/75 truncate">
                  EDP Caddie · Nội bộ ~200 CD
                </p>
              </div>
            </Link>
          </div>

          {/* Role Banner */}
          <div className="px-4 py-3.5 border-b border-white/10 bg-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#e7cf96] text-[#092c22]">
                {roleShortLabel}
              </span>
              <span className="text-[10px] font-mono text-emerald-200/80">
                {mode === "supabase" ? "LIVE" : "SANDBOX"}
              </span>
            </div>
            <p className="text-xs font-semibold text-white mt-1.5 leading-snug">
              {userName}
            </p>
            <p className="text-[11px] text-emerald-200/75 mt-1 leading-snug">
              {scopeNote}
            </p>
          </div>

          {/* Active Navigation */}
          <nav className="p-3 space-y-1">
            <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/60">
              Phase 1 &amp; 2 · Đang hoạt động
            </p>
            {navItems.map((item) => {
              const Icon = ICONS[item.iconKey];
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition",
                    active
                      ? "bg-[#e7cf96] text-[#092c22] font-bold shadow-xs"
                      : "text-emerald-50/90 hover:bg-white/10 hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={cn(
                        "w-4 h-4 shrink-0",
                        active ? "text-[#092c22]" : "text-[#e7cf96]"
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={cn(
                        "text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0",
                        active
                          ? "bg-[#092c22]/15 text-[#092c22]"
                          : "bg-white/10 text-[#e7cf96]"
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}

            <p className="px-2.5 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/50">
              Lộ trình tiếp theo
            </p>
            {ROADMAP_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs text-emerald-200/45 select-none"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="text-[10px] font-mono bg-white/5 px-1.5 py-0.5 rounded shrink-0">
                    {item.phase}
                  </span>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Footer links */}
        <div className="p-3 border-t border-white/10 space-y-1.5">
          {hasEmployeeProfile && (
            <Link
              href="/my-profile"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-emerald-100/85 hover:bg-white/10 hover:text-white"
            >
              <UserCircle className="w-3.5 h-3.5 text-[#e7cf96]" />
              Hồ sơ Cá nhân (`/my-profile`)
            </Link>
          )}
          <div className="pt-1 flex items-center justify-between px-2">
            <span className="text-[11px] font-mono text-emerald-200/65 flex items-center gap-1">
              <Target className="w-3 h-3" /> Trần: CD Master
            </span>
            <div className="bg-white/95 rounded-lg">
              <LogoutButton />
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT AREA (extra bottom padding on mobile so Bottom Nav never overlaps) */}
      <main className="flex-1 min-w-0 p-3.5 sm:p-5 lg:p-8 pb-24 lg:pb-8">
        {children}
      </main>

      {/* MOBILE BOTTOM NAVIGATION BAR (1-handed reach, >= 48px touch targets) */}
      <nav
        aria-label="Điều hướng nhanh di động"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-[#d6ddd5] shadow-[0_-4px_16px_rgba(9,44,34,0.08)]"
      >
        <div className="grid grid-cols-4 h-16 px-1">
          {mobileBottomPrimary.map((item) => {
            const Icon = ICONS[item.iconKey];
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-xl mx-0.5 my-1 text-[11px] font-semibold transition",
                  active
                    ? "bg-[#e7f3ee] text-[#0f4c3a]"
                    : "text-[#54665f] active:bg-stone-100"
                )}
              >
                <Icon className={cn("w-5 h-5", active && "text-[#0f4c3a]")} />
                <span className="truncate max-w-full px-1">{item.shortLabel}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 rounded-xl mx-0.5 my-1 text-[11px] font-semibold text-[#54665f] active:bg-stone-100 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
            <span>Thêm</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
