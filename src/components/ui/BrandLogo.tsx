import { cn } from "@/lib/utils";

const SIZE_CLASSES = {
  sm: "w-8 h-8 rounded-lg p-0.5",
  md: "w-10 h-10 rounded-xl p-0.5",
  lg: "w-14 h-14 rounded-2xl p-1",
  xl: "w-16 h-16 rounded-2xl p-1",
} as const;

const SURFACE_CLASSES = {
  dark: "bg-white ring-1 ring-white/25 shadow-sm",
  light: "bg-white border border-[#e3e8e2] shadow-2xs",
} as const;

export function BrandLogo({
  size = "md",
  surface = "light",
  className,
}: {
  size?: keyof typeof SIZE_CLASSES;
  surface?: keyof typeof SURFACE_CLASSES;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "shrink-0 overflow-hidden flex items-center justify-center",
        SIZE_CLASSES[size],
        SURFACE_CLASSES[surface],
        className
      )}
    >
      <img
        src="/images/dragon-golf-logo.jpg"
        alt="Dragon Golf Links"
        className="w-full h-full object-contain rounded-[inherit]"
      />
    </div>
  );
}
