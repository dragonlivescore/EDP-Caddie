"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  FileCheck2,
  Lock,
  LockOpen,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import {
  BEHAVIOR_LEVEL_META,
  getPerformanceBand,
  scoreToQuarterStars,
} from "@/lib/assessments/scoring";
import { cn, formatDateVi } from "@/lib/utils";
import type {
  AssessmentAssignmentListItem,
  AssessmentCycleStatus,
  AssessmentCycleView,
  CalibrationOverview,
  CompetencyFramework,
  Team,
} from "@/types/domain";

const CYCLE_STATUS_META: Record<
  AssessmentCycleStatus,
  { label: string; badgeClass: string; stepSummary: string }
> = {
  draft: {
    label: "Bản nháp (Bước 1)",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
    stepSummary: "Bước 1–2: Chuẩn bị khung & gán tuyến",
  },
  open: {
    label: "Đã mở kỳ (Bước 2)",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    stepSummary: "Bước 2–3: Gán tuyến đánh giá & mở tự đánh giá",
  },
  self_review: {
    label: "Tự đánh giá (Bước 3)",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    stepSummary: "Bước 3: Nhân viên CD hoàn thành tự đánh giá",
  },
  manager_review: {
    label: "Quản lý chấm (Bước 4–6)",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    stepSummary: "Bước 4–6: Tổ trưởng/Trainer/GOM chấm & CD Master rà soát",
  },
  calibration: {
    label: "Hiệu chỉnh (Bước 7)",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    stepSummary: "Bước 7: Hiệu chỉnh mặt bằng điểm giữa các Tổ",
  },
  pending_gom_approval: {
    label: "Chờ GOM phê duyệt (Bước 8)",
    badgeClass: "bg-[#fbf4e4] text-[#8a6315] border-[#e7cf96]",
    stepSummary: "Bước 8: Chờ GOM Trần Thị Miên phê duyệt chốt & công bố",
  },
  published: {
    label: "Đã công bố (Bước 9–10)",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    stepSummary: "Bước 9–10: CD xác nhận kết quả & cập nhật IDP",
  },
  locked: {
    label: "Đã khóa kỳ (Bước 11)",
    badgeClass: "bg-slate-900 text-white border-slate-900",
    stepSummary: "Bước 11: Lưu lịch sử bất biến (chỉ GOM được mở khóa)",
  },
};

const ASSIGNMENT_STATUS_META: Record<
  AssessmentAssignmentListItem["status"],
  { label: string; badgeClass: string }
