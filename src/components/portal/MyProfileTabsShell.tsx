"use client";

import { useState } from "react";
import {
  CalendarClock,
  ClipboardCheck,
  ReceiptText,
  UserCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type MyProfileTabKey = "fee" | "ops" | "edp" | "profile";

interface MyProfileTabsShellProps {
  initialTab?: MyProfileTabKey;
  edpEnabled: boolean;
  opsAlertCount?: number;
  edpBadgeCount?: number;
  feeContent: React.ReactNode;
  opsContent: React.ReactNode;
  edpContent?: React.ReactNode;
  profileContent: React.ReactNode;
}

export function MyProfileTabsShell({
  initialTab = "fee",
  edpEnabled,
  opsAlertCount = 0,
  edpBadgeCount = 0,
  feeContent,
  opsContent,
  edpContent,
  profileContent,
}: MyProfileTabsShellProps) {
  const safeInitial: MyProfileTabKey =
    initialTab === "edp" && !edpEnabled ? "fee" : initialTab;
  const [activeTab, setActiveTab] = useState<MyProfileTabKey>(safeInitial);

  const tabs: Array<{
    key: MyProfileTabKey;
    label: string;
    shortLabel: string;
    icon: typeof ReceiptText;
    badge?: number;
    badgeTone?: string;
  }> = [
    {
      key: "fee",
      label: "Ký fee",
      shortLabel: "Ký fee",
      icon: ReceiptText,
    },
    {
      key: "ops",
      label: "Phạt & Nghỉ",
      shortLabel: "Phạt/Nghỉ",
      icon: CalendarClock,
      badge: opsAlertCount > 0 ? opsAlertCount : undefined,
      badgeTone: "bg-red-600 text-white",
    },
    ...(edpEnabled
      ? [
          {
            key: "edp" as const,
            label: "Đánh giá",
            shortLabel: "Đánh giá",
            icon: ClipboardCheck,
            badge: edpBadgeCount > 0 ? edpBadgeCount : undefined,
            badgeTone: "bg-amber-500 text-white",
          },
        ]
      : []),
    {
      key: "profile",
      label: "Hồ sơ",
      shortLabel: "Hồ sơ",
      icon: UserCircle,
    },
  ];

  function handleSelectTab(next: MyProfileTabKey) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        if (next === "fee") url.searchParams.delete("tab");
        else url.searchParams.set("tab", next);
        window.history.replaceState(null, "", url.toString());
      } catch {
        // ignore URL update issues
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Desktop / Tablet Top Pill Tabs */}
      <div
        role="tablist"
        aria-label="Mục hồ sơ cá nhân"
        className="hidden lg:flex items-center gap-2 bg-white rounded-2xl border border-[#dce9e1] p-1.5 shadow-2xs"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectTab(tab.key)}
              className={cn(
                "flex-1 min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold transition inline-flex items-center justify-center gap-2 cursor-pointer",
                active
                  ? "bg-[#0f4c3a] text-white shadow-2xs"
                  : "text-[#4b5d56] hover:bg-[#f0f7f2] hover:text-[#0f4c3a]"
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={cn(
                    "min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-mono font-bold inline-flex items-center justify-center",
                    active ? "bg-[#e7cf96] text-[#092c22]" : tab.badgeTone
                  )}
                >
                  {tab.badge > 9 ? "9+" : tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Panels (kept mounted via CSS so period/filter/draft state persists across tab switches) */}
      <div
        role="tabpanel"
        hidden={activeTab !== "fee"}
        className={activeTab === "fee" ? "space-y-4 sm:space-y-5" : "hidden"}
      >
        {feeContent}
      </div>
      <div
        role="tabpanel"
        hidden={activeTab !== "ops"}
        className={activeTab === "ops" ? "space-y-4 sm:space-y-5" : "hidden"}
      >
        {opsContent}
      </div>
      {edpEnabled && (
        <div
          role="tabpanel"
          hidden={activeTab !== "edp"}
          className={activeTab === "edp" ? "space-y-4 sm:space-y-5" : "hidden"}
        >
          {edpContent}
        </div>
      )}
      <div
        role="tabpanel"
        hidden={activeTab !== "profile"}
        className={activeTab === "profile" ? "space-y-4 sm:space-y-5" : "hidden"}
      >
        {profileContent}
      </div>

      {/* Mobile Bottom Navigation Bar (1-handed reach, >= 48px touch targets) */}
      <nav
        aria-label="Điều hướng nhanh Caddie"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-[#d6ddd5] shadow-[0_-4px_16px_rgba(9,44,34,0.08)] pb-[env(safe-area-inset-bottom)]"
      >
        <div
          className={cn(
            "grid h-16 px-1",
            tabs.length === 4 ? "grid-cols-4" : "grid-cols-3"
          )}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectTab(tab.key)}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-0.5 rounded-xl mx-0.5 my-1 text-[11px] font-semibold transition cursor-pointer",
                  active
                    ? "bg-[#e7f3ee] text-[#0f4c3a] font-bold"
                    : "text-[#54665f] active:bg-stone-100"
                )}
              >
                <div className="relative">
                  <Icon className={cn("w-5 h-5", active && "text-[#0f4c3a]")} />
                  {tab.badge && (
                    <span
                      className={cn(
                        "absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold flex items-center justify-center",
                        tab.badgeTone
                      )}
                    >
                      {tab.badge > 9 ? "9+" : tab.badge}
                    </span>
                  )}
                </div>
                <span className="truncate max-w-full px-0.5">
                  {tab.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
