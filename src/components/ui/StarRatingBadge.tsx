"use client";

import { useId } from "react";
import { scoreToQuarterStars } from "@/lib/assessments/scoring";
import { cn } from "@/lib/utils";

/**
 * Hiển thị 5 ngôi sao chia 4 nấc mỗi sao (0%, 25%, 50%, 75%, 100%) kèm điểm tổng 2 chữ số.
 */
export function StarRatingBadge({
  score,
  size = "sm",
  showNumeric = true,
  className,
}: {
  score: number | null;
  size?: "xs" | "sm" | "md";
  showNumeric?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const quarterStars = scoreToQuarterStars(score);

  if (quarterStars === null || score === null) {
    return (
      <span className={cn("text-[11px] text-[#54665f]", className)}>
        Chưa có sao
      </span>
    );
  }

  const starPx = size === "xs" ? 12 : size === "md" ? 16 : 14;
  const starPath =
    "M12 2.25l2.92 5.92 6.53.95-4.72 4.6 1.11 6.51L12 17.16l-5.84 3.07 1.11-6.51-4.72-4.6 6.53-.95L12 2.25z";

  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}
      title={`Điểm: ${score.toFixed(2)} / 5.00 (${quarterStars.toFixed(2)} sao)`}
    >
      <span className="inline-flex items-center gap-0.5" aria-label={`${quarterStars} sao`}>
        {[0, 1, 2, 3, 4].map((idx) => {
          const rawFill = Math.min(1, Math.max(0, quarterStars - idx));
          // Làm tròn đúng 4 nấc: 0, 0.25, 0.5, 0.75, 1
          const pct = Math.round(rawFill * 4) * 25;
          const gradId = `star-${uid}-${idx}`;

          return (
            <svg
              key={idx}
              width={starPx}
              height={starPx}
              viewBox="0 0 24 24"
              className="shrink-0"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset={`${pct}%`} stopColor="#d99b1e" />
                  <stop offset={`${pct}%`} stopColor="#f8fafc" />
                </linearGradient>
              </defs>
              <path
                d={starPath}
                fill={`url(#${gradId})`}
                stroke="#c59b43"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          );
        })}
      </span>

      {showNumeric && (
        <span
          className={cn(
            "font-mono font-bold text-[#0f4c3a]",
            size === "xs" ? "text-[11px]" : size === "md" ? "text-sm" : "text-xs"
          )}
        >
          {score.toFixed(2)}
        </span>
      )}
    </span>
  );
}
