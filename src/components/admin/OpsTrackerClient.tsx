"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Gavel,
  RefreshCw,
  Repeat2,
  Search,
  ShieldAlert,
  WifiOff,
  X,
} from "lucide-react";
import {
  createClientRequestId,
  enqueueOfflineOpsItem,
  flushOfflineOpsQueue,
  readOfflineOpsQueue,
  saveCachedOpsCaddies,
  type OfflineOpsItem,
} from "@/lib/offline/ops-queue";
import {
  PENALTY_STATUS_META,
  normalizePenaltyStatus,
} from "@/lib/ops/penalty-status";
import type {
  PenaltyListResult,
  PenaltyStatusCounts,
} from "@/lib/data/repository-types";
import {
  cn,
  compareIsoDesc,
  formatDateVi,
  formatMonthLabelVi,
  getCdNameSearchRank,
  getCurrentMonthKey,
  getMonthDateRange,
  getTodayIsoLocal,
  sortCdCodeAsc,
} from "@/lib/utils";
import type {
  EmployeeViewModel,
  OpsStatisticsResult,
  PenaltyMode,
  PenaltyRecordView,
  PenaltyStatus,
  Team,
} from "@/types/domain";
import { OpsAttendanceTab } from "./ops/OpsAttendanceTab";
import { OpsKpiAndCharts } from "./ops/OpsKpiAndCharts";
import { OpsModals } from "./ops/OpsModals";
import {
  OpsPenaltiesTab,
  type PenaltyScopeMode,
  type PenaltyStatusFilter,
} from "./ops/OpsPenaltiesTab";
import { OpsSummaryTab } from "./ops/OpsSummaryTab";
import {
  shiftMonth,
  type CaddieChangeCase,
  type PeriodMode,
  type QuickActionType,
  type ViewTab,
  type VoidTargetState,
} from "./ops/types";

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    const text = await res.text();
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

