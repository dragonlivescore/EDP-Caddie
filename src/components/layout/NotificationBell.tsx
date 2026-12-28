"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Clock,
  Info,
  RefreshCw,
  X,
} from "lucide-react";
import { cn, formatDateTimeVi } from "@/lib/utils";
import type { AppNotification } from "@/types/domain";

const NOTIF_SYNC_KEY = "edp_notif_last_sync_at";
const NOTIF_SYNC_COOLDOWN_MS = 15 * 60 * 1000;

function readLastSyncAt(): number {
  try {
    const raw = window.localStorage.getItem(NOTIF_SYNC_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeLastSyncAt(ts: number): void {
  try {
    window.localStorage.setItem(NOTIF_SYNC_KEY, String(ts));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function NotificationBell({
  surface = "light",
  placement = "right",
}: {
  surface?: "dark" | "light";
  placement?: "right" | "sidebar";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async (forceSync = false) => {
    const shouldSync =
      forceSync || Date.now() - readLastSyncAt() >= NOTIF_SYNC_COOLDOWN_MS;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/notifications?limit=25&sync=${shouldSync ? "true" : "false"}`,
        {
          cache: "no-store",
        }
      );
      if (!res.ok) return;
      if (shouldSync) {
        writeLastSyncAt(Date.now());
      }
      const json = (await res.json()) as {
        data?: AppNotification[];
        unreadCount?: number;
      };
      if (Array.isArray(json.data)) {
        setItems(json.data);
      }
      if (typeof json.unreadCount === "number") {
        setUnreadCount(json.unreadCount);
      }
    } catch {
      // Ignore transient network failures
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadNotifications();
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      if (!res.ok) return;
      const now = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt: now }
        )
      );
      setUnreadCount(0);
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleSelectItem(item: AppNotification) {
    if (!item.isRead) {
      const now = new Date().toISOString();
      setItems((prev) =>
        prev.map((n) =>
          n.id === item.id ? { ...n, isRead: true, readAt: now } : n
        )
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      void fetch(`/api/notifications/${item.id}`, { method: "PATCH" });
    }
    setOpen(false);
    if (item.linkUrl) {
      router.push(item.linkUrl);
    }
  }

  const badgeText = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Thông báo"
        aria-expanded={open}
        className={cn(
          "relative w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer",
          surface === "dark"
            ? "bg-white/10 text-white hover:bg-white/20 active:bg-white/25"
            : "bg-stone-100 text-[#13221d] border border-[#d6ddd5] hover:bg-stone-200/70"
        )}
      >
        <Bell className="w-4.5 h-4.5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono flex items-center justify-center shadow-xs">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          className={cn(
            "fixed z-50 bg-white text-[#13221d] rounded-2xl border border-[#d6ddd5] shadow-2xl overflow-hidden flex flex-col max-h-[78vh]",
            placement === "sidebar"
              ? "top-16 left-3 right-3 lg:top-16 lg:left-74 lg:right-auto lg:w-[400px]"
              : "top-16 left-3 right-3 sm:left-auto sm:right-6 sm:w-[400px]"
          )}
        >
          <div className="px-4 py-3 border-b border-[#eef1ed] bg-[#f7f8f5] flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-[#13221d]">
                Thông báo ({unreadCount} chưa đọc)
              </p>
              <p className="text-[11px] text-[#54665f]">
                Cập nhật theo phạm vi vai trò của bạn
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void loadNotifications(true)}
                disabled={loading}
                aria-label="Làm mới thông báo"
                title="Làm mới thông báo"
                className="p-1.5 rounded-lg text-[#54665f] hover:bg-stone-200/70 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={cn("w-4 h-4", loading && "animate-spin")}
                />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAll}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0f4c3a] px-2.5 py-1.5 rounded-lg bg-[#e7f3ee] hover:bg-[#d5ece3] disabled:opacity-50 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Đọc hết
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng thông báo"
                className="p-1.5 rounded-lg text-[#54665f] hover:bg-stone-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-[#eef1ed]">
            {loading && items.length === 0 && (
              <div className="p-6 text-center text-xs text-[#54665f]">
                Đang tải thông báo...
              </div>
            )}

            {!loading && items.length === 0 && (
              <div className="p-8 text-center text-xs text-[#54665f]">
                Hiện chưa có thông báo nào cần xử lý.
              </div>
            )}

            {items.map((item) => {
              const Icon =
                item.severity === "urgent"
                  ? AlertTriangle
                  : item.severity === "warning"
                    ? Clock
                    : Info;
              const iconTone =
                item.severity === "urgent"
                  ? "bg-red-100 text-red-700"
                  : item.severity === "warning"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-100 text-[#0f4c3a]";

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className={cn(
                    "w-full text-left px-4 py-3 flex items-start gap-3 transition cursor-pointer",
                    item.isRead
                      ? "bg-white hover:bg-stone-50"
                      : "bg-[#f3f9f6]/80 hover:bg-[#e7f3ee]/60"
                  )}
                >
                  <div
                    className={cn(
                      "w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5",
                      iconTone
                    )}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={cn(
                          "text-xs truncate",
                          item.isRead
                            ? "font-semibold text-[#13221d]"
                            : "font-bold text-[#092c22]"
                        )}
                      >
                        {item.title}
                      </p>
                      {!item.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#0f4c3a] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#54665f] leading-relaxed line-clamp-2">
                      {item.message}
                    </p>
                    <p className="text-[10px] font-mono text-stone-400">
                      {formatDateTimeVi(item.createdAt)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
