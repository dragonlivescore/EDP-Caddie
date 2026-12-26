"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ClipboardCheck,
  Plus,
  Scale,
  SlidersHorizontal,
} from "lucide-react";
import { getCurrentMonthlyPeriodKey } from "@/lib/assessments/monthly-period";
import { scoreToQuarterStars } from "@/lib/assessments/scoring";
import { cn, getCdNameSearchRank, sortCdCodeAsc } from "@/lib/utils";
import type {
  AssessmentAssignmentListItem,
  AssessmentCycleStatus,
  AssessmentCycleView,
  CalibrationOverview,
  CompetencyFramework,
  Team,
} from "@/types/domain";
import {
  AssessmentModals,
  type EditCycleFormState,
  type NewCycleFormState,
} from "./assessments/AssessmentModals";
import { CalibrationTab } from "./assessments/CalibrationTab";
import { CYCLE_STATUS_META } from "./assessments/constants";
import { CyclesTab } from "./assessments/CyclesTab";
import { FrameworkTab } from "./assessments/FrameworkTab";
import { MonthlyAssessmentTab } from "./assessments/MonthlyAssessmentTab";

export function AssessmentsHubClient({
  initialCycles,
  initialSelectedCycleId,
  initialMonthlyPeriodKey,
  initialAssignments,
  initialCalibration,
  initialFrameworks,
  teams,
  permissions,
}: {
  initialCycles: AssessmentCycleView[];
  initialSelectedCycleId: string;
  initialMonthlyPeriodKey?: string;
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
  const [activeTab, setActiveTab] = useState<
    "monthly" | "cycles" | "calibration" | "frameworks"
  >("monthly");

  const [cycles, setCycles] = useState<AssessmentCycleView[]>(initialCycles);
  const [monthlyPeriodKey, setMonthlyPeriodKey] = useState<string>(
    initialMonthlyPeriodKey || getCurrentMonthlyPeriodKey()
  );
  const [selectedCycleId, setSelectedCycleId] = useState<string>(
    initialSelectedCycleId
  );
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
  const [newCycleForm, setNewCycleForm] = useState<NewCycleFormState>({
    code: permissions.canManageCycles ? "EDP-2027-H1" : "EDP-NEW-CD-2026-B2",
    name: permissions.canManageCycles
      ? "Kỳ Đánh giá Năng lực 6 Tháng Đầu Năm 2027 (H1/2027)"
      : "Đánh giá Caddie Mới theo tiến độ đào tạo (Đợt mới)",
    cycleType: permissions.canManageCycles
      ? "periodic"
      : "new_caddie_onboarding",
    periodType: "semi_annual",
    startDate: "2027-01-01",
    endDate: "2027-06-30",
    selfReviewDeadline: "2027-06-15",
    managerReviewDeadline: "2027-06-24",
    frameworkId:
      initialFrameworks.find(
        (f) => f.isActive && f.frameworkScope !== "monthly" && f.scoringMode !== "group_direct"
      )?.id ||
      initialFrameworks.find((f) => f.isActive)?.id ||
      initialFrameworks[0]?.id ||
      "",
  });

  // Edit & Delete Cycle modals
  const [editCycleForm, setEditCycleForm] = useState<EditCycleFormState | null>(
    null
  );
  const [deleteCycleTarget, setDeleteCycleTarget] = useState<{
    id: string;
    code: string;
    name: string;
    totalAssignments: number;
  } | null>(null);
  const [deleteCycleReason, setDeleteCycleReason] = useState("");

  // Unlock modal (GOM only)
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockReason, setUnlockReason] = useState("");
  const [unlockTarget, setUnlockTarget] = useState<"published" | "calibration">(
    "published"
  );

  // Inline calibration modal
  const [calTarget, setCalTarget] =
    useState<AssessmentAssignmentListItem | null>(null);
  const [calScoreInput, setCalScoreInput] = useState("");
  const [calRationaleInput, setCalRationaleInput] = useState("");

  // Framework weight editor
  const activeFramework = useMemo(
    () => frameworks.find((f) => f.isActive) || frameworks[0],
    [frameworks]
  );
  const [selectedFwId, setSelectedFwId] = useState<string>(
    activeFramework?.id || ""
  );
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
  const [expandedGroupIds, setExpandedGroupIds] = useState<
    Record<string, boolean>
  >({
    "grp-a": true,
    "grp-c": true,
  });
  const [cloneVersionLabel, setCloneVersionLabel] = useState("");

  const periodicCycles = useMemo(
    () => cycles.filter((c) => c.cycleType !== "monthly"),
    [cycles]
  );

  const currentMonthlyCycle = useMemo(
    () =>
      cycles.find(
        (c) =>
          c.cycleType === "monthly" &&
          (c.periodKey === monthlyPeriodKey || c.id === selectedCycleId)
      ) ||
      cycles.find((c) => c.cycleType === "monthly") ||
      null,
    [cycles, monthlyPeriodKey, selectedCycleId]
  );

  const currentCycle = useMemo(() => {
    if (activeTab === "monthly") {
      return currentMonthlyCycle;
    }
    if (activeTab === "cycles") {
      return (
        periodicCycles.find((c) => c.id === selectedCycleId) ||
        periodicCycles[0] ||
        null
      );
    }
    return cycles.find((c) => c.id === selectedCycleId) || cycles[0] || null;
  }, [activeTab, currentMonthlyCycle, periodicCycles, cycles, selectedCycleId]);

  const cycleFetchSeqRef = useRef(0);

  async function refreshCycleData(cycleId: string) {
    const seq = ++cycleFetchSeqRef.current;
    setLoading(true);
    try {
      const [cycleRes, calRes] = await Promise.all([
        fetch(`/api/assessments/cycles/${cycleId}`),
        permissions.canCalibrate
          ? fetch(`/api/assessments/cycles/${cycleId}/calibration`)
          : Promise.resolve(null),
      ]);
      if (seq !== cycleFetchSeqRef.current) return;
      if (cycleRes.ok) {
        const json = (await cycleRes.json()) as {
          data: {
            cycle: AssessmentCycleView;
            assignments: AssessmentAssignmentListItem[];
          };
        };
        if (seq !== cycleFetchSeqRef.current) return;
        setCycles((prev) =>
          prev.map((c) => (c.id === cycleId ? json.data.cycle : c))
        );
        setAssignments(json.data.assignments);
      }
      if (calRes && calRes.ok) {
        const calJson = (await calRes.json()) as { data: CalibrationOverview };
        if (seq !== cycleFetchSeqRef.current) return;
        setCalibration(calJson.data);
      }
    } finally {
      if (seq === cycleFetchSeqRef.current) {
        setLoading(false);
      }
    }
  }

  async function handleSelectCycle(cycleId: string) {
    setSelectedCycleId(cycleId);
    setBannerMsg(null);
    await refreshCycleData(cycleId);
  }

  async function handleSelectMonthlyPeriod(nextPeriodKey: string) {
    const seq = ++cycleFetchSeqRef.current;
    setBannerMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/assessments/cycles/monthly/ensure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodKey: nextPeriodKey }),
      });
      if (seq !== cycleFetchSeqRef.current) return;
      const json = (await res.json()) as {
        data?: {
          cycle: AssessmentCycleView;
          assignments: AssessmentAssignmentListItem[];
        };
        error?: string;
      };
      if (seq !== cycleFetchSeqRef.current) return;
      if (!res.ok || !json.data) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể mở kỳ đánh giá tháng.",
        });
        return;
      }
      const { cycle: monthlyCycle, assignments: monthlyAssignments } = json.data;
      setMonthlyPeriodKey(nextPeriodKey);
      setCycles((prev) => {
        const exists = prev.some((c) => c.id === monthlyCycle.id);
        return exists
          ? prev.map((c) => (c.id === monthlyCycle.id ? monthlyCycle : c))
          : [monthlyCycle, ...prev];
      });
      setSelectedCycleId(monthlyCycle.id);
      setAssignments(monthlyAssignments);
      if (permissions.canCalibrate) {
        const calRes = await fetch(
          `/api/assessments/cycles/${monthlyCycle.id}/calibration`
        );
        if (seq !== cycleFetchSeqRef.current) return;
        if (calRes.ok) {
          const calJson = (await calRes.json()) as { data: CalibrationOverview };
          if (seq !== cycleFetchSeqRef.current) return;
          setCalibration(calJson.data);
        }
      }
    } finally {
      if (seq === cycleFetchSeqRef.current) {
        setLoading(false);
      }
    }
  }

  async function handleCarryForwardFromPreviousMonth() {
    if (!currentMonthlyCycle) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(
        `/api/assessments/cycles/${currentMonthlyCycle.id}/carry-forward`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: teamFilter !== "all" ? teamFilter : undefined,
          }),
        }
      );
      const json = (await res.json()) as {
        data?: {
          copiedCount: number;
          skippedCount: number;
          sourceCycleCode: string | null;
          sourceCycleName: string | null;
          assignments: AssessmentAssignmentListItem[];
        };
        error?: string;
      };
      if (!res.ok || !json.data) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể kế thừa điểm từ tháng trước.",
        });
        return;
      }
      if (json.data.copiedCount > 0) {
        setAssignments(json.data.assignments);
        await refreshCycleData(currentMonthlyCycle.id);
      }
      setBannerMsg({
        type: "ok",
        text:
          json.data.copiedCount > 0
            ? `Đã lấy điểm mặc định 5 nhóm từ ${json.data.sourceCycleName || json.data.sourceCycleCode} cho ${json.data.copiedCount} nhân sự chưa chấm (bỏ qua ${json.data.skippedCount} nhân sự đã có điểm hoặc chưa có dữ liệu tháng trước).`
            : json.data.sourceCycleCode
              ? `Tất cả nhân sự trong phạm vi đều đã có điểm hoặc chưa có dữ liệu từ ${json.data.sourceCycleCode}.`
              : "Chưa có dữ liệu điểm nào từ kỳ đánh giá tháng trước để kế thừa.",
      });
    } catch {
      setBannerMsg({
        type: "err",
        text: "Lỗi kết nối khi kế thừa điểm từ tháng trước.",
      });
    } finally {
      setLoading(false);
    }
  }

  function handleSwitchMainTab(
    tab: "monthly" | "cycles" | "calibration" | "frameworks"
  ) {
    setActiveTab(tab);
    setBannerMsg(null);
    if (tab === "monthly") {
      if (currentMonthlyCycle) {
        if (selectedCycleId !== currentMonthlyCycle.id) {
          void handleSelectCycle(currentMonthlyCycle.id);
        }
      } else {
        void handleSelectMonthlyPeriod(monthlyPeriodKey);
      }
    } else if (tab === "cycles") {
      const target =
        periodicCycles.find((c) => c.id === selectedCycleId) ||
        periodicCycles[0];
      if (target && target.id !== selectedCycleId) {
        void handleSelectCycle(target.id);
      }
    }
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
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể tạo kỳ đánh giá",
        });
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

  async function handleUpdateCycle(e: React.FormEvent) {
    e.preventDefault();
    if (!editCycleForm) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/assessments/cycles/${editCycleForm.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: editCycleForm.code,
          name: editCycleForm.name,
          periodType: editCycleForm.periodType,
          startDate: editCycleForm.startDate,
          endDate: editCycleForm.endDate,
          selfReviewDeadline: editCycleForm.selfReviewDeadline || null,
          managerReviewDeadline: editCycleForm.managerReviewDeadline || null,
        }),
      });
      const json = (await res.json()) as {
        data?: AssessmentCycleView;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể cập nhật kỳ đánh giá.",
        });
        return;
      }
      setCycles((prev) =>
        prev.map((c) => (c.id === json.data!.id ? json.data! : c))
      );
      setEditCycleForm(null);
      setBannerMsg({
        type: "ok",
        text: `Đã cập nhật kỳ đánh giá ${json.data.code} — ${json.data.name}.`,
      });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteCycle(e: React.FormEvent) {
    e.preventDefault();
    if (!deleteCycleTarget) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(
        `/api/assessments/cycles/${deleteCycleTarget.id}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: deleteCycleReason }),
        }
      );
      const json = (await res.json()) as {
        data?: { deletedCycleId: string; deletedCode: string; deletedAssignmentsCount: number };
        error?: string;
      };
      if (!res.ok) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể xóa kỳ đánh giá.",
        });
        return;
      }
      const remaining = cycles.filter((c) => c.id !== deleteCycleTarget.id);
      setCycles(remaining);
      setDeleteCycleTarget(null);
      setDeleteCycleReason("");
      if (remaining[0]) {
        setSelectedCycleId(remaining[0].id);
        await refreshCycleData(remaining[0].id);
      } else {
        setSelectedCycleId("");
        setAssignments([]);
        setCalibration(null);
      }
      setBannerMsg({
        type: "ok",
        text: `Đã xóa kỳ đánh giá ${json.data?.deletedCode ?? deleteCycleTarget.code} (${json.data?.deletedAssignmentsCount ?? 0} phiếu).`,
      });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleAutoAssignCycle() {
    if (!currentCycle) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(
        `/api/assessments/cycles/${currentCycle.id}/bulk-assign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assignAllEligible: true }),
        }
      );
      const json = (await res.json()) as {
        data?: { added: number; skipped: number };
        error?: string;
      };
      if (!res.ok || !json.data) {
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể phân công nhân sự cho kỳ đánh giá.",
        });
        return;
      }
      await refreshCycleData(currentCycle.id);
      setBannerMsg({
        type: "ok",
        text:
          json.data.added > 0
            ? `Đã phân công tự động thêm ${json.data.added} phiếu đánh giá cho kỳ ${currentCycle.code}.`
            : `Tất cả nhân sự đủ điều kiện đã có phiếu trong kỳ ${currentCycle.code}.`,
      });
      router.refresh();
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
      const res = await fetch(
        `/api/assessments/cycles/${currentCycle.id}/unlock`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason: unlockReason,
            targetStatus: unlockTarget,
          }),
        }
      );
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
        setBannerMsg({
          type: "err",
          text: json.error || "Không thể hiệu chỉnh điểm",
        });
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
      const res = await fetch(
        `/api/assessments/frameworks/${editingFramework.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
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
      const clonedScope = json.data.frameworkScope ?? "periodic";
      setFrameworks((prev) => [
        json.data!,
        ...prev.map((f) =>
          (f.frameworkScope ?? "periodic") === clonedScope
            ? { ...f, isActive: false }
            : f
        ),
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
    const trimmed = search.trim();
    const matched: Array<{ item: AssessmentAssignmentListItem; rank: number }> = [];
    for (const a of assignments) {
      if (teamFilter !== "all" && a.teamId !== teamFilter) continue;
      if (statusFilter !== "all" && a.status !== statusFilter) continue;
      if (onlyDiscrepancy && !a.isLargeDiscrepancy) continue;
      const rank = trimmed
        ? getCdNameSearchRank(
            { cdCode: a.cdCode, fullName: a.employeeName },
            trimmed
          )
        : 0;
      if (rank === null) continue;
      matched.push({ item: a, rank });
    }

    if (sortBy === "cd") {
      if (trimmed) {
        matched.sort(
          (a, b) =>
            a.rank - b.rank || sortCdCodeAsc(a.item.cdCode, b.item.cdCode)
        );
      }
      return matched.map(({ item }) => item);
    }

    const effectiveScore = (a: AssessmentAssignmentListItem): number | null =>
      a.canViewTotalScore
        ? a.finalTotalScore ??
          a.calibratedTotalScore ??
          a.managerTotalScore ??
          a.selfTotalScore
        : null;

    return matched
      .sort((a, b) => {
        if (trimmed && a.rank !== b.rank) return a.rank - b.rank;
        const sa = effectiveScore(a.item);
        const sb = effectiveScore(b.item);
        if (sa === null && sb === null) return 0;
        if (sa === null) return 1;
        if (sb === null) return -1;
        const qa = scoreToQuarterStars(sa) ?? sa;
        const qb = scoreToQuarterStars(sb) ?? sb;
        if (qa !== qb) return sortBy === "stars_desc" ? qb - qa : qa - qb;
        return sortBy === "stars_desc" ? sb - sa : sa - sb;
      })
      .map(({ item }) => item);
  }, [assignments, search, teamFilter, statusFilter, onlyDiscrepancy, sortBy]);

  const sumEditingWeights = useMemo(() => {
    if (!editingFramework) return 100;
    return editingFramework.groups
      .filter(
        (g) =>
          !g.isBonus &&
          g.isActive !== false &&
          (!g.applicableTeamTypes || g.applicableTeamTypes.length === 0)
      )
      .reduce(
        (acc, g) => acc + Number(weightDraft[g.id] ?? g.weightPercent),
        0
      );
  }, [editingFramework, weightDraft]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-white border border-[#d6ddd5] shadow-2xs w-full sm:w-auto overflow-x-auto">
          <button
            type="button"
            onClick={() => handleSwitchMainTab("monthly")}
            className={cn(
              "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer",
              activeTab === "monthly"
                ? "bg-[#0f4c3a] text-[#f6e2b3]"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            <CalendarDays className="w-4 h-4" />
            Đánh giá Hàng tháng
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMainTab("cycles")}
            className={cn(
              "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer",
              activeTab === "cycles"
                ? "bg-[#0f4c3a] text-[#f6e2b3]"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            <ClipboardCheck className="w-4 h-4" />
            Kỳ / Năm &amp; CD Mới
          </button>
          {permissions.canCalibrate && (
            <button
              type="button"
              onClick={() => handleSwitchMainTab("calibration")}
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
            onClick={() => handleSwitchMainTab("frameworks")}
            className={cn(
              "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer",
              activeTab === "frameworks"
                ? "bg-[#0f4c3a] text-[#f6e2b3]"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Khung Năng lực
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
                ? "Tạo Kỳ / Năm / CD Mới"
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

      {activeTab === "monthly" && (
        <MonthlyAssessmentTab
          cycle={currentMonthlyCycle}
          periodKey={monthlyPeriodKey}
          teams={teams}
          allAssignments={assignments}
          filteredAssignments={filteredAssignments}
          loading={loading}
          search={search}
          setSearch={setSearch}
          teamFilter={teamFilter}
          setTeamFilter={setTeamFilter}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          sortBy={sortBy}
          setSortBy={setSortBy}
          permissions={{
            canManageCycles: permissions.canManageCycles,
            canApproveFinal: permissions.canApproveFinal,
            canUnlock: permissions.canUnlock,
            canViewTotalScore: permissions.canViewTotalScore,
          }}
          onSelectPeriodKey={(nextKey) => void handleSelectMonthlyPeriod(nextKey)}
          onTransitionStatus={(s, note) => void handleTransitionStatus(s, note)}
          onOpenUnlockModal={() => setShowUnlockModal(true)}
          onAutoAssignCycle={() => void handleAutoAssignCycle()}
          onCarryForwardFromPreviousMonth={() =>
            void handleCarryForwardFromPreviousMonth()
          }
          onBatchSaved={(updated) => {
            setAssignments(updated);
            if (currentMonthlyCycle) {
              void refreshCycleData(currentMonthlyCycle.id);
            }
          }}
          onExcelImported={(updated, savedCount, submitted, source) => {
            setAssignments(updated);
            setBannerMsg({
              type: "ok",
              text:
                source === "drafts"
                  ? `Đã nộp điểm chính thức cho ${savedCount} phiếu nháp!`
                  : submitted
                    ? `Đã nhập và nộp điểm chính thức từ Excel cho ${savedCount} nhân sự!`
                    : `Đã lưu nháp điểm từ Excel cho ${savedCount} nhân sự.`,
            });
            if (currentMonthlyCycle) {
              void refreshCycleData(currentMonthlyCycle.id);
            }
          }}
          onActionError={(message) =>
            setBannerMsg({ type: "err", text: message })
          }
        />
      )}

      {activeTab === "cycles" && currentCycle ? (
        <CyclesTab
          cycles={periodicCycles}
          currentCycle={currentCycle}
          teams={teams}
          filteredAssignments={filteredAssignments}
          loading={loading}
          search={search}
          setSearch={setSearch}
          teamFilter={teamFilter}
          setTeamFilter={setTeamFilter}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          onlyDiscrepancy={onlyDiscrepancy}
          setOnlyDiscrepancy={setOnlyDiscrepancy}
          sortBy={sortBy}
          setSortBy={setSortBy}
          permissions={permissions}
          onSelectCycle={(id) => void handleSelectCycle(id)}
          onTransitionStatus={(s, note) => void handleTransitionStatus(s, note)}
          onOpenUnlockModal={() => setShowUnlockModal(true)}
          onOpenEditCycle={() =>
            setEditCycleForm({
              id: currentCycle.id,
              code: currentCycle.code,
              name: currentCycle.name,
              periodType: currentCycle.periodType,
              startDate: currentCycle.startDate,
              endDate: currentCycle.endDate,
              selfReviewDeadline: currentCycle.selfReviewDeadline || "",
              managerReviewDeadline: currentCycle.managerReviewDeadline || "",
            })
          }
          onOpenDeleteCycle={() => {
            setDeleteCycleReason("");
            setDeleteCycleTarget({
              id: currentCycle.id,
              code: currentCycle.code,
              name: currentCycle.name,
              totalAssignments: currentCycle.totalAssignments,
            });
          }}
          onAutoAssignCycle={() => void handleAutoAssignCycle()}
        />
      ) : activeTab === "cycles" ? (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-10 text-center space-y-2">
          <p className="text-sm font-bold text-[#13221d]">
            Chưa có kỳ đánh giá năng lực nào.
          </p>
          <p className="text-xs text-[#54665f]">
            Nhấn nút &ldquo;Tạo Kỳ Đánh giá mới&rdquo; ở góc phải trên để mở kỳ và tự động phân công phiếu cho nhân sự.
          </p>
        </div>
      ) : null}

      {activeTab === "calibration" &&
        permissions.canCalibrate &&
        calibration && (
          <CalibrationTab
            calibration={calibration}
            onSelectCalTarget={(item) => {
              setCalTarget(item);
              setCalScoreInput(
                String(
                  item.calibratedTotalScore ?? item.managerTotalScore ?? 3.5
                )
              );
              setCalRationaleInput("");
            }}
          />
        )}

      {activeTab === "frameworks" && editingFramework && (
        <FrameworkTab
          frameworks={frameworks}
          editingFramework={editingFramework}
          canManageFrameworks={permissions.canManageFrameworks}
          loading={loading}
          weightDraft={weightDraft}
          setWeightDraft={setWeightDraft}
          sumEditingWeights={sumEditingWeights}
          expandedGroupIds={expandedGroupIds}
          setExpandedGroupIds={setExpandedGroupIds}
          cloneVersionLabel={cloneVersionLabel}
          setCloneVersionLabel={setCloneVersionLabel}
          onSelectFramework={(fwId) => {
            const next = frameworks.find((f) => f.id === fwId);
            setSelectedFwId(fwId);
            if (next) {
              const map: Record<string, number> = {};
              for (const g of next.groups) map[g.id] = g.weightPercent;
              setWeightDraft(map);
            }
          }}
          onCloneFramework={() => void handleCloneFramework()}
          onSaveFrameworkWeights={() => void handleSaveFrameworkWeights()}
        />
      )}

      <AssessmentModals
        showCreateModal={showCreateModal}
        onCloseCreateModal={() => setShowCreateModal(false)}
        newCycleForm={newCycleForm}
        setNewCycleForm={setNewCycleForm}
        canManageCycles={permissions.canManageCycles}
        frameworks={frameworks}
        loading={loading}
        onCreateCycle={(e) => void handleCreateCycle(e)}
        editCycleForm={editCycleForm}
        setEditCycleForm={setEditCycleForm}
        onCloseEditCycle={() => setEditCycleForm(null)}
        onUpdateCycle={(e) => void handleUpdateCycle(e)}
        deleteCycleTarget={deleteCycleTarget}
        deleteCycleReason={deleteCycleReason}
        setDeleteCycleReason={setDeleteCycleReason}
        onCloseDeleteCycle={() => setDeleteCycleTarget(null)}
        onDeleteCycle={(e) => void handleDeleteCycle(e)}
        showUnlockModal={showUnlockModal}
        onCloseUnlockModal={() => setShowUnlockModal(false)}
        unlockTarget={unlockTarget}
        setUnlockTarget={setUnlockTarget}
        unlockReason={unlockReason}
        setUnlockReason={setUnlockReason}
        onUnlockCycle={(e) => void handleUnlockCycle(e)}
        calTarget={calTarget}
        onCloseCalTarget={() => setCalTarget(null)}
        calScoreInput={calScoreInput}
        setCalScoreInput={setCalScoreInput}
        calRationaleInput={calRationaleInput}
        setCalRationaleInput={setCalRationaleInput}
        onSubmitCalibration={(e) => void handleSubmitCalibration(e)}
      />
    </div>
  );
}