export function OpsTrackerClient({
  initialStats,
  initialPenaltyList,
  initialMonth,
  initialTab = "summary",
  currentUserId,
  caddies,
  teams,
  canWrite,
}: {
  initialStats: OpsStatisticsResult;
  initialPenaltyList: PenaltyListResult;
  initialMonth: string;
  initialTab?: ViewTab;
  currentUserId: string;
  caddies: EmployeeViewModel[];
  teams: Team[];
  canWrite: boolean;
}) {
  const [stats, setStats] = useState<OpsStatisticsResult>(initialStats);
  const [allPenalties, setAllPenalties] = useState<PenaltyRecordView[]>(
    initialPenaltyList.items
  );
  const [loading, setLoading] = useState(false);
  const [loadingPenalties, setLoadingPenalties] = useState(false);
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);
  const [fromDate, setFromDate] = useState(initialStats.fromDate);
  const [toDate, setToDate] = useState(initialStats.toDate);
  const [teamFilter, setTeamFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [onlyWithActivity, setOnlyWithActivity] = useState(false);
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [viewTab, setViewTab] = useState<ViewTab>(initialTab);
  const [attendanceSubFilter, setAttendanceSubFilter] = useState<
    "all" | "leave" | "shift_swap" | "caddie_change_guest" | "caddie_change_self"
  >("all");
  const [sortKey, setSortKey] = useState<
    | "cd"
    | "penaltyDays"
    | "penaltyCount"
    | "leaveCount"
    | "shiftSwapCount"
    | "caddieChangeCount"
    | "guestRequestedChangeCount"
  >("cd");

  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [isOnline, setIsOnline] = useState(true);
  const [pendingOfflineItems, setPendingOfflineItems] = useState<
    OfflineOpsItem[]
  >([]);
  const [syncingOffline, setSyncingOffline] = useState(false);

  // Quick Mark Modal
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickType, setQuickType] = useState<QuickActionType>("leave");
  const [caddieChangeCase, setCaddieChangeCase] = useState<CaddieChangeCase>(
    "caddie_change_guest"
  );
  const [quickCdSearch, setQuickCdSearch] = useState("");
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [actionDate, setActionDate] = useState(getTodayIsoLocal());
  const [violationContent, setViolationContent] = useState("");
  const [penaltyMode, setPenaltyMode] = useState<PenaltyMode>("days");
  const [penaltyDays, setPenaltyDays] = useState<string>("1");
  const [customHandling, setCustomHandling] = useState("");
  const [violationStatus, setViolationStatus] = useState<PenaltyStatus>("pending");
  const [actionNote, setActionNote] = useState("");
  const [partnerSearch, setPartnerSearch] = useState("");
  const [partnerEmpId, setPartnerEmpId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  // Dedicated Penalty List filters & status transition state
  const [penaltyScopeMode, setPenaltyScopeMode] =
    useState<PenaltyScopeMode>("all");
  const [penaltyStatusFilter, setPenaltyStatusFilter] =
    useState<PenaltyStatusFilter>("all");
  const [updatingStatusIds, setUpdatingStatusIds] = useState<
    Record<string, boolean>
  >({});
  const penaltyFetchSeqRef = useRef(0);
  const statsFetchSeqRef = useRef(0);

  // Supplement Penalty Modal
  const [suppTarget, setSuppTarget] = useState<PenaltyRecordView | null>(null);
  const [suppMode, setSuppMode] = useState<PenaltyMode>("days");
  const [suppDays, setSuppDays] = useState("1");
  const [suppCustom, setSuppCustom] = useState("");
  const [suppReason, setSuppReason] = useState("");
  const [suppError, setSuppError] = useState<string | null>(null);

  // Soft Void Modal
  const [voidTarget, setVoidTarget] = useState<VoidTargetState | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);

  const squadTeams = useMemo(
    () => teams.filter((t) => t.teamType === "caddie_squad"),
    [teams]
  );

  const writableCaddies = useMemo(
    () => caddies.filter((c) => Boolean(c.cdCode) && c.canRecordOps),
    [caddies]
  );

  const statsAbortRef = useRef<AbortController | null>(null);

  const fetchPenaltyList = useCallback(async (team: string) => {
    const seq = ++penaltyFetchSeqRef.current;
    setLoadingPenalties(true);
    try {
      const qs = new URLSearchParams();
      if (team !== "all") qs.set("teamId", team);
      const res = await fetch(
        `/api/ops/penalties${qs.toString() ? `?${qs.toString()}` : ""}`
      );
      const json = await parseJsonSafe<{
        data?: PenaltyListResult;
        error?: string;
      }>(res);
      if (seq !== penaltyFetchSeqRef.current) return;
      if (res.ok && json?.data) {
        setAllPenalties(json.data.items);
      } else if (json?.error) {
        setToast({ type: "err", text: json.error });
      }
    } finally {
      if (seq === penaltyFetchSeqRef.current) {
        setLoadingPenalties(false);
      }
    }
  }, []);

  const fetchStats = useCallback(
    async (opts: {
      mode: PeriodMode;
      month: string;
      from: string;
      to: string;
      team: string;
    }) => {
      const seq = ++statsFetchSeqRef.current;
      statsAbortRef.current?.abort();
      const controller = new AbortController();
      statsAbortRef.current = controller;
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (opts.mode === "month") qs.set("month", opts.month);
        else {
          qs.set("fromDate", opts.from);
          qs.set("toDate", opts.to);
        }
        if (opts.team !== "all") qs.set("teamId", opts.team);

        const res = await fetch(`/api/ops/stats?${qs.toString()}`, {
          signal: controller.signal,
        });
        const json = await parseJsonSafe<{
          data?: OpsStatisticsResult;
          error?: string;
        }>(res);
        if (seq !== statsFetchSeqRef.current) return;
        if (res.ok && json?.data) {
          setStats(json.data);
          setFromDate(json.data.fromDate);
          setToDate(json.data.toDate);
        } else if (json?.error) {
          setToast({ type: "err", text: json.error });
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (seq === statsFetchSeqRef.current) {
          setToast({
            type: "err",
            text: "Không thể tải dữ liệu thống kê vận hành.",
          });
        }
      } finally {
        if (seq === statsFetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    saveCachedOpsCaddies(
      writableCaddies.map((c) => ({
        id: c.id,
        cdCode: c.cdCode,
        fullName: c.fullName,
        teamName: c.teamName,
      }))
    );
  }, [writableCaddies]);

  const handleSyncOfflineQueue = useCallback(async () => {
    setSyncingOffline(true);
    try {
      const result = await flushOfflineOpsQueue(fetch, currentUserId);
      setPendingOfflineItems(readOfflineOpsQueue(currentUserId));
      if (result.authRequired) {
        setToast({
          type: "err",
          text: "Phiên đăng nhập đã hết hạn. Các bản ghi ngoại tuyến vẫn được giữ an toàn — vui lòng đăng nhập lại để đồng bộ.",
        });
      } else if (result.synced > 0) {
        setToast({
          type: "ok",
          text: `Đã đồng bộ ${result.synced} bản ghi ngoại tuyến lên hệ thống${result.failed > 0 ? ` (${result.failed} bản ghi bị từ chối)` : ""}.`,
        });
        await Promise.all([
          fetchStats({
            mode: periodMode,
            month: selectedMonth,
            from: fromDate,
            to: toDate,
            team: teamFilter,
          }),
          fetchPenaltyList(teamFilter),
        ]);
      } else if (result.failed > 0) {
        setToast({
          type: "err",
          text: `${result.failed} bản ghi trong hàng đợi không hợp lệ nên đã được loại bỏ.`,
        });
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [
    currentUserId,
    fetchPenaltyList,
    fetchStats,
    periodMode,
    selectedMonth,
    fromDate,
    toDate,
    teamFilter,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncState = () => {
      setIsOnline(window.navigator.onLine);
      setPendingOfflineItems(readOfflineOpsQueue(currentUserId));
    };
    const onOnline = () => {
      setIsOnline(true);
      if (readOfflineOpsQueue(currentUserId).length > 0) {
        void handleSyncOfflineQueue();
      }
    };
    const onOffline = () => {
      setIsOnline(false);
    };

    const timer = window.setTimeout(syncState, 0);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [currentUserId, handleSyncOfflineQueue]);

  const refreshCurrent = useCallback(() => {
    void Promise.all([
      fetchStats({
        mode: periodMode,
        month: selectedMonth,
        from: fromDate,
        to: toDate,
        team: teamFilter,
      }),
      fetchPenaltyList(teamFilter),
    ]);
  }, [
    fetchPenaltyList,
    fetchStats,
    periodMode,
    selectedMonth,
    fromDate,
    toDate,
    teamFilter,
  ]);

  function handleMonthChange(nextMonth: string) {
    setPeriodMode("month");
    setSelectedMonth(nextMonth);
    const range = getMonthDateRange(nextMonth);
    setFromDate(range.fromDate);
    setToDate(range.toDate);
    void fetchStats({
      mode: "month",
      month: nextMonth,
      from: range.fromDate,
      to: range.toDate,
      team: teamFilter,
    });
  }

  function applyPreset(
    preset: "this_month" | "last_month" | "quarter" | "six_months" | "year"
  ) {
    const curMonth = getCurrentMonthKey();
    if (preset === "this_month") return handleMonthChange(curMonth);
    if (preset === "last_month") return handleMonthChange(shiftMonth(curMonth, -1));

    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    let f = `${y}-01-01`;
    let t = `${y}-12-31`;
    if (preset === "quarter") {
      const qStartMonth = Math.floor((m - 1) / 3) * 3 + 1;
      f = `${y}-${String(qStartMonth).padStart(2, "0")}-01`;
      t = getMonthDateRange(curMonth).toDate;
    } else if (preset === "six_months") {
      f = getMonthDateRange(shiftMonth(curMonth, -5)).fromDate;
      t = getMonthDateRange(curMonth).toDate;
    }
    setPeriodMode("custom");
    setFromDate(f);
    setToDate(t);
    void fetchStats({
      mode: "custom",
      month: selectedMonth,
      from: f,
      to: t,
      team: teamFilter,
    });
  }

  function handleTeamChange(nextTeam: string) {
    setTeamFilter(nextTeam);
    void Promise.all([
      fetchStats({
        mode: periodMode,
        month: selectedMonth,
        from: fromDate,
        to: toDate,
        team: nextTeam,
      }),
      fetchPenaltyList(nextTeam),
    ]);
  }

  function openQuickModal(type: QuickActionType, preselectEmpId?: string) {
    setQuickType(type);
    setQuickError(null);
    setCaddieChangeCase("caddie_change_guest");
    setActionDate(getTodayIsoLocal());
    setViolationContent("");
    setPenaltyMode("days");
    setPenaltyDays("1");
    setCustomHandling("");
    setViolationStatus("pending");
    setActionNote("");
    setPartnerSearch("");
    setPartnerEmpId("");
    if (preselectEmpId) {
      setSelectedEmpId(preselectEmpId);
      const found = writableCaddies.find((c) => c.id === preselectEmpId);
      setQuickCdSearch(found?.cdCode || "");
    } else {
      setSelectedEmpId("");
      setQuickCdSearch("");
    }
    setQuickOpen(true);
  }

  const quickCdMatches = useMemo(() => {
    const raw = quickCdSearch.trim();
    if (!raw) return writableCaddies.slice(0, 12);
    return writableCaddies
      .map((c) => ({
        c,
        rank: getCdNameSearchRank(
          { cdCode: c.cdCode, fullNameNormalized: c.fullNameNormalized },
          raw
        ),
      }))
      .filter((x): x is { c: EmployeeViewModel; rank: number } => x.rank !== null)
      .sort(
        (a, b) => a.rank - b.rank || sortCdCodeAsc(a.c.cdCode, b.c.cdCode)
      )
      .slice(0, 12)
      .map(({ c }) => c);
  }, [writableCaddies, quickCdSearch]);

  const partnerMatches = useMemo(() => {
    const raw = partnerSearch.trim();
    if (!raw) return [];
    return caddies
      .filter((c) => Boolean(c.cdCode) && c.id !== selectedEmpId)
      .map((c) => ({
        c,
        rank: getCdNameSearchRank(
          { cdCode: c.cdCode, fullNameNormalized: c.fullNameNormalized },
          raw
        ),
      }))
      .filter((x): x is { c: EmployeeViewModel; rank: number } => x.rank !== null)
      .sort(
        (a, b) => a.rank - b.rank || sortCdCodeAsc(a.c.cdCode, b.c.cdCode)
      )
      .slice(0, 8)
      .map(({ c }) => c);
  }, [caddies, partnerSearch, selectedEmpId]);

  const selectedEmp = useMemo(
    () => writableCaddies.find((c) => c.id === selectedEmpId) ?? null,
    [writableCaddies, selectedEmpId]
  );

  const selectedPartner = useMemo(
    () => caddies.find((c) => c.id === partnerEmpId) ?? null,
    [caddies, partnerEmpId]
  );

  async function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    setQuickError(null);
    if (!selectedEmpId) {
      const msg = "Vui lòng chọn Mã số CD trước.";
      setQuickError(msg);
      setToast({ type: "err", text: msg });
      return;
    }

    const trimmedViolation = violationContent.trim();
    const trimmedCustomHandling = customHandling.trim();
    const normalizedDaysStr = penaltyDays.trim().replace(",", ".");
    const rawPenaltyDays =
      normalizedDaysStr === "" ? NaN : Number(normalizedDaysStr);
    const effectivePenaltyMode: PenaltyMode =
      penaltyMode === "custom" &&
      trimmedCustomHandling === "" &&
      Number.isFinite(rawPenaltyDays) &&
      rawPenaltyDays > 0
        ? "days"
        : penaltyMode;
    const parsedPenaltyDays =
      effectivePenaltyMode === "custom" ? 0 : rawPenaltyDays;

    if (quickType === "penalty") {
      if (trimmedViolation.length < 3) {
        setQuickError("Vui lòng nhập nội dung lỗi vi phạm (tối thiểu 3 ký tự).");
        return;
      }
      if (
        effectivePenaltyMode === "custom" &&
        trimmedCustomHandling.length < 3
      ) {
        setQuickError(
          "Vui lòng nhập hình thức xử lý phạt thủ công (tối thiểu 3 ký tự)."
        );
        return;
      }
      if (
        (effectivePenaltyMode === "days" && normalizedDaysStr === "") ||
        !Number.isFinite(parsedPenaltyDays) ||
        parsedPenaltyDays < 0 ||
        parsedPenaltyDays > 365
      ) {
        setQuickError("Số ngày bị phạt không hợp lệ (từ 0 đến 365 ngày).");
        return;
      }
    }

    setSubmitting(true);
    setToast(null);
    const clientRequestId = createClientRequestId();
    const empLabel = selectedEmp?.cdCode
      ? `CD ${selectedEmp.cdCode} · ${selectedEmp.fullName}`
      : selectedEmp?.fullName || selectedEmpId;

    const queueItemAndToast = (): OfflineOpsItem[] => {
      const next =
        quickType === "penalty"
          ? enqueueOfflineOpsItem(
              {
                kind: "penalty",
                clientRequestId,
                employeeLabel: empLabel,
                createdAt: new Date().toISOString(),
                payload: {
                  employeeId: selectedEmpId,
                  incidentDate: actionDate,
                  violationContent: trimmedViolation,
                  penaltyMode: effectivePenaltyMode,
                  penaltyDays: parsedPenaltyDays,
                  customHandling:
                    effectivePenaltyMode === "custom"
                      ? trimmedCustomHandling
                      : null,
                  violationStatus,
                  notes: actionNote.trim() || null,
                  clientRequestId,
                },
              },
              currentUserId
            )
          : enqueueOfflineOpsItem(
              {
                kind: "attendance",
                clientRequestId,
                employeeLabel: empLabel,
                createdAt: new Date().toISOString(),
                payload: {
                  employeeId: selectedEmpId,
                  markType:
                    quickType === "caddie_change" ? caddieChangeCase : quickType,
                  markDate: actionDate,
                  swapPartnerEmployeeId:
                    quickType === "shift_swap" ? partnerEmpId || null : null,
                  note: actionNote.trim() || null,
                  clientRequestId,
                },
              },
              currentUserId
            );
      setPendingOfflineItems(next);
      setToast({
        type: "ok",
        text: `Đang ngoại tuyến — đã lưu thao tác cho ${empLabel} vào hàng đợi đồng bộ (${next.length} chờ gửi).`,
      });
      setQuickOpen(false);
      return next;
    };

    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        queueItemAndToast();
        return;
      }

      if (quickType === "penalty") {
        let res: Response;
        try {
          res = await fetch("/api/ops/penalties", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              employeeId: selectedEmpId,
              incidentDate: actionDate,
              violationContent: trimmedViolation,
              penaltyMode: effectivePenaltyMode,
              penaltyDays: parsedPenaltyDays,
              customHandling:
                effectivePenaltyMode === "custom"
                  ? trimmedCustomHandling
                  : null,
              violationStatus,
              notes: actionNote.trim() || null,
              clientRequestId,
            }),
          });
        } catch {
          queueItemAndToast();
          return;
        }

        const json = await parseJsonSafe<{
          data?: PenaltyRecordView;
          error?: string;
        }>(res);
        if (!res.ok) {
          const errMsg =
            json?.error ||
            `Không thể lưu biên bản phạt (mã lỗi ${res.status}). Vui lòng thử lại.`;
          setQuickError(errMsg);
          setToast({ type: "err", text: errMsg });
          return;
        }
        if (json?.data) {
          const created = json.data;
          setAllPenalties((prev) => [
            created,
            ...prev.filter((item) => item.id !== created.id),
          ]);
        }
        setToast({
          type: "ok",
          text:
            effectivePenaltyMode === "custom"
              ? `Đã lưu biên bản phạt cho CD ${selectedEmp?.cdCode ?? ""} (${trimmedCustomHandling}).`
              : `Đã lưu biên bản phạt cho CD ${selectedEmp?.cdCode ?? ""} (${parsedPenaltyDays} ngày).`,
        });
        setViewTab("penalties");
      } else {
        const resolvedMarkType =
          quickType === "caddie_change" ? caddieChangeCase : quickType;
        let res: Response;
        try {
          res = await fetch("/api/ops/attendance", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              employeeId: selectedEmpId,
              markType: resolvedMarkType,
              markDate: actionDate,
              swapPartnerEmployeeId:
                quickType === "shift_swap" ? partnerEmpId || null : null,
              note: actionNote.trim() || null,
              clientRequestId,
            }),
          });
        } catch {
          queueItemAndToast();
          return;
        }

        const json = await parseJsonSafe<{ error?: string }>(res);
        if (!res.ok) {
          const errMsg =
            json?.error ||
            `Không thể đánh dấu (mã lỗi ${res.status}). Vui lòng thử lại.`;
          setQuickError(errMsg);
          setToast({ type: "err", text: errMsg });
          return;
        }
        setToast({
          type: "ok",
          text:
            resolvedMarkType === "leave"
              ? `Đã đánh dấu Xin nghỉ cho CD ${selectedEmp?.cdCode ?? ""} ngày ${formatDateVi(actionDate)}.`
              : resolvedMarkType === "shift_swap"
                ? `Đã đánh dấu Xin đổi ca cho CD ${selectedEmp?.cdCode ?? ""}${selectedPartner?.cdCode ? ` (hỗ trợ: CD ${selectedPartner.cdCode})` : ""} ngày ${formatDateVi(actionDate)}.`
                : resolvedMarkType === "caddie_change_guest"
                  ? `Đã ghi nhận Bị khách đổi CD cho CD ${selectedEmp?.cdCode ?? ""} ngày ${formatDateVi(actionDate)}.`
                  : `Đã ghi nhận Xin đổi CD (phục vụ khách) cho CD ${selectedEmp?.cdCode ?? ""} ngày ${formatDateVi(actionDate)}.`,
        });
      }
      setQuickOpen(false);
      refreshCurrent();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdatePenaltyStatus(
    penaltyId: string,
    nextStatus: PenaltyStatus
  ) {
    if (updatingStatusIds[penaltyId]) return;
    setToast(null);
    setUpdatingStatusIds((prev) => ({ ...prev, [penaltyId]: true }));
    try {
      const res = await fetch(`/api/ops/penalties/${penaltyId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ violationStatus: nextStatus }),
      });
      const json = await parseJsonSafe<{
        data?: PenaltyRecordView;
        error?: string;
      }>(res);
      if (!res.ok) {
        setToast({
          type: "err",
          text:
            json?.error ||
            `Không thể cập nhật trạng thái biên bản phạt (mã lỗi ${res.status}).`,
        });
        return;
      }
      const updatedRecord = json?.data;
      if (updatedRecord) {
        setAllPenalties((prev) =>
          prev.map((item) => (item.id === penaltyId ? updatedRecord : item))
        );
        setStats((prev) => ({
          ...prev,
          penalties: prev.penalties.map((item) =>
            item.id === penaltyId ? updatedRecord : item
          ),
        }));
      }
      const statusLabel = PENALTY_STATUS_META[nextStatus].label;
      setToast({
        type: "ok",
        text: `Đã chuyển trạng thái biên bản phạt sang "${statusLabel}".`,
      });
      refreshCurrent();
    } catch {
      setToast({
        type: "err",
        text: "Mất kết nối mạng, không thể cập nhật trạng thái biên bản phạt.",
      });
    } finally {
      setUpdatingStatusIds((prev) => {
        const next = { ...prev };
        delete next[penaltyId];
        return next;
      });
    }
  }

  async function handleConfirmSupplement(e: React.FormEvent) {
    e.preventDefault();
    if (!suppTarget) return;
    setSuppError(null);
    const trimmedSuppCustom = suppCustom.trim();
    const normalizedSuppDays = suppDays.trim().replace(",", ".");
    const rawSuppDays =
      normalizedSuppDays === "" ? NaN : Number(normalizedSuppDays);
    const effectiveSuppMode: PenaltyMode =
      suppMode === "custom" &&
      trimmedSuppCustom === "" &&
      Number.isFinite(rawSuppDays) &&
      rawSuppDays > 0
        ? "days"
        : suppMode;
    const parsedSuppDays = effectiveSuppMode === "custom" ? 0 : rawSuppDays;
    if (effectiveSuppMode === "custom" && trimmedSuppCustom.length < 3) {
      setSuppError("Vui lòng nhập hình thức xử lý bổ sung (tối thiểu 3 ký tự).");
      return;
    }
    if (
      effectiveSuppMode === "days" &&
      (normalizedSuppDays === "" ||
        !Number.isFinite(parsedSuppDays) ||
        parsedSuppDays < 0.5 ||
        parsedSuppDays > 365)
    ) {
      setSuppError("Số ngày phạt bổ sung không hợp lệ (từ 0.5 đến 365 ngày).");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/ops/penalties/${suppTarget.id}/supplement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplementMode: effectiveSuppMode,
          additionalPenaltyDays: parsedSuppDays,
          customHandling:
            effectiveSuppMode === "custom" ? trimmedSuppCustom : null,
          reason: suppReason.trim(),
        }),
      });
      const json = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        const errMsg =
          json?.error || `Không thể bổ sung xử lý (mã lỗi ${res.status}).`;
        setSuppError(errMsg);
        setToast({ type: "err", text: errMsg });
        return;
      }
      setSuppTarget(null);
      setSuppCustom("");
      setSuppReason("");
      setToast({
        type: "ok",
        text: "Đã bổ sung xử lý phạt vào phiếu và lưu Nhật ký hệ thống.",
      });
      refreshCurrent();
    } catch {
      setSuppError("Mất kết nối mạng, không thể lưu bổ sung xử lý.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    setVoidError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/ops/void", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: voidTarget.kind,
          recordId: voidTarget.recordId,
          reason: voidReason.trim(),
        }),
      });
      const json = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        const errMsg =
          json?.error || `Hủy bản ghi thất bại (mã lỗi ${res.status}).`;
        setVoidError(errMsg);
        setToast({ type: "err", text: errMsg });
        return;
      }
      setToast({
        type: "ok",
        text: "Đã hủy bản ghi nhập nhầm và lưu Nhật ký hệ thống.",
      });
      setVoidTarget(null);
      setVoidReason("");
      refreshCurrent();
    } catch {
      setVoidError("Mất kết nối mạng, không thể hủy bản ghi.");
    } finally {
      setSubmitting(false);
    }
  }

  const filteredSummary = useMemo(() => {
    const raw = search.trim();
    const matched: Array<{ item: OpsStatisticsResult["byCaddie"][number]; rank: number }> = [];

    for (const c of stats.byCaddie) {
      if (
        onlyWithActivity &&
        c.penaltyCount === 0 &&
        c.leaveCount === 0 &&
        c.shiftSwapCount === 0 &&
        c.swapSupportCount === 0 &&
        c.caddieChangeCount === 0
      ) {
        continue;
      }
      if (onlyAlerts && !c.hasAlert) continue;
      const rank = raw
        ? getCdNameSearchRank(
            { cdCode: c.cdCode, fullName: c.fullName, extraText: c.teamName },
            raw
          )
        : 0;
      if (rank === null) continue;
      matched.push({ item: c, rank });
    }

    matched.sort((a, b) => {
      if (raw && a.rank !== b.rank) return a.rank - b.rank;
      if (sortKey === "penaltyDays") {
        return (
          b.item.totalPenaltyDays - a.item.totalPenaltyDays ||
          b.item.penaltyCount - a.item.penaltyCount
        );
      }
      if (sortKey === "penaltyCount") {
        return (
          b.item.penaltyCount - a.item.penaltyCount ||
          b.item.totalPenaltyDays - a.item.totalPenaltyDays
        );
      }
      if (sortKey === "leaveCount") return b.item.leaveCount - a.item.leaveCount;
      if (sortKey === "shiftSwapCount") return b.item.shiftSwapCount - a.item.shiftSwapCount;
      if (sortKey === "caddieChangeCount") {
        return (
          b.item.caddieChangeCount - a.item.caddieChangeCount ||
          b.item.guestRequestedChangeCount - a.item.guestRequestedChangeCount
        );
      }
      if (sortKey === "guestRequestedChangeCount") {
        return (
          b.item.guestRequestedChangeCount - a.item.guestRequestedChangeCount ||
          b.item.caddieChangeCount - a.item.caddieChangeCount
        );
      }
      return 0;
    });

    return matched.map(({ item }) => item);
  }, [stats.byCaddie, search, onlyWithActivity, onlyAlerts, sortKey]);

  const basePenaltiesForList = useMemo(
    () => (penaltyScopeMode === "all" ? allPenalties : stats.penalties),
    [penaltyScopeMode, allPenalties, stats.penalties]
  );

  const penaltiesMatchingName = useMemo(() => {
    const raw = search.trim();
    const matched: Array<{ item: PenaltyRecordView; rank: number }> = [];
    for (const p of basePenaltiesForList) {
      if (p.isVoided) continue;
      const rank = raw
        ? getCdNameSearchRank(
            {
              cdCode: p.employeeCdCode,
              fullName: p.employeeName,
              extraText: `${p.violationContent} ${p.customHandling || ""} ${p.notes || ""}`,
            },
            raw
          )
        : 0;
      if (rank === null) continue;
      matched.push({ item: p, rank });
    }
    if (raw) {
      matched.sort(
        (a, b) =>
          a.rank - b.rank ||
          compareIsoDesc(a.item.incidentDate, b.item.incidentDate) ||
          compareIsoDesc(a.item.createdAt, b.item.createdAt)
      );
    }
    return matched.map(({ item }) => item);
  }, [basePenaltiesForList, search]);

  const penaltyStatusCounts = useMemo<PenaltyStatusCounts>(() => {
    const counts: PenaltyStatusCounts = {
      all: penaltiesMatchingName.length,
      pending: 0,
      resolved: 0,
      report_submitted: 0,
      report_missing: 0,
    };
    for (const p of penaltiesMatchingName) {
      const st = normalizePenaltyStatus(p.violationStatus);
      counts[st] += 1;
    }
    return counts;
  }, [penaltiesMatchingName]);

  const filteredPenalties = useMemo(() => {
    return penaltiesMatchingName
      .filter((p) => {
        if (penaltyStatusFilter === "all") return true;
        return normalizePenaltyStatus(p.violationStatus) === penaltyStatusFilter;
      })
      .sort(
        (a, b) =>
          compareIsoDesc(a.incidentDate, b.incidentDate) ||
          compareIsoDesc(a.createdAt, b.createdAt)
      );
  }, [penaltiesMatchingName, penaltyStatusFilter]);

  const filteredPenaltiesTotalDays = useMemo(
    () =>
      Number(
        filteredPenalties
          .reduce((sum, p) => sum + p.effectivePenaltyDays, 0)
          .toFixed(1)
      ),
    [filteredPenalties]
  );

  const activePeriodLabel = useMemo(
    () =>
      periodMode === "month"
        ? formatMonthLabelVi(selectedMonth)
        : `${formatDateVi(stats.fromDate)} – ${formatDateVi(stats.toDate)}`,
    [periodMode, selectedMonth, stats.fromDate, stats.toDate]
  );

  const filteredAttendance = useMemo(() => {
    const raw = search.trim();
    const matched: Array<{ item: OpsStatisticsResult["attendanceMarks"][number]; rank: number }> = [];
    for (const m of stats.attendanceMarks) {
      if (attendanceSubFilter !== "all" && m.markType !== attendanceSubFilter) {
        continue;
      }
      let rank = 0;
      if (raw) {
        const r1 = getCdNameSearchRank(
          {
            cdCode: m.employeeCdCode,
            fullName: m.employeeName,
            extraText: m.note,
          },
          raw
        );
        const r2 = m.swapPartnerCdCode
          ? getCdNameSearchRank({ cdCode: m.swapPartnerCdCode }, raw)
          : null;
        const best = r1 !== null && r2 !== null ? Math.min(r1, r2) : r1 ?? r2;
        if (best === null) continue;
        rank = best;
      }
      matched.push({ item: m, rank });
    }
    matched.sort((a, b) => {
      if (raw && a.rank !== b.rank) return a.rank - b.rank;
      return (
        compareIsoDesc(a.item.markDate, b.item.markDate) ||
        compareIsoDesc(a.item.createdAt, b.item.createdAt)
      );
    });
    return matched.map(({ item }) => item);
  }, [stats.attendanceMarks, attendanceSubFilter, search]);

  const exportUrl = useMemo(() => {
    const qs = new URLSearchParams();
    if (periodMode === "month") qs.set("month", selectedMonth);
    else {
      qs.set("fromDate", fromDate);
      qs.set("toDate", toDate);
    }
    if (teamFilter !== "all") qs.set("teamId", teamFilter);
    return `/api/ops/export?${qs.toString()}`;
  }, [periodMode, selectedMonth, fromDate, toDate, teamFilter]);

  const maxTrendValue = useMemo(() => {
    const vals = stats.monthlyTrend.map(
      (p) => p.penaltyCount + p.leaveCount + p.shiftSwapCount + p.caddieChangeCount
    );
    return Math.max(1, ...vals);
  }, [stats.monthlyTrend]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {(!isOnline || pendingOfflineItems.length > 0) && (
        <div
          className={cn(
            "p-3.5 rounded-2xl text-xs sm:text-sm border flex flex-wrap items-center justify-between gap-2.5 shadow-2xs",
            !isOnline
              ? "bg-amber-50 border-amber-200 text-amber-950"
              : "bg-sky-50 border-sky-200 text-sky-950"
          )}
        >
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              {!isOnline
                ? "Đang ngoại tuyến — thao tác đánh dấu nhanh vẫn hoạt động và tự đồng bộ khi có mạng."
                : `Còn ${pendingOfflineItems.length} bản ghi ngoại tuyến chờ đồng bộ lên máy chủ.`}
            </span>
          </div>
          {pendingOfflineItems.length > 0 && (
            <button
              type="button"
              disabled={!isOnline || syncingOffline}
              onClick={() => void handleSyncOfflineQueue()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-current/20 font-semibold text-xs hover:bg-white/80 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={cn("w-3.5 h-3.5", syncingOffline && "animate-spin")}
              />
              {syncingOffline
                ? "Đang đồng bộ..."
                : `Đồng bộ ngay (${pendingOfflineItems.length})`}
            </button>
          )}
        </div>
      )}

      {toast && (
        <div
          className={cn(
            "p-3.5 rounded-2xl text-xs sm:text-sm border flex items-center justify-between gap-2 shadow-xs",
            toast.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          )}
        >
          <div className="flex items-center gap-2">
            {toast.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium">{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {canWrite && (
        <div className="bg-gradient-to-r from-[#092c22] to-[#0f4c3a] text-white rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#e7cf96]">
                Đánh dấu nhanh thực địa · Không cần duyệt đơn
              </p>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-0.5">
                Tổ trưởng &amp; Assistant đánh dấu trực tiếp ngày xin nghỉ, đổi ca, đổi CD khi phục vụ khách và ghi nhận lỗi phạt để tổng hợp cuối tháng / cuối năm.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openQuickModal("leave")}
                className="flex items-center justify-center gap-1.5 px-3 py-3 sm:py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs sm:text-sm font-semibold cursor-pointer active:scale-[0.98] transition"
              >
                <CalendarOff className="w-4 h-4 text-[#e7cf96] shrink-0" />
                <span>Xin nghỉ</span>
              </button>
              <button
                type="button"
                onClick={() => openQuickModal("shift_swap")}
                className="flex items-center justify-center gap-1.5 px-3 py-3 sm:py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs sm:text-sm font-semibold cursor-pointer active:scale-[0.98] transition"
              >
                <ArrowLeftRight className="w-4 h-4 text-[#e7cf96] shrink-0" />
                <span>Đổi ca</span>
              </button>
              <button
                type="button"
                onClick={() => openQuickModal("caddie_change")}
                className="flex items-center justify-center gap-1.5 px-3 py-3 sm:py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs sm:text-sm font-semibold cursor-pointer active:scale-[0.98] transition"
              >
                <Repeat2 className="w-4 h-4 text-[#e7cf96] shrink-0" />
                <span>Đổi CD (khách)</span>
              </button>
              <button
                type="button"
                onClick={() => openQuickModal("penalty")}
                className="flex items-center justify-center gap-1.5 px-3 py-3 sm:py-2.5 rounded-xl bg-[#e7cf96] text-[#092c22] hover:bg-[#f1dca9] text-xs sm:text-sm font-bold cursor-pointer active:scale-[0.98] transition"
              >
                <Gavel className="w-4 h-4 shrink-0" />
                <span>Ghi Phạt</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TIME RANGE & FILTER TOOLBAR */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-[#f3f5f2] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleMonthChange(selectedMonth)}
                className={cn(
                  "px-3 py-1.5 rounded-lg cursor-pointer transition",
                  periodMode === "month"
                    ? "bg-[#0f4c3a] text-white shadow-xs"
                    : "text-[#54665f]"
                )}
              >
                Theo Tháng
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode("custom")}
                className={cn(
                  "px-3 py-1.5 rounded-lg cursor-pointer transition",
                  periodMode === "custom"
                    ? "bg-[#0f4c3a] text-white shadow-xs"
                    : "text-[#54665f]"
                )}
              >
                Tùy chọn ngày
              </button>
            </div>

            {periodMode === "month" ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleMonthChange(shiftMonth(selectedMonth, -1))}
                  aria-label="Tháng trước"
                  className="w-9 h-9 rounded-xl border border-[#d6ddd5] flex items-center justify-center hover:bg-stone-50 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    if (e.target.value) handleMonthChange(e.target.value);
                  }}
                  className="h-9 px-3 rounded-xl border border-[#d6ddd5] text-xs sm:text-sm font-semibold text-[#13221d] bg-white"
                />
                <button
                  type="button"
                  onClick={() => handleMonthChange(shiftMonth(selectedMonth, 1))}
                  aria-label="Tháng sau"
                  className="w-9 h-9 rounded-xl border border-[#d6ddd5] flex items-center justify-center hover:bg-stone-50 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-[#d6ddd5] font-mono bg-white"
                />
                <span className="text-[#54665f]">→</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-[#d6ddd5] font-mono bg-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    void fetchStats({
                      mode: "custom",
                      month: selectedMonth,
                      from: fromDate,
                      to: toDate,
                      team: teamFilter,
                    })
                  }
                  className="h-9 px-3.5 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer"
                >
                  Xem thống kê
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-[#54665f] hidden sm:inline">
              {formatDateVi(stats.fromDate)} → {formatDateVi(stats.toDate)}
            </span>
            <a
              href={exportUrl}
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl border border-[#0f4c3a]/30 bg-[#f3f9f6] text-[#0f4c3a] hover:bg-[#e7f3ee] w-full sm:w-auto"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel (3 sheet)
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[#54665f] mr-1 font-medium">Chọn nhanh:</span>
          {[
            { id: "this_month", label: "Tháng này" },
            { id: "last_month", label: "Tháng trước" },
            { id: "quarter", label: "Quý hiện tại" },
            { id: "six_months", label: "6 tháng gần nhất" },
            { id: "year", label: "Cả năm nay" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                applyPreset(
                  p.id as
                    | "this_month"
                    | "last_month"
                    | "quarter"
                    | "six_months"
                    | "year"
                )
              }
              className="px-2.5 py-1 rounded-full bg-stone-100 hover:bg-[#e7f3ee] hover:text-[#0f4c3a] text-[#13221d] font-medium cursor-pointer transition"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-1 border-t border-[#eef1ed]">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-[#54665f] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo Số CD (03, 78, 212) hoặc Họ tên..."
              className="w-full pl-10 pr-3 py-2 text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/20 focus:border-[#0f4c3a]"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={teamFilter}
              onChange={(e) => handleTeamChange(e.target.value)}
              className="w-full h-10 px-3 text-xs sm:text-sm rounded-xl border border-[#d6ddd5] bg-white"
            >
              <option value="all">Tất cả Tổ trong phạm vi</option>
              {squadTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyWithActivity}
                onChange={(e) => setOnlyWithActivity(e.target.checked)}
                className="rounded accent-[#0f4c3a] w-4 h-4"
              />
              <span>Chỉ CD có phát sinh</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-amber-900 font-medium">
              <input
                type="checkbox"
                checked={onlyAlerts}
                onChange={(e) => setOnlyAlerts(e.target.checked)}
                className="rounded accent-amber-600 w-4 h-4"
              />
              <span>Chỉ cảnh báo ({stats.totals.caddiesWithAlert})</span>
            </label>
          </div>
        </div>
      </div>

      <OpsKpiAndCharts
        stats={stats}
        loading={loading}
        periodMode={periodMode}
        selectedMonth={selectedMonth}
        teamFilter={teamFilter}
        maxTrendValue={maxTrendValue}
        onTeamChange={handleTeamChange}
        onMonthChange={handleMonthChange}
        onOpenPenaltiesTab={() => setViewTab("penalties")}
      />

      {/* MAIN TABS */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#e3e8e2] p-1 text-xs font-semibold shadow-2xs">
          <button
            type="button"
            onClick={() => setViewTab("summary")}
            className={cn(
              "px-3.5 py-2 rounded-lg cursor-pointer transition",
              viewTab === "summary"
                ? "bg-[#0f4c3a] text-white"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            Tổng hợp theo CD ({filteredSummary.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab("penalties")}
            className={cn(
              "px-3.5 py-2 rounded-lg cursor-pointer transition",
              viewTab === "penalties"
                ? "bg-red-700 text-white"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            Danh sách phạt ({filteredPenalties.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab("attendance")}
            className={cn(
              "px-3.5 py-2 rounded-lg cursor-pointer transition",
              viewTab === "attendance"
                ? "bg-[#0f4c3a] text-white"
                : "text-[#54665f] hover:text-[#13221d]"
            )}
          >
            Nghỉ · Đổi ca · Đổi CD ({filteredAttendance.length})
          </button>
        </div>

        {viewTab === "summary" && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#54665f]">Sắp xếp:</span>
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
              className="px-2.5 py-1.5 rounded-xl border border-[#d6ddd5] bg-white font-medium"
            >
              <option value="cd">Mã số CD tăng dần</option>
              <option value="penaltyDays">Ngày bị phạt nhiều nhất</option>
              <option value="penaltyCount">Số lần phạt nhiều nhất</option>
              <option value="leaveCount">Xin nghỉ nhiều nhất</option>
              <option value="shiftSwapCount">Xin đổi ca nhiều nhất</option>
              <option value="caddieChangeCount">Đổi CD phục vụ nhiều nhất</option>
              <option value="guestRequestedChangeCount">Bị khách đổi nhiều nhất</option>
            </select>
          </div>
        )}

        {viewTab === "attendance" && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { id: "all", label: "Tất cả" },
              {
                id: "leave",
                label: `Xin nghỉ (${stats.attendanceMarks.filter((m) => m.markType === "leave").length})`,
              },
              {
                id: "shift_swap",
                label: `Đổi ca (${stats.attendanceMarks.filter((m) => m.markType === "shift_swap").length})`,
              },
              {
                id: "caddie_change_guest",
                label: `Bị khách đổi (${stats.attendanceMarks.filter((m) => m.markType === "caddie_change_guest").length})`,
              },
              {
                id: "caddie_change_self",
                label: `Xin đổi CD (${stats.attendanceMarks.filter((m) => m.markType === "caddie_change_self").length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() =>
                  setAttendanceSubFilter(
                    f.id as
                      | "all"
                      | "leave"
                      | "shift_swap"
                      | "caddie_change_guest"
                      | "caddie_change_self"
                  )
                }
                className={cn(
                  "px-3 py-1.5 rounded-full font-semibold cursor-pointer border transition",
                  attendanceSubFilter === f.id
                    ? "bg-[#0f4c3a] text-white border-[#0f4c3a]"
                    : "bg-white text-[#54665f] border-[#e3e8e2]"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {viewTab === "summary" && (
        <OpsSummaryTab
          filteredSummary={filteredSummary}
          canWrite={canWrite}
          onOpenQuickModal={openQuickModal}
        />
      )}

      {viewTab === "penalties" && (
        <OpsPenaltiesTab
          filteredPenalties={filteredPenalties}
          statusCounts={penaltyStatusCounts}
          totalPenaltyDays={filteredPenaltiesTotalDays}
          loading={loadingPenalties || loading}
          canWrite={canWrite}
          scopeMode={penaltyScopeMode}
          onScopeModeChange={setPenaltyScopeMode}
          periodLabel={activePeriodLabel}
          searchQuery={search}
          onSearchQueryChange={setSearch}
          statusFilter={penaltyStatusFilter}
          onStatusFilterChange={setPenaltyStatusFilter}
          updatingStatusIds={updatingStatusIds}
          onUpdateStatus={(id, next) => void handleUpdatePenaltyStatus(id, next)}
          onSelectSupplement={(p) => {
            setSuppTarget(p);
            setSuppMode("days");
            setSuppDays("1");
            setSuppCustom("");
            setSuppReason("");
            setSuppError(null);
          }}
          onSelectVoid={(target) => {
            setVoidTarget(target);
            setVoidError(null);
          }}
          onOpenNewPenalty={() => openQuickModal("penalty")}
        />
      )}

      {viewTab === "attendance" && (
        <OpsAttendanceTab
          filteredAttendance={filteredAttendance}
          onSelectVoid={setVoidTarget}
        />
      )}

      <OpsModals
        quickOpen={quickOpen}
        onCloseQuick={() => {
          setQuickOpen(false);
          setQuickError(null);
        }}
        quickType={quickType}
        setQuickType={(t) => {
          setQuickType(t);
          setQuickError(null);
        }}
        caddieChangeCase={caddieChangeCase}
        setCaddieChangeCase={setCaddieChangeCase}
        quickCdSearch={quickCdSearch}
        setQuickCdSearch={setQuickCdSearch}
        selectedEmpId={selectedEmpId}
        setSelectedEmpId={(id) => {
          setSelectedEmpId(id);
          setQuickError(null);
        }}
        selectedEmp={selectedEmp}
        quickCdMatches={quickCdMatches}
        actionDate={actionDate}
        setActionDate={setActionDate}
        violationContent={violationContent}
        setViolationContent={(v) => {
          setViolationContent(v);
          setQuickError(null);
        }}
        penaltyMode={penaltyMode}
        setPenaltyMode={(m) => {
          setPenaltyMode(m);
          setQuickError(null);
        }}
        penaltyDays={penaltyDays}
        setPenaltyDays={(v) => {
          setPenaltyDays(v);
          setQuickError(null);
        }}
        customHandling={customHandling}
        setCustomHandling={(v) => {
          setCustomHandling(v);
          setQuickError(null);
        }}
        violationStatus={violationStatus}
        setViolationStatus={setViolationStatus}
        actionNote={actionNote}
        setActionNote={setActionNote}
        partnerSearch={partnerSearch}
        setPartnerSearch={setPartnerSearch}
        setPartnerEmpId={setPartnerEmpId}
        selectedPartner={selectedPartner}
        partnerMatches={partnerMatches}
        submitting={submitting}
        quickError={quickError}
        onSubmitQuick={handleQuickSubmit}
        suppTarget={suppTarget}
        onCloseSupp={() => {
          setSuppTarget(null);
          setSuppError(null);
        }}
        suppMode={suppMode}
        setSuppMode={setSuppMode}
        suppDays={suppDays}
        setSuppDays={setSuppDays}
        suppCustom={suppCustom}
        setSuppCustom={setSuppCustom}
        suppReason={suppReason}
        setSuppReason={setSuppReason}
        suppError={suppError}
        onSubmitSupp={handleConfirmSupplement}
        voidTarget={voidTarget}
        onCloseVoid={() => {
          setVoidTarget(null);
          setVoidReason("");
          setVoidError(null);
        }}
        voidReason={voidReason}
        setVoidReason={setVoidReason}
        voidError={voidError}
        onSubmitVoid={handleConfirmVoid}
      />
    </div>
  );
}
