"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Crown,
  FileText,
  Grid3X3,
  History,
  Sparkles,
} from "lucide-react";
import {
  NINE_BOX_DEFINITIONS,
  POTENTIAL_CRITERIA,
} from "@/lib/talent/constants";
import type {
  NineBoxOverviewResult,
  SuccessionOverviewResult,
} from "@/lib/talent/interface";
import type {
  NineBoxCode,
  PotentialCriterionCode,
  Team,
} from "@/types/domain";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { SuccessionTab } from "@/components/admin/SuccessionTab";

// Order 3x3 top-to-bottom (High Potential -> Low Potential), left-to-right (Low Perf -> High Perf)
const GRID_ORDER: NineBoxCode[] = [
  "B7",
  "B8",
  "B9",
  "B4",
  "B5",
  "B6",
  "B1",
  "B2",
  "B3",
];

export function TalentNineBoxClient({
  initialNineBox,
  initialSuccession,
  teams,
}: {
  initialNineBox: NineBoxOverviewResult;
  initialSuccession: SuccessionOverviewResult;
  teams: Team[];
}) {
  const [tab, setTab] = useState<"ninebox" | "succession">("ninebox");
  const [overview, setOverview] =
    useState<NineBoxOverviewResult>(initialNineBox);
  const [teamFilter, setTeamFilter] = useState("all");
  const [gradeFilter, setGradeFilter] = useState("all");
  const [draggedEmpId, setDraggedEmpId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<{
    employeeId: string;
    name: string;
    toBox: NineBoxCode;
  } | null>(null);
  const [moveReason, setMoveReason] = useState("");
  const [potEmpId, setPotEmpId] = useState<string>(
    initialNineBox.eligibleCandidates[0]?.id ?? ""
  );
  const [potScores, setPotScores] = useState<
    Record<PotentialCriterionCode, 1 | 2 | 3 | 4 | 5>
  >({
    POT1: 4,
    POT2: 4,
    POT3: 4,
    POT4: 4,
    POT5: 3,
    POT6: 4,
    POT7: 3,
    POT8: 4,
  });
  const [showPotModal, setShowPotModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const visibleCards = overview.cards.filter((c) => {
    if (teamFilter !== "all" && c.teamId !== teamFilter) return false;
    if (gradeFilter !== "all" && c.caddieGrade !== gradeFilter) return false;
    return true;
  });

  async function refreshNineBox() {
    const res = await fetch("/api/talent/nine-box");
    const json = (await res.json()) as { data?: NineBoxOverviewResult };
    if (res.ok && json.data) setOverview(json.data);
  }

  async function confirmMove(e: React.FormEvent) {
    e.preventDefault();
    if (!moveTarget) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/talent/nine-box", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: moveTarget.employeeId,
          toBoxCode: moveTarget.toBox,
          reason: moveReason,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg(json.error || "Không thể điều chỉnh ô 9-Box.");
      } else {
        setMoveTarget(null);
        setMoveReason("");
        await refreshNineBox();
        setMsg(`Đã chuyển ${moveTarget.name} sang ô ${moveTarget.toBox} (đã ghi Audit Log).`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitPotential(e: React.FormEvent) {
    e.preventDefault();
    if (!potEmpId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/talent/nine-box", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: potEmpId,
          criteriaScores: potScores,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg(json.error || "Không thể lưu đánh giá Potential.");
      } else {
        setShowPotModal(false);
        await refreshNineBox();
        setMsg("Đã lưu đánh giá 8 tiêu chí Potential và cập nhật ô 9-Box.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("ninebox")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
              tab === "ninebox"
                ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                : "bg-white text-[#13221d] border-[#d6ddd5]"
            }`}
          >
            <Grid3X3 className="w-4 h-4" />
            Ma trận 9-Box ({visibleCards.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("succession")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
              tab === "succession"
                ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                : "bg-white text-[#13221d] border-[#d6ddd5]"
            }`}
          >
            <Crown className="w-4 h-4" />
            Kế hoạch Kế nhiệm ({initialSuccession.zeroCandidateCount} cảnh báo)
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/reports/executive"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#d6ddd5] text-xs font-bold text-[#13221d] hover:bg-stone-50"
          >
            <FileText className="w-3.5 h-3.5 text-[#0f4c3a]" />
            Báo cáo Điều hành A4
          </Link>
          <a
            href="/api/reports/executive/pdf"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0f4c3a] text-white text-xs font-bold hover:bg-[#145a44]"
          >
            Tải PDF Điều hành
          </a>
        </div>
      </div>

      {msg && (
        <div className="text-xs px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
          {msg}
        </div>
      )}

      {tab === "ninebox" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-2">
              <select
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
              >
                <option value="all">Tất cả Tổ</option>
                {teams
                  .filter((t) => t.teamType === "caddie_squad")
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
              >
                <option value="all">Tất cả Hạng</option>
                <option value="A">Hạng A</option>
                <option value="B">Hạng B</option>
                <option value="C">Hạng C</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setShowPotModal((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#fbf4e4] border border-[#e7cf96] text-[#7c5812] font-bold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Chấm Potential 8 tiêu chí
            </button>
          </div>

          {showPotModal && (
            <form
              onSubmit={submitPotential}
              className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-[#13221d]">
                  Đánh giá Tiềm năng 8 tiêu chí (1–5 điểm)
                </p>
                <select
                  value={potEmpId}
                  onChange={(e) => setPotEmpId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-[#d6ddd5] bg-white"
                >
                  {overview.eligibleCandidates.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.cdCode ? `[CD ${e.cdCode}] ` : ""}
                      {e.fullName} ({e.teamCode ?? "—"})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {POTENTIAL_CRITERIA.map((crit) => (
                  <div
                    key={crit.code}
                    className="rounded-xl border border-[#e3e8e2] p-2.5 space-y-1"
                  >
                    <p className="font-semibold text-[#13221d]">
                      {crit.code}: {crit.name}
                    </p>
                    <select
                      value={potScores[crit.code]}
                      onChange={(e) =>
                        setPotScores((prev) => ({
                          ...prev,
                          [crit.code]: Number(e.target.value) as 1 | 2 | 3 | 4 | 5,
                        }))
                      }
                      className="w-full px-2 py-1 rounded-lg border border-[#d6ddd5] bg-white"
                    >
                      {[1, 2, 3, 4, 5].map((lv) => (
                        <option key={lv} value={lv}>
                          Mức {lv}/5
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPotModal(false)}
                  className="px-3 py-1.5 rounded-xl border border-[#d6ddd5]"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 rounded-xl bg-[#0f4c3a] text-white font-bold cursor-pointer"
                >
                  Lưu Potential &amp; Xếp ô 9-Box
                </button>
              </div>
            </form>
          )}

          {moveTarget && (
            <form
              onSubmit={confirmMove}
              className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="font-bold text-amber-950">
                Xác nhận chuyển <strong>{moveTarget.name}</strong> → ô{" "}
                <strong>{moveTarget.toBox}</strong>:
              </span>
              <input
                required
                minLength={5}
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="Nhập lý do hiệu chỉnh (tối thiểu 5 ký tự)..."
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded-xl border border-amber-300 bg-white"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-1.5 rounded-xl bg-[#0f4c3a] text-white font-bold cursor-pointer"
              >
                Lưu Audit
              </button>
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="px-3 py-1.5 rounded-xl bg-white border border-stone-300"
              >
                Hủy
              </button>
            </form>
          )}

          {/* 3x3 Interactive Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {GRID_ORDER.map((boxCode) => {
              const def = NINE_BOX_DEFINITIONS.find((d) => d.code === boxCode)!;
              const items = visibleCards.filter((c) => c.boxCode === boxCode);
              return (
                <div
                  key={boxCode}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (!draggedEmpId) return;
                    const card = overview.cards.find(
                      (c) => c.employeeId === draggedEmpId
                    );
                    if (card && card.boxCode !== boxCode) {
                      setMoveTarget({
                        employeeId: card.employeeId,
                        name: card.fullName,
                        toBox: boxCode,
                      });
                    }
                    setDraggedEmpId(null);
                  }}
                  className={`rounded-2xl border p-3.5 space-y-2.5 min-h-[180px] ${def.badgeClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold">
                        [{def.code}] {def.label}
                      </p>
                      <p className="text-[11px] opacity-80">{def.shortDesc}</p>
                    </div>
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-white/80 border border-black/10">
                      {items.length}
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {items.map((card) => (
                      <div
                        key={card.id}
                        draggable
                        onDragStart={() => setDraggedEmpId(card.employeeId)}
                        className="bg-white/95 rounded-xl border border-black/10 p-2 text-xs flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {card.cdCode && (
                            <CdCodeBadge code={card.cdCode} size="sm" />
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-[#13221d] truncate">
                              {card.fullName}
                            </p>
                            <p className="text-[10px] text-[#54665f]">
                              Perf {card.performanceScore ?? "—"} · Pot{" "}
                              {card.potentialScore}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {card.deltaView?.direction === "up" && (
                            <ArrowUp className="w-3.5 h-3.5 text-emerald-700" />
                          )}
                          {card.deltaView?.direction === "down" && (
                            <ArrowDown className="w-3.5 h-3.5 text-red-700" />
                          )}
                          <select
                            aria-label={`Chuyển ô 9-Box cho ${card.fullName}`}
                            value={card.boxCode}
                            onChange={(e) => {
                              const nextBox = e.target.value as NineBoxCode;
                              if (nextBox !== card.boxCode) {
                                setMoveTarget({
                                  employeeId: card.employeeId,
                                  name: card.fullName,
                                  toBox: nextBox,
                                });
                              }
                            }}
                            className="text-[10px] px-1 py-0.5 rounded border border-stone-200 bg-white"
                          >
                            {NINE_BOX_DEFINITIONS.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.code}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {overview.auditLogs.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-2">
              <p className="text-xs font-bold text-[#13221d] flex items-center gap-1.5">
                <History className="w-4 h-4 text-[#0f4c3a]" />
                Lịch sử điều chỉnh 9-Box gần đây ({overview.auditLogs.length})
              </p>
              <div className="space-y-1.5 text-xs">
                {overview.auditLogs.slice(0, 6).map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap justify-between gap-2 text-[11px] border-b border-[#f0f3ef] pb-1.5"
                  >
                    <span>
                      <strong>{log.fromBoxCode ?? "Mới"} → {log.toBoxCode}</strong>:{" "}
                      {log.reason}
                    </span>
                    <span className="text-[#54665f]">{log.actorName}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <SuccessionTab
          initialOverview={initialSuccession}
          teams={teams}
        />
      )}
    </div>
  );
}
