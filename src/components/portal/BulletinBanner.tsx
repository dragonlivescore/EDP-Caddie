"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Megaphone, Pin } from "lucide-react";
import { cn, formatDateTimeVi } from "@/lib/utils";
import type { BulletinAnnouncement } from "@/types/domain";

export function BulletinBanner({
  announcements,
}: {
  announcements: BulletinAnnouncement[];
}) {
  const [expanded, setExpanded] = useState(false);

  if (announcements.length === 0) {
    return null;
  }

  const first = announcements[0];
  const restCount = announcements.length - 1;
  const visible = expanded ? announcements : [first];

  return (
    <section
      aria-label="Bảng tin nội bộ"
      className={cn(
        "rounded-2xl border p-3.5 sm:p-4 shadow-2xs space-y-2.5",
        first.priority === "important"
          ? "bg-amber-50/90 border-amber-300"
          : "bg-[#f0f7f4] border-[#b7d6c8]"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={cn(
              "w-7 h-7 rounded-lg flex items-center justify-center shrink-0",
              first.priority === "important"
                ? "bg-amber-200/80 text-amber-900"
                : "bg-[#0f4c3a] text-[#f6e2b3]"
            )}
          >
            <Megaphone className="w-4 h-4" />
          </div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#13221d] truncate">
            Bảng tin nội bộ ({announcements.length})
          </p>
        </div>

        {restCount > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f4c3a] hover:underline shrink-0 cursor-pointer"
          >
            {expanded ? "Thu gọn" : `Xem thêm ${restCount} tin`}
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      <ul className="space-y-2">
        {visible.map((item) => (
          <li
            key={item.id}
            className={cn(
              "rounded-xl border px-3 py-2.5 bg-white/85",
              item.priority === "important"
                ? "border-amber-200"
                : "border-[#d8e6df]"
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-bold text-[#13221d] flex items-center gap-1.5 min-w-0">
                <Pin className="w-3.5 h-3.5 text-[#0f4c3a] shrink-0" />
                <span className="break-words">{item.title}</span>
              </p>
              <span
                className={cn(
                  "text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0",
                  item.priority === "important"
                    ? "bg-red-100 text-red-800"
                    : "bg-emerald-100 text-emerald-900"
                )}
              >
                {item.priority === "important" ? "Quan trọng" : "Thông báo"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#31443d] mt-1 whitespace-pre-line break-words">
              {item.content}
            </p>
            <p className="text-[11px] text-[#54665f] mt-1.5">
              Đăng bởi <strong>{item.createdByName}</strong> ·{" "}
              {formatDateTimeVi(item.createdAt)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
