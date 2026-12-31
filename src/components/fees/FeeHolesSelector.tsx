"use client";

import { Minus, Plus } from "lucide-react";
import { FEE_HOLE_OPTIONS } from "@/lib/fees/period";
import type { FeeHoles } from "@/types/domain";

const STANDARD_HOLE_OPTIONS = FEE_HOLE_OPTIONS.filter((opt) => opt.holes <= 36);
const HIGH_HOLE_VALUES: FeeHoles[] = [45, 54, 63, 72];
const MIN_HIGH_HOLES: FeeHoles = 45;
const MAX_HIGH_HOLES: FeeHoles = 72;

interface FeeHolesSelectorProps {
  value: FeeHoles;
  onChange: (holes: FeeHoles) => void;
  compact?: boolean;
}

export function FeeHolesSelector({
  value,
  onChange,
  compact = false,
}: FeeHolesSelectorProps) {
  const isHighSelected = value >= MIN_HIGH_HOLES;
  const highOption =
    FEE_HOLE_OPTIONS.find((opt) => opt.holes === (isHighSelected ? value : MIN_HIGH_HOLES)) ??
    FEE_HOLE_OPTIONS[4];

  const handleDecrement = () => {
    if (!isHighSelected) return;
    const idx = HIGH_HOLE_VALUES.indexOf(value);
    if (idx > 0) {
      onChange(HIGH_HOLE_VALUES[idx - 1]);
    } else {
      // Từ 45 hố (2.5) giảm nửa hệ số (0.5) về 36 hố (2)
      onChange(36);
    }
  };

  const handleIncrement = () => {
    if (!isHighSelected) {
      onChange(MIN_HIGH_HOLES);
      return;
    }
    const idx = HIGH_HOLE_VALUES.indexOf(value);
    if (idx >= 0 && idx < HIGH_HOLE_VALUES.length - 1) {
      onChange(HIGH_HOLE_VALUES[idx + 1]);
    }
  };

  const canDecrement = isHighSelected;
  const canIncrement = !isHighSelected || value < MAX_HIGH_HOLES;

  return (
    <div className="space-y-2">
      {/* 4 mức phổ biến: 9, 18, 27, 36 hố */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {STANDARD_HOLE_OPTIONS.map((opt) => {
          const active = value === opt.holes;
          return (
            <button
              key={opt.holes}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.holes)}
              className={`${compact ? "min-h-[42px] px-2.5 py-1.5" : "min-h-[46px] px-3 py-2"} rounded-xl border flex items-center justify-between transition cursor-pointer ${
                active
                  ? "bg-[#08634e] text-white border-[#08634e] shadow-xs"
                  : "bg-white text-[#15342d] border-[#cfe5d8] hover:bg-[#f0f7f2]"
              }`}
            >
              <span className={compact ? "text-xs font-bold" : "text-sm font-bold"}>
                {opt.label}
              </span>
              <span
                className={`text-xs font-mono font-bold px-2 py-0.5 rounded-lg ${
                  active
                    ? "bg-white/20 text-[#f6e2b3]"
                    : "bg-[#f0f7f2] text-[#08634e]"
                }`}
              >
                {opt.shortFee}
              </span>
            </button>
          );
        })}
      </div>

      {/* Từ 45 hố trở lên (45 → 72 hố): 1 ô gọn với nút - / + tăng giảm 0.5 hệ số */}
      <div
        className={`rounded-xl border flex items-center justify-between gap-1.5 px-1.5 py-1 transition ${
          isHighSelected
            ? "bg-[#08634e] text-white border-[#08634e] shadow-xs"
            : "bg-white text-[#15342d] border-[#cfe5d8]"
        }`}
      >
        <button
          type="button"
          onClick={handleDecrement}
          disabled={!canDecrement}
          aria-label="Giảm 9 hố (0.5 hệ số)"
          className={`w-9 h-8 rounded-lg flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
            isHighSelected
              ? "bg-white/15 hover:bg-white/25 text-white"
              : "bg-[#f0f7f2] hover:bg-[#e1efe7] text-[#08634e]"
          }`}
        >
          <Minus className="w-4 h-4" />
        </button>

        <button
          type="button"
          aria-pressed={isHighSelected}
          onClick={() => {
            if (!isHighSelected) onChange(MIN_HIGH_HOLES);
          }}
          className={`flex-1 min-w-0 h-8 px-2 rounded-lg flex items-center justify-center gap-2 ${
            isHighSelected ? "cursor-default" : "cursor-pointer"
          }`}
        >
          <span
            className={`text-xs font-bold truncate ${
              isHighSelected ? "text-white" : "text-[#536d64]"
            }`}
          >
            {isHighSelected ? highOption.label : "Từ 45 hố trở lên (45 hố)"}
          </span>
          <span
            className={`text-xs font-mono font-bold px-2 py-0.5 rounded-md shrink-0 ${
              isHighSelected
                ? "bg-white/20 text-[#f6e2b3]"
                : "bg-[#f0f7f2] text-[#08634e]"
            }`}
          >
            {highOption.shortFee}
          </span>
        </button>

        <button
          type="button"
          onClick={handleIncrement}
          disabled={!canIncrement}
          aria-label="Tăng 9 hố (0.5 hệ số)"
          className={`w-9 h-8 rounded-lg flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
            isHighSelected
              ? "bg-white/15 hover:bg-white/25 text-white"
              : "bg-[#f0f7f2] hover:bg-[#e1efe7] text-[#08634e]"
          }`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
