"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import type { AdminNavItem } from "@/components/layout/AdminNavShell";
import { cn, normalizeVietnamese } from "@/lib/utils";
import type { CaddieGrade, EmploymentStatus } from "@/types/domain";

const RECENT_STORAGE_KEY = "edp_caddie_recent_searches_v1";
const MAX_RECENT = 6;

interface SearchEmployeeItem {
  id: string;
  cdCode: string | null;
  employeeCode: string;
  fullName: string;
  teamName: string | null;
  teamCode: string | null;
  positionName: string;
  caddieGrade: CaddieGrade | null;
  employmentStatus: EmploymentStatus;
}

type PaletteEntry =
  | { kind: "employee"; item: SearchEmployeeItem }
  | { kind: "nav"; nav: AdminNavItem };

function readRecentSearches(): SearchEmployeeItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(item: SearchEmployeeItem): SearchEmployeeItem[] {
  const existing = readRecentSearches().filter((x) => x.id !== item.id);
  const next = [item, ...existing].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export function GlobalCommandSearch({
  open,
  onOpenChange,
  navItems,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  navItems: AdminNavItem[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchEmployeeItem[]>([]);
  const [recent, setRecent] = useState<SearchEmployeeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      } else if (open && e.key === "Escape") {
        e.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setRecent(readRecentSearches());
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery("");
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&limit=12`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { data?: SearchEmployeeItem[] };
        if (Array.isArray(json.data)) {
          setResults(json.data);
          setActiveIndex(0);
        }
      } catch {
        // Ignore aborted or failed requests
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const matchingNavItems = useMemo(() => {
    const q = normalizeVietnamese(query.trim());
    if (!q) return navItems;
    return navItems.filter((item) =>
      normalizeVietnamese(`${item.label} ${item.shortLabel}`).includes(q)
    );
  }, [navItems, query]);

  const flatEntries = useMemo<PaletteEntry[]>(() => {
    const trimmed = query.trim();
    const entries: PaletteEntry[] = [];
    if (trimmed) {
      for (const item of results) {
        entries.push({ kind: "employee", item });
      }
      for (const nav of matchingNavItems.slice(0, 4)) {
        entries.push({ kind: "nav", nav });
      }
    } else {
      for (const item of recent) {
        entries.push({ kind: "employee", item });
      }
      for (const nav of navItems) {
        entries.push({ kind: "nav", nav });
      }
    }
    return entries;
  }, [matchingNavItems, navItems, query, recent, results]);

  function selectEntry(entry: PaletteEntry) {
    if (entry.kind === "employee") {
      setRecent(saveRecentSearch(entry.item));
      onOpenChange(false);
      router.push(`/admin/employees/${entry.item.id}`);
    } else {
      onOpenChange(false);
      router.push(entry.nav.href);
    }
  }

  function clearRecent() {
    try {
      window.localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setRecent([]);
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (flatEntries.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % flatEntries.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + flatEntries.length) % flatEntries.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flatEntries[activeIndex] ?? flatEntries[0];
      if (target) selectEntry(target);
    }
  }

  if (!open) return null;

  const trimmed = query.trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm toàn cục"
      className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-6 pt-12 sm:pt-20"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={() => onOpenChange(false)}
      />

      <div className="relative z-10 w-full max-w-xl bg-white rounded-2xl border border-[#d6ddd5] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-4 py-3 border-b border-[#eef1ed] flex items-center gap-2.5">
          <Search className="w-4.5 h-4.5 text-[#0f4c3a] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Gõ Mã số CD (03, 78, 212) hoặc họ tên không dấu..."
            className="flex-1 text-sm text-[#13221d] placeholder:text-stone-400 focus:outline-none bg-transparent"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="p-1 rounded-lg text-stone-400 hover:text-[#13221d] cursor-pointer"
              aria-label="Xóa từ khóa"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="text-[11px] font-mono px-2 py-1 rounded-md border border-[#d6ddd5] text-[#54665f] hover:bg-stone-100 cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="overflow-y-auto p-2 space-y-3">
          {trimmed ? (
            <>
              <div>
                <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#54665f]">
                  {loading ? "Đang tìm nhân sự..." : `Kết quả nhân sự (${results.length})`}
                </p>
                {!loading && results.length === 0 && (
                  <p className="px-3 py-4 text-xs text-[#54665f]">
                    Không tìm thấy CD nào khớp với &ldquo;{trimmed}&rdquo; trong phạm vi của bạn.
                  </p>
                )}
                <div className="space-y-1">
                  {results.map((item, idx) => {
                    const isSelected = activeIndex === idx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectEntry({ kind: "employee", item })}
                        onMouseEnter={() => setActiveIndex(idx)}
                        className={cn(
                          "w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition cursor-pointer",
                          isSelected ? "bg-[#e7f3ee]" : "hover:bg-stone-50"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CdCodeBadge
                            code={item.cdCode}
                            fallbackLabel={item.employeeCode}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#13221d] truncate">
                              {item.fullName}
                            </p>
                            <p className="text-[11px] text-[#54665f] truncate">
                              {item.teamName || "Chưa phân tổ"} ·{" "}
                              {item.caddieGrade
                                ? `Hạng ${item.caddieGrade}`
                                : item.positionName}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#0f4c3a] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {matchingNavItems.length > 0 && (
                <div>
                  <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#54665f]">
                    Phân hệ liên quan
                  </p>
                  <div className="space-y-1">
                    {matchingNavItems.slice(0, 4).map((nav, navIdx) => {
                      const entryIdx = results.length + navIdx;
                      const isSelected = activeIndex === entryIdx;
                      return (
                        <button
                          key={nav.href}
                          type="button"
                          onClick={() => selectEntry({ kind: "nav", nav })}
                          onMouseEnter={() => setActiveIndex(entryIdx)}
                          className={cn(
                            "w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-medium transition cursor-pointer",
                            isSelected ? "bg-[#e7f3ee] text-[#092c22]" : "text-[#13221d] hover:bg-stone-50"
                          )}
                        >
                          <span>{nav.label}</span>
                          <span className="text-[10px] font-mono text-[#54665f]">
                            {nav.href}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {recent.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#54665f]">
                      <Clock className="w-3 h-3" /> Tìm gần đây
                    </span>
                    <button
                      type="button"
                      onClick={clearRecent}
                      className="inline-flex items-center gap-1 text-[10px] text-stone-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Xóa lịch sử
                    </button>
                  </div>
                  <div className="space-y-1">
                    {recent.map((item, idx) => {
                      const isSelected = activeIndex === idx;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectEntry({ kind: "employee", item })}
                          onMouseEnter={() => setActiveIndex(idx)}
                          className={cn(
                            "w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition cursor-pointer",
                            isSelected ? "bg-[#e7f3ee]" : "hover:bg-stone-50"
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <CdCodeBadge
                              code={item.cdCode}
                              fallbackLabel={item.employeeCode}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#13221d] truncate">
                                {item.fullName}
                              </p>
                              <p className="text-[10px] text-[#54665f] truncate">
                                {item.teamName || "—"}
                              </p>
                            </div>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-[#54665f] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#54665f]">
                  Đi nhanh tới phân hệ
                </p>
                <div className="grid sm:grid-cols-2 gap-1">
                  {navItems.map((nav, navIdx) => {
                    const entryIdx = recent.length + navIdx;
                    const isSelected = activeIndex === entryIdx;
                    return (
                      <button
                        key={nav.href}
                        type="button"
                        onClick={() => selectEntry({ kind: "nav", nav })}
                        onMouseEnter={() => setActiveIndex(entryIdx)}
                        className={cn(
                          "text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-medium transition cursor-pointer",
                          isSelected
                            ? "bg-[#e7f3ee] text-[#092c22]"
                            : "text-[#13221d] hover:bg-stone-50"
                        )}
                      >
                        <span className="truncate">{nav.label}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
