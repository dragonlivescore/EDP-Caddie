import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Compass,
  Minus,
  XCircle,
} from "lucide-react";
import type { CareerPathProfile } from "@/types/domain";

export function CareerPathCard({ profile }: { profile: CareerPathProfile }) {
  const delta = profile.deltaView;

  return (
    <section className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#0f4c3a]" />
            <h2 className="text-base font-bold text-[#13221d]">
              Lộ trình Nghề nghiệp Cá nhân (Trần: Caddie Master)
            </h2>
          </div>
          <p className="text-xs text-[#54665f] mt-0.5">{profile.ceilingNote}</p>
        </div>

        {delta.latestScore !== null && (
          <div className="flex items-center gap-2 bg-[#f7f8f5] border border-[#e3e8e2] rounded-xl px-3 py-1.5 text-xs">
            <span className="text-[#54665f]">Điểm EDP:</span>
            <strong className="font-mono text-[#13221d]">
              {delta.latestScore.toFixed(2)}/5
            </strong>
            {delta.delta !== null && (
              <span
                className={`inline-flex items-center gap-0.5 font-mono font-bold ${
                  delta.direction === "up"
                    ? "text-emerald-700"
                    : delta.direction === "down"
                      ? "text-red-700"
                      : "text-stone-600"
                }`}
              >
                {delta.direction === "up" ? (
                  <ArrowUp className="w-3.5 h-3.5" />
                ) : delta.direction === "down" ? (
                  <ArrowDown className="w-3.5 h-3.5" />
                ) : (
                  <Minus className="w-3.5 h-3.5" />
                )}
                {delta.delta >= 0 ? `+${delta.delta.toFixed(2)}` : delta.delta.toFixed(2)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 7-step horizontal ladder */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {profile.steps.map((step) => (
          <div
            key={step.positionCode}
            className={`rounded-xl border p-2.5 text-xs space-y-1 ${
              step.isCurrent
                ? "bg-[#0f4c3a] text-white border-[#0f4c3a]"
                : step.isReached
                  ? "bg-emerald-50/70 text-[#13221d] border-emerald-200"
                  : step.isNextTarget
                    ? "bg-amber-50/80 text-[#13221d] border-amber-300"
                    : "bg-[#f7f8f5] text-[#54665f] border-[#e3e8e2]"
            }`}
          >
            <p className="text-[10px] font-mono opacity-80">
              Bước {step.stepOrder}
              {step.isCurrent
                ? " · Hiện tại"
                : step.isNextTarget
                  ? " · Mục tiêu kế"
                  : ""}
            </p>
            <p className="font-bold leading-tight">{step.label}</p>
          </div>
        ))}
      </div>

      {/* Next step requirements */}
      {!profile.isOutsideLadder && profile.nextStepRequirements.length > 0 && (
        <div className="rounded-xl border border-[#e3e8e2] bg-[#f7f8f5] p-3.5 space-y-2">
          <p className="text-xs font-bold text-[#13221d]">
            Điều kiện lên bước kế tiếp (Thâm niên {profile.tenureMonths} tháng · Phạt 6 tháng: {profile.penaltyDaysLast6Months} ngày)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {profile.nextStepRequirements.map((req) => (
              <div
                key={req.key}
                className="flex items-center justify-between gap-2 bg-white rounded-lg border border-[#e3e8e2] px-3 py-2 text-xs"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  {req.met ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span className="truncate font-medium text-[#13221d]">
                    {req.label}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-[#54665f] shrink-0">
                  {req.currentText} / {req.requiredText}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
