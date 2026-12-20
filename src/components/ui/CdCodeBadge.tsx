import { cn } from "@/lib/utils";

/**
 * Badge định danh nổi bật cho Mã số CD (VD: 03, 78, 212).
 * Luôn đặt TRƯỚC Họ và tên vì cả khách hàng lẫn quản lý đều gọi Mã số CD trước.
 */
export function CdCodeBadge({
  code,
  fallbackLabel = "QL",
  size = "md",
  variant = "primary",
  className,
}: {
  code: string | null | undefined;
  fallbackLabel?: string;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "gold" | "soft";
  className?: string;
}) {
  if (!code) {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center rounded-lg font-cd-number font-bold tracking-normal shrink-0 bg-stone-200/80 text-stone-700",
          size === "sm" && "px-2 py-0.5 text-[11px] min-w-[38px]",
          size === "md" && "px-2.5 py-1 text-xs min-w-[46px]",
          size === "lg" && "px-3 py-1.5 text-sm min-w-[56px]",
          className
        )}
      >
        {fallbackLabel}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center gap-1 rounded-xl font-cd-number font-bold tracking-normal shrink-0 shadow-xs",
        variant === "primary" && "bg-[#0f4c3a] text-[#f6e2b3] ring-1 ring-[#092c22]/20",
        variant === "gold" && "bg-[#e7cf96] text-[#092c22] ring-1 ring-[#c59b43]/40",
        variant === "soft" && "bg-[#e7f3ee] text-[#0f4c3a] ring-1 ring-[#0f4c3a]/20",
        size === "sm" && "px-2 py-0.5 text-xs min-w-[46px]",
        size === "md" && "px-2.5 py-1 text-sm min-w-[54px]",
        size === "lg" && "px-3.5 py-2 text-lg sm:text-xl min-w-[70px]",
        className
      )}
      title={`Mã số CD ${code}`}
    >
      <span
        className={cn(
          "font-sans font-semibold uppercase opacity-80",
          size === "sm" && "text-[9px]",
          size === "md" && "text-[10px]",
          size === "lg" && "text-xs"
        )}
      >
        CD
      </span>
      <span>{code}</span>
    </span>
  );
}
