"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Cake,
  CalendarClock,
  ClipboardCheck,
  FileBarChart2,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Languages,
  LayoutDashboard,
  Menu,
  ReceiptText,
  ScrollText,
  Search,
  Shield,
  TrendingUp,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { GlobalCommandSearch } from "@/components/layout/GlobalCommandSearch";
import { ChangePasswordModal } from "@/components/auth/ChangePasswordModal";
import { SessionKeepAlive } from "@/components/auth/SessionKeepAlive";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { cn } from "@/lib/utils";

export interface AdminNavItem {
  href: string;
  label: string;
  shortLabel: string;
  iconKey:
    | "dashboard"
    | "fees"
    | "employees"
    | "birthdays"
    | "languages"
    | "ops"
    | "assessments"
    | "idp"
    | "talent"
    | "reports"
    | "import"
    | "users"
    | "audit";
  badge?: string;
}

const ICONS = {
  dashboard: LayoutDashboard,
  fees: ReceiptText,
  employees: Users,
  birthdays: Cake,
  languages: Languages,
  ops: CalendarClock,
  assessments: ClipboardCheck,
  idp: GraduationCap,
  talent: TrendingUp,
  reports: FileBarChart2,
  import: FileSpreadsheet,
  users: Shield,
  audit: ScrollText,
};

export function AdminNavShell({
  navItems,
  roleLabel,
  roleShortLabel,
  userName,
  userCdCode,
  scopeNote: _scopeNote,
  mode,
  hasEmployeeProfile,
  children,
}: {
  navItems: AdminNavItem[];
  roleLabel: string;
  roleShortLabel: string;
  userName: string;
  userCdCode?: string | null;
  scopeNote: string;
  mode: "postgres" | "supabase" | "sandbox";
  hasEmployeeProfile: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/admin") return pathname === "/admin";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // Các mục chính trên thanh điều hướng đáy Mobile (thao tác 1 tay)
  const mobileBottomPrimary = navItems.slice(0, 4);
  const mobileGridCols =
    mobileBottomPrimary.length === 1
      ? "grid-cols-2"
      : mobileBottomPrimary.length === 2
        ? "grid-cols-3"
        : mobileBottomPrimary.length === 3
          ? "grid-cols-4"
          : "grid-cols-5";

  return (
    <div className="min-h-screen bg-[#f4f7f5] flex flex-col lg:flex-row">
      {/* MOBILE TOP BAR (< lg) */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#092c22] text-white border-b border-white/10">
        <div className="px-3.5 h-14 flex items-center justify-between gap-2">
          <Link href="/admin" className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="sm" surface="dark" />
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight truncate">Dragon Golf Links</p>
              <div className="flex items-center gap-1.5 min-w-0">
                {userCdCode && (
                  <CdCodeBadge code={userCdCode} size="sm" variant="gold" className="px-1.5 py-0 text-[10px] min-w-0" />
                )}
                <p className="text-[10px] text-[#e7cf96] font-medium truncate">
                  {roleShortLabel} · {userName.split("(")[0].trim()}
                </p>
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Tìm kiếm nhanh CD"
              className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center active:bg-white/20 cursor-pointer"
            >
              <Search className="w-4.5 h-4.5" />
            </button>
            <NotificationBell surface="dark" placement="right" />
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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#e7cf96] text-[#092c22]">
                        {roleLabel}
                      </span>
                      {userCdCode && (
                        <CdCodeBadge code={userCdCode} size="sm" variant="gold" />
                      )}
                    </div>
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
                  Quản lý Nội bộ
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
                  Hồ sơ Cá nhân
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setPasswordModalOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium bg-white/10 text-white hover:bg-white/15 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-[#e7cf96]" />
                Đổi mật khẩu
              </button>
              <div className="flex items-center justify-between pt-1">
                {mode === "sandbox" ? (
                  <span className="text-[11px] font-mono text-emerald-200/70">
                    Thử nghiệm
                  </span>
                ) : (
                  <span />
                )}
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
          <div className="px-5 py-4 border-b border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Link href="/admin" className="flex items-center gap-3 min-w-0">
                <BrandLogo size="md" surface="dark" />
                <div className="min-w-0">
                  <p className="font-bold text-sm text-white leading-tight truncate">
                    Dragon Golf Links
                  </p>
                  <p className="text-[11px] text-emerald-200/75 truncate">
                    Bộ phận Điều hành gôn
                  </p>
                </div>
              </Link>
              <NotificationBell surface="dark" placement="sidebar" />
            </div>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-emerald-100/85 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-[#e7cf96] shrink-0" />
                <span className="truncate">Tìm nhanh CD...</span>
              </span>
              <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/25 text-[#e7cf96] shrink-0">
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Role Banner */}
          <div className="px-4 py-3.5 border-b border-white/10 bg-white/5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#e7cf96] text-[#092c22]">
                  {roleShortLabel}
                </span>
                {userCdCode && (
                  <CdCodeBadge code={userCdCode} size="sm" variant="gold" />
                )}
              </div>
              {mode === "sandbox" && (
                <span className="text-[10px] font-mono text-emerald-200/80">
                  Thử nghiệm
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-white mt-1.5 leading-snug">
              {userName}
            </p>
          </div>

          {/* Active Navigation */}
          <nav className="p-3 space-y-1">
            <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/60">
              Đang hoạt động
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
              Hồ sơ Cá nhân
            </Link>
          )}
          <button
            type="button"
            onClick={() => setPasswordModalOpen(true)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-emerald-100/85 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#e7cf96]" />
            Đổi mật khẩu
          </button>
          <div className="pt-1 flex items-center justify-end px-2">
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
        <div className={cn("grid h-16 px-1", mobileGridCols)}>
          {mobileBottomPrimary.map((item) => {
            const Icon = ICONS[item.iconKey];
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-xl mx-0.5 my-1 text-[10px] font-semibold transition",
                  active
                    ? "bg-[#e7f3ee] text-[#0f4c3a]"
                    : "text-[#54665f] active:bg-stone-100"
                )}
              >
                <Icon className={cn("w-5 h-5", active && "text-[#0f4c3a]")} />
                <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 rounded-xl mx-0.5 my-1 text-[10px] font-semibold text-[#54665f] active:bg-stone-100 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
            <span>Thêm</span>
          </button>
        </div>
      </nav>
      <GlobalCommandSearch
        open={searchOpen}
        onOpenChange={setSearchOpen}
        navItems={navItems}
      />
      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />
      <SessionKeepAlive />
    </div>
  );
}
