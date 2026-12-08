"use client";

import { AlertTriangle, Award, Scale, Users } from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { getPerformanceBand } from "@/lib/assessments/scoring";
import { cn } from "@/lib/utils";
import type {
  AssessmentAssignmentListItem,
  CalibrationOverview,
} from "@/types/domain";

export function CalibrationTab({
  calibration,
  onSelectCalTarget,
}: {
  calibration: CalibrationOverview;
  onSelectCalTarget: (item: AssessmentAssignmentListItem) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-xs text-emerald-950 flex items-start gap-2.5">
        <Scale className="w-4 h-4 text-[#0f4c3a] shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">
            Hiệu chỉnh mặt bằng điểm giữa các Tổ (Calibration)
          </p>
          <p className="mt-0.5 text-emerald-900/85">
            So sánh điểm trung bình giữa Tổ 1–4 để đảm bảo công bằng giữa các tổ trưởng, đánh giá thực chất và không ép tỷ lệ % phân loại.
          </p>
        </div>
      </div>

      {/* Cross-team Table */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-[#e3e8e2] flex items-center gap-2">
          <Users className="w-4 h-4 text-[#0f4c3a]" />
          <h2 className="text-sm font-bold text-[#13221d]">
            Đối chiếu mặt bằng điểm theo Tổ / Đội
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[11px] font-bold uppercase text-[#54665f]">
                <th className="py-2.5 px-4">Tổ / Đội</th>
                <th className="py-2.5 px-3 text-right">Quân số</th>
                <th className="py-2.5 px-3 text-right">Đã chấm</th>
                <th className="py-2.5 px-3 text-right">TB Tự chấm</th>
                <th className="py-2.5 px-3 text-right">TB Quản lý</th>
                <th className="py-2.5 px-3 text-right">TB Hiệu chỉnh</th>
                <th className="py-2.5 px-3 text-right">Min – Max</th>
                <th className="py-2.5 px-4 text-right">Lệch ≥ 0.75</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {calibration.teams.map((t) => (
                <tr key={t.teamId}>
                  <td className="py-2.5 px-4 font-bold text-[#13221d]">
                    {t.teamName}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    {t.totalCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    {t.scoredCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-sky-800">
                    {t.avgSelfScore?.toFixed(2) ?? "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-emerald-800 font-semibold">
                    {t.avgManagerScore?.toFixed(2) ?? "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0f4c3a]">
                    {t.avgEffectiveScore?.toFixed(2) ?? "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#54665f]">
                    {t.minScore !== null && t.maxScore !== null
                      ? `${t.minScore.toFixed(2)} – ${t.maxScore.toFixed(2)}`
                      : "—"}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono">
                    {t.largeDiscrepancyCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                        {t.largeDiscrepancyCount}
                      </span>
                    ) : (
                      "0"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Band distribution (informational only) */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
        <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
          <Award className="w-4 h-4 text-[#c59b43]" />
          Phân bố mức điểm thực tế (Tham khảo — Không áp chỉ tiêu cứng)
        </h3>
        <div className="grid sm:grid-cols-5 gap-2.5">
          {calibration.bandDistribution.map((b) => (
            <div
              key={b.bandKey}
              className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-3"
            >
              <p className="text-[11px] font-semibold text-[#54665f]">
                {b.label}
              </p>
              <p className="text-lg font-bold font-mono text-[#13221d] mt-1">
                {b.count}{" "}
                <span className="text-xs font-normal text-[#54665f]">
                  ({b.percent}%)
                </span>
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Flagged Assignments needing Calibration */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
        <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          Danh sách cần lưu ý hiệu chỉnh (Chênh lệch ≥ 0.75 hoặc ≥ 2 lần phạt)
        </h3>
        <div className="space-y-2">
          {calibration.flaggedAssignments.map((item) => {
            const band = getPerformanceBand(
              item.calibratedTotalScore ?? item.managerTotalScore
            );
            return (
              <div
                key={item.id}
                className="p-3 rounded-xl border border-[#e3e8e2] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <CdCodeBadge
                    code={item.cdCode}
                    fallbackLabel={item.employeeCode}
                    size="sm"
                  />
                  <div>
                    <p className="text-xs font-bold text-[#13221d]">
                      {item.employeeName}{" "}
                      <span className="font-normal text-[#54665f]">
                        · {item.teamName}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#54665f]">
                      Tự chấm:{" "}
                      <strong className="font-mono">
                        {item.selfTotalScore?.toFixed(2) ?? "—"}
                      </strong>{" "}
                      · Quản lý:{" "}
                      <strong className="font-mono">
                        {item.managerTotalScore?.toFixed(2) ?? "—"}
                      </strong>{" "}
                      · Chênh lệch:{" "}
                      <strong className="font-mono text-amber-800">
                        {item.discrepancyGap.toFixed(2)}
                      </strong>{" "}
                      · Phạt:{" "}
                      <strong className="font-mono">
                        {item.opsQuick.penaltyCount} lần (
                        {item.opsQuick.totalPenaltyDays} ngày)
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                      band.badgeClass
                    )}
                  >
                    {item.calibratedTotalScore !== null
                      ? `Đã hiệu chỉnh: ${item.calibratedTotalScore.toFixed(2)}`
                      : band.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectCalTarget(item)}
                    className="px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer"
                  >
                    Hiệu chỉnh
                  </button>
                </div>
              </div>
            );
          })}
          {calibration.flaggedAssignments.length === 0 && (
            <p className="text-xs text-[#54665f] py-4 text-center">
              Chưa có hồ sơ nào chênh lệch lớn trong kỳ này.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