> = {
  not_started: {
    label: "Chưa bắt đầu",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
  },
  self_in_progress: {
    label: "Đang tự chấm",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
  },
  self_submitted: {
    label: "Đã tự đánh giá",
    badgeClass: "bg-sky-100 text-sky-900 border-sky-200",
  },
  manager_in_progress: {
    label: "Quản lý đang chấm",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  manager_submitted: {
    label: "Quản lý đã chấm",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-200",
  },
  revision_requested: {
    label: "Yêu cầu bổ sung",
    badgeClass: "bg-red-50 text-red-800 border-red-200",
  },
  calibrated: {
    label: "Đã hiệu chỉnh",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  published: {
    label: "Đã công bố",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  acknowledged: {
    label: "CD đã xác nhận",
    badgeClass: "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]",
  },
  appealed: {
    label: "Đề nghị xem xét lại",
    badgeClass: "bg-rose-100 text-rose-900 border-rose-300",
  },
};

const WORKFLOW_11_STEPS = [
  "1. Tạo kỳ",
  "2. Gán tuyến",
  "3. Tự đánh giá",
  "4. Quản lý chấm",
  "5. Minh chứng 1/2/5",
  "6. Rà soát",
  "7. Calibration",
  "8. GOM Chốt",
  "9. CD Xác nhận",
  "10. Gắn IDP",
  "11. Khóa kỳ",
];

function getActiveStepIndex(status: AssessmentCycleStatus): number {
  switch (status) {
    case "draft":
      return 0;
    case "open":
      return 1;
    case "self_review":
      return 2;
    case "manager_review":
      return 5;
    case "calibration":
      return 6;
    case "pending_gom_approval":
      return 7;
    case "published":
      return 9;
    case "locked":
      return 10;
  }
}

export function AssessmentsHubClient({
  initialCycles,
  initialSelectedCycleId,
  initialAssignments,
  initialCalibration,
  initialFrameworks,
  teams,
  permissions,
}: {
  initialCycles: AssessmentCycleView[];
  initialSelectedCycleId: string;
  initialAssignments: AssessmentAssignmentListItem[];
  initialCalibration: CalibrationOverview | null;
  initialFrameworks: CompetencyFramework[];
  teams: Team[];
  permissions: {
    canManageCycles: boolean;
    canManageNewCaddie?: boolean;
    canCalibrate: boolean;
    canApproveFinal: boolean;
    canUnlock: boolean;
    canManageFrameworks: boolean;
    canViewTotalScore: boolean;
  };
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"cycles" | "calibration" | "frameworks">("cycles");

  const [cycles, setCycles] = useState<AssessmentCycleView[]>(initialCycles);
  const [selectedCycleId, setSelectedCycleId] = useState<string>(initialSelectedCycleId);
  const [assignments, setAssignments] =
    useState<AssessmentAssignmentListItem[]>(initialAssignments);
  const [calibration, setCalibration] = useState<CalibrationOverview | null>(
    initialCalibration
  );
  const [frameworks, setFrameworks] =
    useState<CompetencyFramework[]>(initialFrameworks);

  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [onlyDiscrepancy, setOnlyDiscrepancy] = useState(false);
  const [sortBy, setSortBy] = useState<"cd" | "stars_desc" | "stars_asc">("cd");

  const [loading, setLoading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Create Cycle modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newCycleForm, setNewCycleForm] = useState({
    code: permissions.canManageCycles ? "EDP-2027-H1" : "EDP-NEW-CD-2026-B2",
    name: permissions.canManageCycles
      ? "Kỳ Đánh giá Năng lực 6 Tháng Đầu Năm 2027 (H1/2027)"
      : "Đánh giá Caddie Mới theo tiến độ đào tạo (Đợt mới)",
    cycleType: (permissions.canManageCycles ? "periodic" : "new_caddie_onboarding") as
      | "periodic"
      | "new_caddie_onboarding",
    periodType: "semi_annual" as "quarterly" | "semi_annual" | "annual",
    startDate: "2027-01-01",
    endDate: "2027-06-30",
    selfReviewDeadline: "2027-06-15",
    managerReviewDeadline: "2027-06-24",
    frameworkId: initialFrameworks.find((f) => f.isActive)?.id || initialFrameworks[0]?.id || "",
  });

  // Unlock modal (GOM only)
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockReason, setUnlockReason] = useState("");
  const [unlockTarget, setUnlockTarget] = useState<"published" | "calibration">("published");

  // Inline calibration modal
  const [calTarget, setCalTarget] = useState<AssessmentAssignmentListItem | null>(null);
  const [calScoreInput, setCalScoreInput] = useState("");
  const [calRationaleInput, setCalRationaleInput] = useState("");

  // Framework weight editor
  const activeFramework = useMemo(
    () => frameworks.find((f) => f.isActive) || frameworks[0],
    [frameworks]
  );
  const [selectedFwId, setSelectedFwId] = useState<string>(activeFramework?.id || "");
  const editingFramework = useMemo(
    () => frameworks.find((f) => f.id === selectedFwId) || activeFramework,
    [frameworks, selectedFwId, activeFramework]
  );
  const [weightDraft, setWeightDraft] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const g of activeFramework?.groups || []) {
      map[g.id] = g.weightPercent;
    }
    return map;
  });
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({
    "grp-a": true,
    "grp-c": true,
  });
  const [cloneVersionLabel, setCloneVersionLabel] = useState("");

  const currentCycle = useMemo(
    () => cycles.find((c) => c.id === selectedCycleId) || cycles[0] || null,
    [cycles, selectedCycleId]
  );

  async function refreshCycleData(cycleId: string) {
    setLoading(true);
    try {
      const [cycleRes, calRes] = await Promise.all([
        fetch(`/api/assessments/cycles/${cycleId}`),
        permissions.canCalibrate
          ? fetch(`/api/assessments/cycles/${cycleId}/calibration`)
          : Promise.resolve(null),
      ]);
      if (cycleRes.ok) {
        const json = (await cycleRes.json()) as {
          data: {
            cycle: AssessmentCycleView;
            assignments: AssessmentAssignmentListItem[];
          };
        };
        setCycles((prev) =>
          prev.map((c) => (c.id === cycleId ? json.data.cycle : c))
        );
        setAssignments(json.data.assignments);
      }
      if (calRes && calRes.ok) {
        const calJson = (await calRes.json()) as { data: CalibrationOverview };
        setCalibration(calJson.data);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectCycle(cycleId: string) {
    setSelectedCycleId(cycleId);
    setBannerMsg(null);
    await refreshCycleData(cycleId);
  }

  async function handleCreateCycle(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/assessments/cycles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newCycleForm,
          initialStatus:
            newCycleForm.cycleType === "new_caddie_onboarding"
              ? "manager_review"
              : "self_review",
        }),
      });
      const json = (await res.json()) as {
        data?: AssessmentCycleView;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setBannerMsg({ type: "err", text: json.error || "Không thể tạo kỳ đánh giá" });
        return;
      }
      setCycles((prev) => [json.data!, ...prev]);
      setSelectedCycleId(json.data.id);
      setShowCreateModal(false);
      await refreshCycleData(json.data.id);
      setBannerMsg({
        type: "ok",
        text: `Đã tạo ${json.data.name} và tự động phân công ${json.data.totalAssignments} phiếu đánh giá.`,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleTransitionStatus(
    nextStatus: AssessmentCycleStatus,
    note?: string
  ) {
    if (!currentCycle) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/assessments/cycles/${currentCycle.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, note }),
      });
      const json = (await res.json()) as {
        data?: AssessmentCycleView;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể chuyển trạng thái kỳ đánh giá",
        });
        return;
      }
      await refreshCycleData(currentCycle.id);
      router.refresh();
      setBannerMsg({
        type: "ok",
        text: `Đã cập nhật trạng thái kỳ thành "${CYCLE_STATUS_META[nextStatus].label}".`,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleUnlockCycle(e: React.FormEvent) {
    e.preventDefault();
    if (!currentCycle) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/assessments/cycles/${currentCycle.id}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: unlockReason,
          targetStatus: unlockTarget,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể mở khóa kỳ đánh giá",
        });
        return;
      }
      setShowUnlockModal(false);
      setUnlockReason("");
      await refreshCycleData(currentCycle.id);
      setBannerMsg({
        type: "ok",
        text: "GOM đã mở khóa kỳ đánh giá và ghi nhận Audit Log bắt buộc.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitCalibration(e: React.FormEvent) {
    e.preventDefault();
    if (!calTarget || !currentCycle) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(
        `/api/assessments/assignments/${calTarget.id}/action`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "calibrate",
            calibratedScore: Number(calScoreInput),
            rationale: calRationaleInput,
          }),
        }
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerMsg({ type: "err", text: json.error || "Không thể hiệu chỉnh điểm" });
        return;
      }
      setCalTarget(null);
      setCalScoreInput("");
      setCalRationaleInput("");
      await refreshCycleData(currentCycle.id);
      setBannerMsg({
        type: "ok",
        text: `Đã hiệu chỉnh điểm cho ${calTarget.cdCode ? `CD ${calTarget.cdCode}` : calTarget.employeeName}.`,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveFrameworkWeights() {
    if (!editingFramework) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const payload = {
        groups: editingFramework.groups.map((g) => ({
          id: g.id,
          weightPercent: Number(weightDraft[g.id] ?? g.weightPercent),
        })),
      };
      const res = await fetch(`/api/assessments/frameworks/${editingFramework.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        data?: CompetencyFramework;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể cập nhật trọng số khung năng lực",
        });
        return;
      }
      setFrameworks((prev) =>
        prev.map((f) => (f.id === json.data!.id ? json.data! : f))
      );
      setBannerMsg({
        type: "ok",
        text: `Đã lưu trọng số khung năng lực ${json.data.versionLabel}.`,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleCloneFramework() {
    if (!editingFramework || !cloneVersionLabel.trim()) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/assessments/frameworks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceFrameworkId: editingFramework.id,
          versionLabel: cloneVersionLabel.trim(),
        }),
      });
      const json = (await res.json()) as {
        data?: CompetencyFramework;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể nhân bản phiên bản mới",
        });
        return;
      }
      setFrameworks((prev) => [
        json.data!,
        ...prev.map((f) => ({ ...f, isActive: false })),
      ]);
      setSelectedFwId(json.data.id);
      const nextMap: Record<string, number> = {};
      for (const g of json.data.groups) nextMap[g.id] = g.weightPercent;
      setWeightDraft(nextMap);
      setCloneVersionLabel("");
      setBannerMsg({
        type: "ok",
        text: `Đã tạo phiên bản khung năng lực ${json.data.versionLabel} (có thể chỉnh sửa trọng số).`,
      });
    } finally {
      setLoading(false);
    }
  }

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = assignments.filter((a) => {
      if (teamFilter !== "all" && a.teamId !== teamFilter) return false;
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (onlyDiscrepancy && !a.isLargeDiscrepancy) return false;
      if (q) {
        const hay = `${a.cdCode || ""} ${a.employeeCode} ${a.employeeName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === "cd") {
      return filtered;
    }

    const effectiveScore = (a: AssessmentAssignmentListItem): number | null =>
      a.canViewTotalScore
        ? (a.finalTotalScore ?? a.calibratedTotalScore ?? a.managerTotalScore ?? a.selfTotalScore)
        : null;

    return [...filtered].sort((a, b) => {
      const sa = effectiveScore(a);
      const sb = effectiveScore(b);
      if (sa === null && sb === null) return 0;
      if (sa === null) return 1;
      if (sb === null) return -1;
      const qa = scoreToQuarterStars(sa) ?? sa;
      const qb = scoreToQuarterStars(sb) ?? sb;
      if (qa !== qb) {
        return sortBy === "stars_desc" ? qb - qa : qa - qb;
      }
      return sortBy === "stars_desc" ? sb - sa : sa - sb;
    });
  }, [assignments, search, teamFilter, statusFilter, onlyDiscrepancy, sortBy]);

  const sumEditingWeights = useMemo(() => {
    if (!editingFramework) return 100;
    return editingFramework.groups
      .filter((g) => !g.applicableTeamTypes || g.applicableTeamTypes.length === 0)
      .reduce((acc, g) => acc + Number(weightDraft[g.id] ?? g.weightPercent), 0);
  }, [editingFramework, weightDraft]);

  const activeStepIdx = currentCycle ? getActiveStepIndex(currentCycle.status) : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-white border border-[#d6ddd5] shadow-2xs w-full sm:w-auto overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("cycles")}
            className={cn(
              "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer",
              activeTab === "cycles"
                ? "bg-[#0f4c3a] text-[#f6e2b3]"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            <ClipboardCheck className="w-4 h-4" />
            Kỳ Đánh giá (11 Bước)
          </button>
          {permissions.canCalibrate && (
            <button
              type="button"
              onClick={() => setActiveTab("calibration")}
              className={cn(
                "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer",
                activeTab === "calibration"
                  ? "bg-[#0f4c3a] text-[#f6e2b3]"
                  : "text-[#54665f] hover:text-[#13221d]"
              )}
            >
              <Scale className="w-4 h-4" />
              Hiệu chỉnh (Calibration)
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("frameworks")}
            className={cn(
              "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer",
              activeTab === "frameworks"
                ? "bg-[#0f4c3a] text-[#f6e2b3]"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Khung Năng lực (A/B/C/E)
          </button>
        </div>

        {(permissions.canManageCycles || permissions.canManageNewCaddie) &&
          activeTab === "cycles" && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {permissions.canManageCycles
                ? "Tạo Kỳ Đánh giá mới"
                : "Tạo Kỳ Đánh giá CD Mới"}
            </button>
          )}
      </div>

      {bannerMsg && (
        <div
          className={cn(
            "p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2",
            bannerMsg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          <span>{bannerMsg.text}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: CYCLES & 11-STEP WORKFLOW */}
      {activeTab === "cycles" && currentCycle && (
        <div className="space-y-4">
          {/* Cycle Selector & 11-Step Progress Card */}
          <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-xs p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={currentCycle.id}
                    onChange={(e) => void handleSelectCycle(e.target.value)}
                    className="text-sm font-bold text-[#13221d] bg-[#f7f8f5] border border-[#d6ddd5] rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 max-w-full"
                  >
                    {cycles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.cycleType === "new_caddie_onboarding" ? "[CD Mới] " : ""}
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                  {currentCycle.cycleType === "new_caddie_onboarding" && (
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-teal-50 text-teal-900 border border-teal-200">
                      Đánh giá CD Mới (Mở khóa theo đào tạo)
                    </span>
                  )}
                  <span
                    className={cn(
                      "text-[11px] font-bold px-2.5 py-1 rounded-full border",
                      CYCLE_STATUS_META[currentCycle.status].badgeClass
                    )}
                  >
                    {CYCLE_STATUS_META[currentCycle.status].label}
                  </span>
                </div>
                <p className="text-xs text-[#54665f]">
                  Giai đoạn: <strong>{formatDateVi(currentCycle.startDate)}</strong> →{" "}
                  <strong>{formatDateVi(currentCycle.endDate)}</strong> · Khung:{" "}
                  <span className="font-mono">{currentCycle.frameworkVersion}</span> ·{" "}
                  {CYCLE_STATUS_META[currentCycle.status].stepSummary}
                </p>
              </div>

              {/* Cycle Governance Actions */}
              <div className="flex flex-wrap items-center gap-2">
                {permissions.canManageCycles &&
                  ["draft", "open", "self_review"].includes(currentCycle.status) && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleTransitionStatus("manager_review")}
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                    >
                      Chuyển sang Quản lý chấm
                    </button>
                  )}
                {permissions.canManageCycles &&
                  currentCycle.status === "manager_review" && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleTransitionStatus("calibration")}
                      className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer disabled:opacity-50"
                    >
                      Mở Hiệu chỉnh (Calibration)
                    </button>
                  )}
                {permissions.canManageCycles &&
                  currentCycle.status === "calibration" && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        void handleTransitionStatus("pending_gom_approval")
                      }
                      className="px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                    >
                      Trình CD Master / GOM Phê duyệt (Bước 8)
                    </button>
                  )}
                {permissions.canApproveFinal &&
                  ["calibration", "pending_gom_approval"].includes(
                    currentCycle.status
                  ) && (
                    <>
                      {currentCycle.status === "pending_gom_approval" && (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            void handleTransitionStatus(
                              "calibration",
                              "CD Master / GOM yêu cầu rà soát lại mặt bằng điểm."
                            )
                          }
                          className="px-3 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer"
                        >
                          Trả lại Calibration
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleTransitionStatus("published")}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        CD Master / GOM Phê duyệt &amp; Công bố
                      </button>
                    </>
                  )}
                {(permissions.canApproveFinal || permissions.canManageCycles) &&
                  currentCycle.status === "published" && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleTransitionStatus("locked")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Khóa kỳ (Bước 11)
                    </button>
                  )}
                {permissions.canUnlock && currentCycle.status === "locked" && (
                  <button
                    type="button"
                    onClick={() => setShowUnlockModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
                  >
                    <LockOpen className="w-3.5 h-3.5" />
                    Mở khóa kỳ (CD Master / GOM)
                  </button>
                )}
              </div>
            </div>

            {/* 11-Step Horizontal Strip */}
            <div className="overflow-x-auto pb-1">
              <div className="flex items-center gap-1.5 min-w-max">
                {WORKFLOW_11_STEPS.map((label, idx) => {
                  const done = idx < activeStepIdx;
                  const active = idx === activeStepIdx;
                  return (
                    <div
                      key={label}
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap",
                        active
                          ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                          : done
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-[#f7f8f5] text-[#54665f] border-[#e3e8e2]"
                      )}
                    >
                      {label}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cycle Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-3">
                <p className="text-[11px] text-[#54665f]">Tổng phiếu phạm vi</p>
                <p className="text-lg font-bold font-mono text-[#13221d]">
                  {currentCycle.totalAssignments}
                </p>
              </div>
              <div className="rounded-xl bg-sky-50/70 border border-sky-200/70 p-3">
                <p className="text-[11px] text-sky-900">Đã tự đánh giá</p>
                <p className="text-lg font-bold font-mono text-sky-900">
                  {currentCycle.selfSubmittedCount}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3">
                <p className="text-[11px] text-emerald-900">Quản lý đã chấm</p>
                <p className="text-lg font-bold font-mono text-emerald-900">
                  {currentCycle.managerSubmittedCount}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50/70 border border-amber-200/70 p-3">
                <p className="text-[11px] text-amber-900">Lệch ≥ 0.75 điểm</p>
                <p className="text-lg font-bold font-mono text-amber-900">
                  {currentCycle.largeDiscrepancyCount}
                </p>
              </div>
              <div className="rounded-xl bg-[#fbf4e4] border border-[#e7cf96] p-3 col-span-2 sm:col-span-1">
                <p className="text-[11px] text-[#8a6315]">Đã hiệu chỉnh</p>
                <p className="text-lg font-bold font-mono text-[#8a6315]">
                  {currentCycle.calibratedCount}
                </p>
              </div>
            </div>

            {currentCycle.unlockLogs.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <LockOpen className="w-3.5 h-3.5" />
                  Nhật ký GOM mở khóa kỳ ({currentCycle.unlockLogs.length})
                </p>
                {currentCycle.unlockLogs.slice(0, 2).map((u) => (
                  <p key={u.id}>
                    • <strong>{u.unlockedByName}</strong>: “{u.reason}” (
                    {formatDateVi(u.createdAt)})
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Search & Filter Strip (Pinned above list) */}
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#54665f] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm nhanh theo Mã số CD (VD: 01, 08, 78) hoặc Họ tên..."
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25"
              />
            </div>

            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-[#d6ddd5] bg-[#f7f8f5]"
            >
              <option value="all">Tất cả Tổ / Đội</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-[#d6ddd5] bg-[#f7f8f5]"
            >
              <option value="all">Mọi trạng thái</option>
              {Object.entries(ASSIGNMENT_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>

            {permissions.canViewTotalScore && (
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as "cd" | "stars_desc" | "stars_asc")
                }
                className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-[#d6ddd5] bg-[#f7f8f5]"
              >
                <option value="cd">Sắp xếp: Mã số CD</option>
                <option value="stars_desc">Số sao: Cao → Thấp</option>
                <option value="stars_asc">Số sao: Thấp → Cao</option>
              </select>
            )}

            {permissions.canViewTotalScore && (
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-[#f7f8f5] text-xs font-semibold text-[#13221d] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyDiscrepancy}
                  onChange={(e) => setOnlyDiscrepancy(e.target.checked)}
                />
                Lệch ≥ 0.75
              </label>
            )}
          </div>

          {/* Mobile Card List (< md) — Prominent Mã số CD FIRST */}
          <div className="md:hidden space-y-2.5">
            {filteredAssignments.map((item) => {
              const st = ASSIGNMENT_STATUS_META[item.status];
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CdCodeBadge
                        code={item.cdCode}
                        fallbackLabel={item.employeeCode}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#13221d] truncate">
                          {item.employeeName}
                        </p>
                        <p className="text-xs text-[#54665f] truncate">
                          {item.teamName || "Ban QĐ"} ·{" "}
                          {item.caddieGrade ? `Hạng ${item.caddieGrade}` : item.positionName}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0",
                        st.badgeClass
                      )}
                    >
                      {st.label}
                    </span>
                  </div>

                  {/* Phase 2 Ops Quick Reference */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-[#f7f8f5] rounded-xl px-2.5 py-2 border border-[#e3e8e2]">
                    <span className="font-semibold text-[#13221d]">Trong kỳ:</span>
                    <span
                      className={cn(
                        "font-mono px-1.5 py-0.5 rounded",
                        item.opsQuick.penaltyCount > 0
                          ? "bg-red-100 text-red-900 font-bold"
                          : "bg-white text-[#54665f]"
                      )}
                    >
                      {item.opsQuick.penaltyCount} phạt ({item.opsQuick.totalPenaltyDays}ng)
                    </span>
                    <span className="font-mono px-1.5 py-0.5 rounded bg-white text-[#54665f]">
                      {item.opsQuick.leaveCount} nghỉ
                    </span>
                    <span className="font-mono px-1.5 py-0.5 rounded bg-white text-[#54665f]">
                      {item.opsQuick.shiftSwapCount} đổi ca
                    </span>
                  </div>

                  {item.canViewTotalScore && (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="bg-sky-50/70 rounded-lg p-1.5">
                          <p className="text-[10px] text-sky-900">Tự chấm</p>
                          <p className="font-mono font-bold text-sky-950">
                            {item.selfTotalScore?.toFixed(2) ?? "—"}
                          </p>
                        </div>
                        <div className="bg-emerald-50/70 rounded-lg p-1.5">
                          <p className="text-[10px] text-emerald-900">Quản lý</p>
                          <p className="font-mono font-bold text-emerald-950">
                            {item.managerTotalScore?.toFixed(2) ?? "—"}
                          </p>
                        </div>
                        <div className="bg-[#fbf4e4] rounded-lg p-1.5">
                          <p className="text-[10px] text-[#8a6315]">Hiệu chỉnh</p>
                          <p className="font-mono font-bold text-[#8a6315]">
                            {(item.finalTotalScore ?? item.calibratedTotalScore)?.toFixed(2) ?? "—"}
                          </p>
                        </div>
                      </div>
                      {item.showStarBadge && (
                        <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#fbf4e4]/60 border border-[#e7cf96]/60">
                          <span className="text-[10px] font-semibold text-[#54665f]">
                            Mức sao tổng:
                          </span>
                          <StarRatingBadge
                            size="xs"
                            showNumeric={false}
                            score={
                              item.finalTotalScore ??
                              item.calibratedTotalScore ??
                              item.managerTotalScore
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <Link
                    href={`/admin/assessments/${item.id}`}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] font-bold text-xs hover:bg-[#145a44]"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    Mở phiếu đánh giá
                  </Link>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block bg-white rounded-2xl border border-[#e3e8e2] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[11px] font-bold uppercase tracking-wider text-[#54665f]">
                    <th className="py-3 px-4 sticky left-0 bg-[#f7f8f5] z-10">
                      Mã số CD &amp; Họ tên
                    </th>
                    <th className="py-3 px-3">Tổ / Hạng</th>
                    <th className="py-3 px-3">Quản lý chấm</th>
                    <th className="py-3 px-3">Phạt · Nghỉ · Đổi ca (Kỳ)</th>
                    <th className="py-3 px-3 text-right">Tự chấm</th>
                    <th className="py-3 px-3 text-right">Quản lý</th>
                    <th className="py-3 px-3 text-right">Hiệu chỉnh / Cuối</th>
                    <th className="py-3 px-3">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ed] text-xs">
                  {filteredAssignments.map((item) => {
                    const st = ASSIGNMENT_STATUS_META[item.status];
                    return (
                      <tr key={item.id} className="hover:bg-[#f9fbf8]">
                        <td className="py-3 px-4 sticky left-0 bg-white z-10">
                          <div className="flex items-center gap-2.5">
                            <CdCodeBadge
                              code={item.cdCode}
                              fallbackLabel={item.employeeCode}
                              size="sm"
                            />
                            <div>
                              <p className="font-bold text-[#13221d]">
                                {item.employeeName}
                              </p>
                              <p className="text-[11px] text-[#54665f]">
                                {item.positionName}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[#54665f]">
                          {item.teamName || "Ban QĐ"}
                          {item.caddieGrade ? ` · Hạng ${item.caddieGrade}` : ""}
                        </td>
                        <td className="py-3 px-3 text-[#54665f]">
                          {item.evaluatorName || "—"}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span
                              className={cn(
                                "px-1.5 py-0.5 rounded",
                                item.opsQuick.penaltyCount > 0
                                  ? "bg-red-50 text-red-800 font-bold"
                                  : "bg-stone-100 text-stone-600"
                              )}
                            >
                              {item.opsQuick.penaltyCount}P/{item.opsQuick.totalPenaltyDays}d
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                              {item.opsQuick.leaveCount}N
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                              {item.opsQuick.shiftSwapCount}Đ
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-sky-900">
                          {item.canViewTotalScore
                            ? item.selfTotalScore?.toFixed(2) ?? "—"
                            : "Ẩn"}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-900">
                          {item.canViewTotalScore ? (
                            <span className="inline-flex items-center gap-1">
                              {item.managerTotalScore?.toFixed(2) ?? "—"}
                              {item.isLargeDiscrepancy && (
                                <span
                                  title={`Chênh lệch ${item.discrepancyGap.toFixed(2)} điểm`}
                                  className="text-[10px] px-1 rounded bg-amber-100 text-amber-900 font-bold"
                                >
                                  Δ{item.discrepancyGap.toFixed(2)}
                                </span>
                              )}
                            </span>
                          ) : (
                            "Ẩn"
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[#8a6315]">
                          {item.canViewTotalScore ? (
                            <div className="inline-flex flex-col items-end gap-0.5">
                              <span>
                                {(item.finalTotalScore ?? item.calibratedTotalScore)?.toFixed(2) ??
                                  item.managerTotalScore?.toFixed(2) ??
                                  "—"}
                              </span>
                              {item.showStarBadge && (
                                <StarRatingBadge
                                  size="xs"
                                  showNumeric={false}
                                  score={
                                    item.finalTotalScore ??
                                    item.calibratedTotalScore ??
                                    item.managerTotalScore
                                  }
                                />
                              )}
                            </div>
                          ) : (
                            "Ẩn"
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={cn(
                              "inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap",
                              st.badgeClass
                            )}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Link
                            href={`/admin/assessments/${item.id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f6e2b3] font-semibold hover:bg-[#145a44] whitespace-nowrap"
                          >
                            Mở phiếu
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredAssignments.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-[#54665f]">
                        Không có phiếu đánh giá nào khớp bộ lọc hiện tại.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CALIBRATION (GOM & CD MASTER ONLY) */}
      {activeTab === "calibration" && permissions.canCalibrate && calibration && (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-xs text-emerald-950 flex items-start gap-2.5">
            <Scale className="w-4 h-4 text-[#0f4c3a] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                Hiệu chỉnh mặt bằng điểm giữa các Tổ (Calibration) — Không ép tỷ lệ phân loại (No Forced Ranking)
              </p>
              <p className="mt-0.5 text-emerald-900/85">
                So sánh điểm trung bình giữa Tổ 1–4 để phát hiện Tổ trưởng chấm quá chặt hoặc quá nương tay, không ép buộc tỷ lệ % loại A/B/C.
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
                      <td className="py-2.5 px-3 text-right font-mono">{t.totalCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{t.scoredCount}</td>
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
                            {item.opsQuick.penaltyCount} lần ({item.opsQuick.totalPenaltyDays} ngày)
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
                        onClick={() => {
                          setCalTarget(item);
                          setCalScoreInput(
                            String(
                              item.calibratedTotalScore ??
                                item.managerTotalScore ??
                                3.5
                            )
                          );
                          setCalRationaleInput("");
                        }}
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
      )}

      {/* TAB 3: COMPETENCY FRAMEWORK */}
      {activeTab === "frameworks" && editingFramework && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={editingFramework.id}
                    onChange={(e) => {
                      const next = frameworks.find((f) => f.id === e.target.value);
                      setSelectedFwId(e.target.value);
                      if (next) {
                        const map: Record<string, number> = {};
                        for (const g of next.groups) map[g.id] = g.weightPercent;
                        setWeightDraft(map);
                      }
                    }}
                    className="text-sm font-bold text-[#13221d] bg-[#f7f8f5] border border-[#d6ddd5] rounded-xl px-3 py-2"
                  >
                    {frameworks.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.versionLabel} — {f.name}
                      </option>
                    ))}
                  </select>
                  {editingFramework.isLocked ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                      <Lock className="w-3 h-3" /> Đã khóa (đang dùng trong kỳ)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                      <Sparkles className="w-3 h-3" /> Có thể chỉnh trọng số
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#54665f] mt-1">
                  {editingFramework.description}
                </p>
              </div>

              {permissions.canManageFrameworks && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={cloneVersionLabel}
                    onChange={(e) => setCloneVersionLabel(e.target.value)}
                    placeholder="Phiên bản mới (VD: v1.1)"
                    className="px-3 py-2 text-xs rounded-xl border border-[#d6ddd5] w-44"
                  />
                  <button
                    type="button"
                    disabled={loading || !cloneVersionLabel.trim()}
                    onClick={() => void handleCloneFramework()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#0f4c3a] text-[#0f4c3a] text-xs font-bold hover:bg-[#f3f9f6] cursor-pointer disabled:opacity-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Nhân bản phiên bản
                  </button>
                </div>
              )}
            </div>

            {/* Group Weights */}
            <div className="grid sm:grid-cols-5 gap-2.5">
              {editingFramework.groups.map((g) => (
                <div
                  key={g.id}
                  className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0f4c3a]">
                      Nhóm {g.code}
                    </span>
                    <span className="text-[10px] font-mono text-[#54665f]">
                      {g.criteria.length} tiêu chí
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#13221d] line-clamp-1">
                    {g.name}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={
                        !permissions.canManageFrameworks || editingFramework.isLocked
                      }
                      value={weightDraft[g.id] ?? g.weightPercent}
                      onChange={(e) =>
                        setWeightDraft((prev) => ({
                          ...prev,
                          [g.id]: Number(e.target.value),
                        }))
                      }
                      className="w-20 px-2 py-1 text-sm font-mono font-bold rounded-lg border border-[#d6ddd5] bg-white disabled:bg-stone-100"
                    />
                    <span className="text-xs font-bold text-[#54665f]">%</span>
                  </div>
                </div>
              ))}
            </div>

            {permissions.canManageFrameworks && !editingFramework.isLocked && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p
                  className={cn(
                    "text-xs font-semibold",
                    Math.abs(sumEditingWeights - 100) < 0.01
                      ? "text-emerald-800"
                      : "text-red-700"
                  )}
                >
                  Tổng trọng số nhóm cốt lõi (A+B+C): {sumEditingWeights}% (bắt buộc = 100% · Nhóm E +20% cho Hỗ trợ &amp; Trainer)
                </p>
                <button
                  type="button"
                  disabled={loading || Math.abs(sumEditingWeights - 100) >= 0.01}
                  onClick={() => void handleSaveFrameworkWeights()}
                  className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                >
                  Lưu trọng số khung
                </button>
              </div>
            )}
          </div>

          {/* Criteria & 5 Behavioral Anchors */}
          <div className="space-y-3">
            {editingFramework.groups.map((g) => {
              const isOpen = Boolean(expandedGroupIds[g.id]);
              return (
                <div
                  key={g.id}
                  className="bg-white rounded-2xl border border-[#e3e8e2] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedGroupIds((prev) => ({
                        ...prev,
                        [g.id]: !isOpen,
                      }))
                    }
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#f9fbf8] cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#13221d]">
                        Nhóm {g.code}: {g.name}{" "}
                        <span className="font-mono text-[#0f4c3a]">
                          ({g.weightPercent}%)
                        </span>
                        {g.applicableTeamTypes && g.applicableTeamTypes.length > 0 && (
                          <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                            Chỉ hiện cho Team Hỗ trợ &amp; Trainer
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#54665f]">{g.description}</p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#54665f] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#54665f] shrink-0" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="border-t border-[#e3e8e2] divide-y divide-[#eef1ed]">
                      {g.criteria.map((c) => (
                        <div key={c.id} className="p-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs sm:text-sm font-bold text-[#13221d]">
                              <span className="font-mono text-[#0f4c3a] mr-1.5">
                                {c.code}
                              </span>
                              {c.name}
                            </p>
                            <div className="flex items-center gap-1.5">
                              {c.evaluatedByTrainer && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                                  Trainer chấm chuyên môn
                                </span>
                              )}
                              {g.opsReferenceEnabled && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                  Tham chiếu Phạt/Nghỉ/Đổi ca
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-[#54665f]">{c.description}</p>
                          <div className="grid sm:grid-cols-5 gap-2">
                            {c.behaviorIndicators.map((b) => (
                              <div
                                key={b.level}
                                className="rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] p-2.5 text-[11px]"
                              >
                                <span
                                  className={cn(
                                    "inline-block font-bold px-1.5 py-0.5 rounded border mb-1",
                                    BEHAVIOR_LEVEL_META[b.level].badgeClass
                                  )}
                                >
                                  {b.levelLabel}
                                </span>
                                <p className="text-[#13221d] leading-snug">
                                  {b.behaviorDescription}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CREATE CYCLE MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateCycle(e)}
            className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Tạo Kỳ Đánh giá Năng lực mới
            </h3>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Loại kỳ đánh giá</label>
                <select
                  value={newCycleForm.cycleType}
                  disabled={!permissions.canManageCycles}
                  onChange={(e) => {
                    const nextType = e.target.value as
                      | "periodic"
                      | "new_caddie_onboarding";
                    setNewCycleForm((p) => ({
                      ...p,
                      cycleType: nextType,
                      code:
                        nextType === "new_caddie_onboarding"
                          ? "EDP-NEW-CD-2026-B2"
                          : "EDP-2027-H1",
                      name:
                        nextType === "new_caddie_onboarding"
                          ? "Đánh giá Caddie Mới theo tiến độ đào tạo (Đợt mới)"
                          : "Kỳ Đánh giá Năng lực 6 Tháng Đầu Năm 2027 (H1/2027)",
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] disabled:bg-stone-100"
                >
                  <option value="periodic">
                    Đánh giá định kỳ toàn bộ phận (CD Master / GOM)
                  </option>
                  <option value="new_caddie_onboarding">
                    Đánh giá CD Mới mở khóa theo đào tạo (Trainer trở lên)
                  </option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Mã kỳ</label>
                <input
                  required
                  value={newCycleForm.code}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, code: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Chu kỳ</label>
                <select
                  value={newCycleForm.periodType}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({
                      ...p,
                      periodType: e.target.value as "quarterly" | "semi_annual" | "annual",
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                >
                  <option value="semi_annual">6 Tháng</option>
                  <option value="quarterly">Hằng Quý</option>
                  <option value="annual">Hằng Năm</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Tên kỳ đánh giá</label>
                <input
                  required
                  value={newCycleForm.name}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, name: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Từ ngày</label>
                <input
                  type="date"
                  required
                  value={newCycleForm.startDate}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, startDate: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Đến ngày</label>
                <input
                  type="date"
                  required
                  value={newCycleForm.endDate}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, endDate: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Khung năng lực áp dụng</label>
                <select
                  value={newCycleForm.frameworkId}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, frameworkId: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                >
                  {frameworks.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.versionLabel} — {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Tạo kỳ &amp; Gán tuyến tự động
              </button>
            </div>
          </form>
        </div>
      )}

      {/* UNLOCK MODAL (GOM ONLY) */}
      {showUnlockModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleUnlockCycle(e)}
            className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Mở khóa Kỳ Đánh giá (CD Master / GOM)
            </h3>
            <p className="text-xs text-[#54665f]">
              Mọi thao tác mở khóa kỳ đã khóa đều được lưu vào Audit Log và nhật ký mở khóa.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">
                  Trạng thái sau khi mở khóa
                </label>
                <select
                  value={unlockTarget}
                  onChange={(e) =>
                    setUnlockTarget(e.target.value as "published" | "calibration")
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                >
                  <option value="published">Đã công bố (Published)</option>
                  <option value="calibration">Quay lại Hiệu chỉnh (Calibration)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Lý do mở khóa (tối thiểu 20 ký tự)
                </label>
                <textarea
                  required
                  minLength={20}
                  rows={3}
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  placeholder="Ghi rõ lý do cần mở khóa kỳ đánh giá..."
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnlockModal(false)}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={loading || unlockReason.trim().length < 20}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Xác nhận Mở khóa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INLINE CALIBRATION MODAL */}
      {calTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSubmitCalibration(e)}
            className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-2.5">
              <CdCodeBadge
                code={calTarget.cdCode}
                fallbackLabel={calTarget.employeeCode}
                size="sm"
              />
              <div>
                <h3 className="text-sm font-bold text-[#13221d]">
                  Hiệu chỉnh điểm — {calTarget.employeeName}
                </h3>
                <p className="text-xs text-[#54665f]">
                  Tự chấm: {calTarget.selfTotalScore?.toFixed(2) ?? "—"} · Quản lý:{" "}
                  {calTarget.managerTotalScore?.toFixed(2) ?? "—"}
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">
                  Điểm sau hiệu chỉnh (1.00 – 5.00)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max="5"
                  required
                  value={calScoreInput}
                  onChange={(e) => setCalScoreInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Lý do hiệu chỉnh (tối thiểu 15 ký tự)
                </label>
                <textarea
                  required
                  minLength={15}
                  rows={3}
                  value={calRationaleInput}
                  onChange={(e) => setCalRationaleInput(e.target.value)}
                  placeholder="Nêu rõ căn cứ thống nhất với Tổ trưởng & dữ liệu Phạt/Nghỉ/Đổi ca..."
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCalTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={loading || calRationaleInput.trim().length < 15}
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Lưu hiệu chỉnh
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
