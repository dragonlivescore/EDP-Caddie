import { formatCompetencyGroupShortCode } from "@/lib/assessments/scoring";
import type { GroupScoreBreakdown } from "@/types/domain";

export function CompetencyRadarSvg({
  groups,
}: {
  groups: GroupScoreBreakdown[];
}) {
  if (groups.length < 3) {
    return (
      <div className="text-xs text-[#54665f] italic p-4 border border-dashed border-[#d6ddd5] rounded-xl text-center">
        Cần ít nhất 3 nhóm năng lực để vẽ biểu đồ radar.
      </div>
    );
  }

  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 84;
  const count = groups.length;

  const pointAt = (idx: number, scoreRatio: number) => {
    const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * radius * scoreRatio,
      y: cy + Math.sin(angle) * radius * scoreRatio,
    };
  };

  const polygonPoints = groups
    .map((g, idx) => {
      const score = g.managerScore ?? g.selfScore ?? g.trainerScore ?? 0;
      const ratio = Math.max(0.1, Math.min(1, score / 5));
      const p = pointAt(idx, ratio);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="w-full max-w-[260px] mx-auto"
      role="img"
      aria-label="Biểu đồ Radar năng lực"
    >
      {[0.2, 0.4, 0.6, 0.8, 1].map((ring) => {
        const ringPts = groups
          .map((_, idx) => {
            const p = pointAt(idx, ring);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(" ");
        return (
          <polygon
            key={ring}
            points={ringPts}
            fill="none"
            stroke="#d6ddd5"
            strokeWidth="1"
          />
        );
      })}
      {groups.map((g, idx) => {
        const outer = pointAt(idx, 1);
        const labelPt = pointAt(idx, 1.24);
        const score = g.managerScore ?? g.selfScore ?? g.trainerScore;
        return (
          <g key={g.groupId}>
            <line
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="#d6ddd5"
              strokeWidth="1"
            />
            <text
              x={labelPt.x}
              y={labelPt.y}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="10"
              fontWeight="700"
              fill="#13221d"
            >
              {formatCompetencyGroupShortCode(g.groupCode)} ({score !== null ? score.toFixed(1) : "—"})
            </text>
          </g>
        );
      })}
      <polygon
        points={polygonPoints}
        fill="rgba(15, 76, 58, 0.22)"
        stroke="#0f4c3a"
        strokeWidth="2"
      />
    </svg>
  );
}
