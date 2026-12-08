"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  UserPlus,
  XCircle,
} from "lucide-react";
import type { SuccessionOverviewResult } from "@/lib/talent/interface";
import type {
  SuccessionPlanView,
  SuccessionReadiness,
  SuccessionTargetPositionCode,
  Team,
} from "@/types/domain";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";

const READINESS_LABELS: Record<SuccessionReadiness, string> = {
  ready_now: "Sẵn sàng ngay",
  ready_1_2_years: "1–2 năm",
  developing: "Đang bồi dưỡng",
};

export function SuccessionTab({
  initialOverview,
  teams,
}: {
  initialOverview: SuccessionOverviewResult;
  teams: Team[];
}) {
  const [overview, setOverview] =
    useState<SuccessionOverviewResult>(initialOverview);
  const [targetPos, setTargetPos] =
    useState<SuccessionTargetPositionCode>("TEAM_LEADER");
  const [targetTeamId, setTargetTeamId] = useState(
    teams.find((t) => t.teamType === "caddie_squad")?.id ?? ""
  );
  const [candidateId, setCandidateId] = useState(
    overview.candidates[0]?.id ?? ""
  );
  const [readiness, setReadiness] =
    useState<SuccessionReadiness>("ready_1_2_years");
  const [notes, setNotes] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/talent/succession");
    const json = (await res.json()) as { data?: SuccessionOverviewResult };
    if (res.ok && json.data) setOverview(json.data);
  }

  async function handleNominate(e: React.FormEvent) {
    e.preventDefault();
    if (!candidateId) return;
    setBusyId("nominate");
    setMsg(null);
    try {
      const res = await fetch("/api/talent/succession", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetPositionCode: targetPos,
          targetTeamId: targetPos === "CADDIE_MASTER" ? null : targetTeamId,
          candidateEmployeeId: candidateId,
          readiness,
          notes: notes || null,
        }),
      });
      const json = (await res.json()) as {
        data?: SuccessionPlanView;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setMsg(json.error || "Không thể đề cử ứng viên.");
      } else {
        setNotes("");
        await refresh();
        setMsg("Đã ghi nhận đề cử ứng viên kế nhiệm.");
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleReview(planId: string, decision: "approved" | "rejected") {
    setBusyId(planId);
    setMsg(null);
    try {
      const res = await fetch("/api/talent/succession", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, decision }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg(json.error || "Không thể phê duyệt.");
      } else {
        await refresh();
        setMsg(
          decision === "approved"
            ? "GOM đã phê duyệt ứng viên kế nhiệm."
            : "GOM đã từ chối đề cử."
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {overview.zeroCandidateCount > 0 && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>
            Cảnh báo: Có <strong>{overview.zeroCandidateCount}</strong> vị trí
            quản lý chưa có ứng viên kế nhiệm nào.
          </span>
        </div>
      )}

      {msg && (
        <div className="text-xs px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
          {msg}
        </div>
      )}

      {/* Nominate Form */}
      <form
        onSubmit={handleNominate}
        className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3 text-xs"
      >
        <p className="font-bold text-[#13221d] flex items-center gap-1.5">
          <UserPlus className="w-4 h-4 text-[#0f4c3a]" />
          Đề cử ứng viên kế nhiệm (Trần lộ trình: Tổ trưởng → Caddie Master)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <select
            value={targetPos}
            onChange={(e) =>
              setTargetPos(e.target.value as SuccessionTargetPositionCode)
            }
            className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
          >
            <option value="TEAM_LEADER">Tổ trưởng (T1–T4)</option>
            <option value="CADDIE_MASTER">Caddie Master (Trần)</option>
          </select>

          {targetPos !== "CADDIE_MASTER" && (
            <select
              value={targetTeamId}
              onChange={(e) => setTargetTeamId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
            >
              {teams
                .filter((t) => t.teamType === "caddie_squad")
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          )}

          <select
            value={candidateId}
            onChange={(e) => setCandidateId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
          >
            {overview.candidates.slice(0, 80).map((c) => (
              <option key={c.id} value={c.id}>
                {c.cdCode ? `[CD ${c.cdCode}] ` : ""}
                {c.fullName} ({c.positionName})
              </option>
            ))}
          </select>

          <select
            value={readiness}
            onChange={(e) =>
              setReadiness(e.target.value as SuccessionReadiness)
            }
            className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white"
          >
            <option value="ready_now">Sẵn sàng ngay</option>
            <option value="ready_1_2_years">1–2 năm</option>
            <option value="developing">Đang bồi dưỡng</option>
          </select>
        </div>
        <div className="flex gap-2">
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ghi chú năng lực nổi bật / lý do đề cử..."
            className="flex-1 px-3 py-2 rounded-xl border border-[#d6ddd5]"
          />
          <button
            type="submit"
            disabled={busyId === "nominate"}
            className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-white font-bold hover:bg-[#145a44] cursor-pointer"
          >
            Đề cử
          </button>
        </div>
      </form>

      {/* Slots */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {overview.slots.map((slot) => (
          <div
            key={slot.slotKey}
            className={`bg-white rounded-2xl border p-4 space-y-3 ${
              slot.zeroCandidateAlert
                ? "border-red-300 bg-red-50/20"
                : "border-[#e3e8e2]"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-[#a87e29]" />
                  {slot.slotLabel}
                </p>
                <p className="text-xs text-[#54665f]">
                  Đương nhiệm: <strong>{slot.incumbentName ?? "Chưa gán"}</strong>
                </p>
              </div>
              {slot.zeroCandidateAlert ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-300">
                  0 ứng viên!
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {slot.approvedCount} đã duyệt GOM
                </span>
              )}
            </div>

            {slot.candidates.length === 0 ? (
              <p className="text-xs text-red-700 italic">
                Chưa có ứng viên quy hoạch cho vị trí này.
              </p>
            ) : (
              <div className="space-y-2">
                {slot.candidates.map((cand) => (
                  <div
                    key={cand.id}
                    className="rounded-xl border border-[#e3e8e2] bg-[#f7f8f5] p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {cand.candidateCdCode && (
                          <CdCodeBadge code={cand.candidateCdCode} size="sm" />
                        )}
                        <div>
                          <p className="font-bold text-[#13221d]">
                            {cand.candidateName}
                          </p>
                          <p className="text-[11px] text-[#54665f]">
                            {cand.candidatePositionName} ·{" "}
                            {READINESS_LABELS[cand.readiness]}
                            {cand.candidateEdpScore !== null
                              ? ` · EDP ${cand.candidateEdpScore.toFixed(2)}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          cand.status === "approved"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : cand.status === "rejected"
                              ? "bg-red-50 text-red-700 border-red-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {cand.status === "approved"
                          ? "GOM đã duyệt"
                          : cand.status === "rejected"
                            ? "Từ chối"
                            : "Chờ GOM duyệt"}
                      </span>
                    </div>
                    {cand.notes && (
                      <p className="text-[11px] text-[#54665f]">{cand.notes}</p>
                    )}
                    {overview.canApproveSuccession &&
                      cand.status === "nominated" && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === cand.id}
                            onClick={() => handleReview(cand.id, "approved")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0f4c3a] text-white font-bold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            GOM Phê duyệt
                          </button>
                          <button
                            type="button"
                            disabled={busyId === cand.id}
                            onClick={() => handleReview(cand.id, "rejected")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-700 font-bold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Từ chối
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
