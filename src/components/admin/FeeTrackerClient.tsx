"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  WifiOff,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { FeeExcelExportButton } from "@/components/admin/FeeExcelExportButton";
import { FeeGuestReportExportButton } from "@/components/admin/FeeGuestReportExportButton";
import { FeeEditModal } from "@/components/fees/FeeEditModal";
import {
  FEE_CATEGORY_META,
  FEE_HOLE_OPTIONS,
  SELF_SIGN_LOOKBACK_DAYS,
  SELF_VOID_WINDOW_MINUTES,
  addDaysIso,
  formatFeeNumber,
  getFeePeriodForDate,
  getRemainingSelfVoidMinutes,
  isBackdatedFeeSign,
  isBookingFeeCategory,
  isNightFeeCategory,
  isWithinSelfVoidWindow,
  resolveDefaultFeeSelectedDate,
  shiftFeePeriodKey,
} from "@/lib/fees/period";
import {
  detectFeeAnomalies,
  HIGH_DAILY_FEE_THRESHOLD,
} from "@/lib/fees/anomalies";
import {
  createClientRequestId,
  enqueueOfflineFeeItem,
  flushOfflineFeeQueue,
  readOfflineFeeQueue,
  type OfflineFeeItem,
} from "@/lib/offline/fee-queue";
import {
  compareIsoDesc,
  compareVietnamese,
  formatDateTimeVi,
  formatDateVi,
  getCdNameSearchRank,
  normalizeCdCode,
  sortCdCodeAsc,
} from "@/lib/utils";
import { FeeHolesSelector } from "@/components/fees/FeeHolesSelector";
import type {
  FeeCategory,
  FeeEntryView,
  FeeHoles,
  FeePeriodOverview,
  Team,
} from "@/types/domain";

export interface FeeCaddieOption {
  id: string;
  cdCode: string | null;
  employeeCode: string;
  fullName: string;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
}

interface Props {
  initialOverview: FeePeriodOverview;
  currentUserId: string;
  teams: Team[];
  caddies: FeeCaddieOption[];
  canSignAny: boolean;
  canSignSelf: boolean;
  canManagePeriods: boolean;
  canExport: boolean;
  canViewLeaderboard: boolean;
  isSecretary: boolean;
  selfEmployeeId: string | null;
  selfCdCode: string | null;
  selfFullName: string;
  todayIso: string;
  selfMinDate: string;
}

const CATEGORY_BADGE_CLASS: Record<FeeCategory, string> = {
  daily: "bg-[#e7f5ee] text-[#08634e] border-[#bfe3d1]",
  booking: "bg-[#eef2ff] text-[#3730a3] border-[#c7d2fe]",
  night: "bg-[#fff4d6] text-[#92400e] border-[#fde68a]",
  booking_night: "bg-purple-50 text-purple-900 border-purple-200",
};

export function FeeTrackerClient({
  initialOverview,
  currentUserId,
  teams,
  caddies,
  canSignAny,
  canSignSelf,
  canManagePeriods,
  canExport,
  canViewLeaderboard,
  isSecretary,
  selfEmployeeId,
  selfCdCode,
  selfFullName,
  todayIso,
  selfMinDate,
}: Props) {
  const [overview, setOverview] = useState<FeePeriodOverview>(initialOverview);
  const [periodCode, setPeriodCode] = useState<string>(initialOverview.periodCode);
  const [logCategoryFilter, setLogCategoryFilter] = useState<
    "all" | "booking" | "night"
  >("all");
  const [isBookingChecked, setIsBookingChecked] = useState<boolean>(false);
  const [isNightChecked, setIsNightChecked] = useState<boolean>(false);
  const activeCategory: FeeCategory =
    isBookingChecked && isNightChecked
      ? "booking_night"
      : isBookingChecked
        ? "booking"
        : isNightChecked
          ? "night"
          : "daily";
  const [subView, setSubView] = useState<"entries" | "summary" | "ranking">(
    "entries"
  );
  const [summaryDisplayMode, setSummaryDisplayMode] = useState<
    "compact" | "daily_matrix"
  >("compact");
  const [filterTeamId, setFilterTeamId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showVoided, setShowVoided] = useState(true);
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>(
    initialOverview.selectedDate ??
      resolveDefaultFeeSelectedDate(initialOverview, todayIso)
  );
  const [viewAllDays, setViewAllDays] = useState<boolean>(
    initialOverview.selectedDate === null
  );
  const [onlyAnomalies, setOnlyAnomalies] = useState<boolean>(false);
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  const [loadingDayEntries, setLoadingDayEntries] = useState(false);
  const [remoteBdcDuplicateCount, setRemoteBdcDuplicateCount] =
    useState<number>(0);

  // Quick-sign form state
  const [cdInput, setCdInput] = useState<string>("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    !canSignAny && selfEmployeeId ? selfEmployeeId : ""
  );
  const [flightCaddies, setFlightCaddies] = useState<FeeCaddieOption[]>([]);
  const [feeDate, setFeeDate] = useState<string>(todayIso);
  const [selectedHoles, setSelectedHoles] = useState<FeeHoles>(18);
  const [note, setNote] = useState<string>("");
  const [guestName, setGuestName] = useState<string>("");
  const [bdcLast4, setBdcLast4] = useState<string>("");
  const [cartNumber, setCartNumber] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  // Offline queue state
  const [offlineQueue, setOfflineQueue] = useState<OfflineFeeItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [syncingQueue, setSyncingQueue] = useState<boolean>(false);

  // Void & Edit modal state
  const [voidTarget, setVoidTarget] = useState<FeeEntryView | null>(null);
  const [voidReason, setVoidReason] = useState<string>("");
  const [voidSubmitting, setVoidSubmitting] = useState<boolean>(false);
  const [editTarget, setEditTarget] = useState<FeeEntryView | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const hasActiveSelfEditCandidate = useMemo(
    () =>
      !canSignAny &&
      nowMs !== null &&
      overview.entries.some(
        (e) =>
          !e.isVoided &&
          (e.canVoid || e.canEdit) &&
          isWithinSelfVoidWindow(e.createdAt, nowMs)
      ),
    [canSignAny, nowMs, overview.entries]
  );

  useEffect(() => {
    if (!hasActiveSelfEditCandidate) return undefined;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [hasActiveSelfEditCandidate]);

  // Lock/Unlock modal state
  const [lockModalAction, setLockModalAction] = useState<"lock" | "unlock" | null>(
    null
  );
  const [lockReason, setLockReason] = useState<string>("");
  const [lockSubmitting, setLockSubmitting] = useState<boolean>(false);

  const isLocked = overview.periodRecord.status === "locked";
  const canSignForm = (canSignAny || canSignSelf) && !isLocked;

  const fetchSeqRef = useRef(0);
  const dayFetchSeqRef = useRef(0);
  const periodCodeRef = useRef(periodCode);
  periodCodeRef.current = periodCode;
  const filterTeamIdRef = useRef(filterTeamId);
  filterTeamIdRef.current = filterTeamId;
  const selectedDateRef = useRef(selectedDateFilter);
  selectedDateRef.current = selectedDateFilter;
  const viewAllDaysRef = useRef(viewAllDays);
  viewAllDaysRef.current = viewAllDays;
  const submitLockRef = useRef(false);
  const voidLockRef = useRef(false);
  const lockActionLockRef = useRef(false);

  const fetchPeriodData = useCallback(
    async (
      targetPeriod: string,
      teamId?: string,
      targetSelectedDate?: string | "all"
    ) => {
      const seq = ++fetchSeqRef.current;
      dayFetchSeqRef.current += 1;
      setLoadingPeriod(true);
      try {
        const params = new URLSearchParams();
        params.set("periodCode", targetPeriod);
        if (teamId) params.set("teamId", teamId);
        if (targetSelectedDate === "all") {
          params.set("selectedDate", "all");
        } else if (targetSelectedDate) {
          params.set("selectedDate", targetSelectedDate);
        }
        const res = await fetch(`/api/fees?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (seq !== fetchSeqRef.current) return;
        if (!res.ok) {
          throw new Error(json.error || "Không thể tải bảng Ký fee");
        }
        const nextOverview = json.data as FeePeriodOverview;
        setOverview(nextOverview);
        setNowMs(Date.now());
        if (targetSelectedDate === "all") {
          setViewAllDays(true);
        } else if (nextOverview.selectedDate) {
          setSelectedDateFilter(nextOverview.selectedDate);
          setViewAllDays(false);
        }
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        setFeedback({
          type: "error",
          text:
            err instanceof Error ? err.message : "Không thể tải dữ liệu kỳ fee",
        });
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoadingPeriod(false);
        }
      }
    },
    []
  );

  const handleRefresh = useCallback(() => {
    void fetchPeriodData(
      periodCodeRef.current,
      filterTeamIdRef.current || undefined,
      viewAllDaysRef.current ? "all" : selectedDateRef.current
    );
  }, [fetchPeriodData]);

  const fetchSingleDayEntries = useCallback(
    async (targetPeriod: string, targetDate: string, teamId?: string) => {
      const seq = ++dayFetchSeqRef.current;
      setLoadingDayEntries(true);
      try {
        const params = new URLSearchParams();
        params.set("dayOnly", "1");
        params.set("periodCode", targetPeriod);
        params.set("feeDate", targetDate);
        if (teamId) params.set("teamId", teamId);
        const res = await fetch(`/api/fees?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (seq !== dayFetchSeqRef.current) return;
        if (!res.ok) {
          throw new Error(json.error || "Không thể tải danh sách fee của ngày");
        }
        const data = json.data as {
          periodCode: string;
          selectedDate: string;
          entries: FeeEntryView[];
        };
        if (data.periodCode !== periodCodeRef.current) return;
        setOverview((prev) => ({
          ...prev,
          selectedDate: data.selectedDate,
          entries: data.entries,
        }));
        setNowMs(Date.now());
      } catch (err) {
        if (seq !== dayFetchSeqRef.current) return;
        setFeedback({
          type: "error",
          text:
            err instanceof Error
              ? err.message
              : "Không thể tải chi tiết fee của ngày đã chọn",
        });
      } finally {
        if (seq === dayFetchSeqRef.current) {
          setLoadingDayEntries(false);
        }
      }
    },
    []
  );

  const handleSyncQueue = useCallback(async () => {
    setSyncingQueue(true);
    try {
      const result = await flushOfflineFeeQueue(fetch, currentUserId);
      setOfflineQueue(readOfflineFeeQueue(currentUserId));
      if (result.authRequired) {
        setFeedback({
          type: "error",
          text: "Phiên đăng nhập đã hết hạn. Các lượt ký ngoại tuyến vẫn được giữ an toàn — vui lòng đăng nhập lại để đồng bộ.",
        });
      } else if (result.synced > 0) {
        setFeedback({
          type: "success",
          text: `Đã đồng bộ thành công ${result.synced} lượt ký fee ngoại tuyến.`,
        });
        await fetchPeriodData(
          periodCodeRef.current,
          filterTeamIdRef.current || undefined,
          viewAllDaysRef.current ? "all" : selectedDateRef.current
        );
      } else if (result.failed > 0) {
        setFeedback({
          type: "error",
          text: `${result.failed} lượt ký ngoại tuyến không hợp lệ đã bị loại bỏ.`,
        });
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [currentUserId, fetchPeriodData]);

  useEffect(() => {
    setOfflineQueue(readOfflineFeeQueue(currentUserId));
    if (typeof window !== "undefined") {
      setIsOnline(window.navigator.onLine);
      const onOnline = () => {
        setIsOnline(true);
        void handleSyncQueue();
      };
      const onOffline = () => setIsOnline(false);
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);
      return () => {
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOffline);
      };
    }
    return undefined;
  }, [currentUserId, handleSyncQueue]);

  const handleSwitchPeriod = async (nextPeriodCode: string) => {
    setPeriodCode(nextPeriodCode);
    setOnlyAnomalies(false);
    setViewAllDays(false);
    const [y, m] = nextPeriodCode.split("-").map(Number);
    const startYear = m === 1 ? y - 1 : y;
    const startMonth = m === 1 ? 12 : m - 1;
    const nextStart = `${startYear}-${String(startMonth).padStart(2, "0")}-26`;
    const nextEnd = `${y}-${String(m).padStart(2, "0")}-25`;
    const nextDefaultDate = resolveDefaultFeeSelectedDate(
      { startDate: nextStart, endDate: nextEnd },
      todayIso
    );
    setSelectedDateFilter(nextDefaultDate);
    await fetchPeriodData(
      nextPeriodCode,
      filterTeamId || undefined,
      nextDefaultDate
    );
  };

  const handleTeamFilterChange = async (nextTeamId: string) => {
    setFilterTeamId(nextTeamId);
    setOnlyAnomalies(false);
    await fetchPeriodData(
      periodCode,
      nextTeamId || undefined,
      viewAllDays ? "all" : selectedDateFilter
    );
  };

  const handleSelectDate = async (dateIso: string) => {
    if (!dateIso) return;
    setSelectedDateFilter(dateIso);
    setViewAllDays(false);
    setOnlyAnomalies(false);
    if (dateIso >= overview.startDate && dateIso <= overview.endDate) {
      await fetchSingleDayEntries(
        periodCode,
        dateIso,
        filterTeamId || undefined
      );
    } else {
      const parts = dateIso.split("-").map(Number);
      const day = parts[2] ?? 1;
      const month = parts[1] ?? 1;
      const year = parts[0] ?? 2026;
      const targetYear = day >= 26 && month === 12 ? year + 1 : year;
      const targetMonth = day >= 26 ? (month === 12 ? 1 : month + 1) : month;
      const targetPeriod = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;
      setPeriodCode(targetPeriod);
      await fetchPeriodData(targetPeriod, filterTeamId || undefined, dateIso);
    }
  };

  const handleToggleViewAllDays = async () => {
    setOnlyAnomalies(false);
    if (viewAllDays) {
      const targetDate =
        selectedDateFilter ||
        resolveDefaultFeeSelectedDate(overview, todayIso);
      setSelectedDateFilter(targetDate);
      setViewAllDays(false);
      await fetchSingleDayEntries(
        periodCode,
        targetDate,
        filterTeamId || undefined
      );
    } else {
      setViewAllDays(true);
      await fetchPeriodData(periodCode, filterTeamId || undefined, "all");
    }
  };

  // Match CD code or name for Quick-Sign
  const matchedCaddie = useMemo(() => {
    if (!canSignAny) {
      return caddies.find((c) => c.id === selfEmployeeId) ?? null;
    }
    if (selectedEmployeeId) {
      return caddies.find((c) => c.id === selectedEmployeeId) ?? null;
    }
    const raw = cdInput.trim();
    if (!raw) return null;
    const norm = normalizeCdCode(raw);
    if (norm) {
      const exactCd = caddies.find((c) => c.cdCode === norm);
      if (exactCd) return exactCd;
    }
    return null;
  }, [canSignAny, caddies, cdInput, selectedEmployeeId, selfEmployeeId]);

  const cdSuggestions = useMemo(() => {
    if (!canSignAny) return [];
    const raw = cdInput.trim();
    if (!raw || matchedCaddie) return [];
    return caddies
      .map((c) => ({
        c,
        rank: getCdNameSearchRank({ cdCode: c.cdCode, fullName: c.fullName }, raw),
      }))
      .filter((x): x is { c: FeeCaddieOption; rank: number } => x.rank !== null)
      .sort((a, b) => a.rank - b.rank || sortCdCodeAsc(a.c.cdCode, b.c.cdCode))
      .slice(0, 6)
      .map(({ c }) => c);
  }, [canSignAny, caddies, cdInput, matchedCaddie]);

  const activeFilterStats = useMemo(() => {
    const label =
      logCategoryFilter === "all"
        ? "Tổng ngày"
        : logCategoryFilter === "booking"
          ? "Đánh dấu Booking"
          : "Đánh dấu Đèn đêm";
    const dayStats =
      !viewAllDays && selectedDateFilter
        ? overview.byDate?.[selectedDateFilter] ?? null
        : null;

    if (dayStats) {
      const count =
        logCategoryFilter === "all"
          ? dayStats.entryCount
          : logCategoryFilter === "booking"
            ? dayStats.bookingEntries
            : dayStats.nightEntries;
      const fee =
        logCategoryFilter === "all"
          ? dayStats.dailyFee
          : logCategoryFilter === "booking"
            ? dayStats.bookingFee
            : dayStats.nightFee;
      const activeDayEntries = overview.entries.filter((e) => {
        if (e.isVoided || e.feeDate !== selectedDateFilter) return false;
        if (logCategoryFilter === "booking") {
          return isBookingFeeCategory(e.feeCategory);
        }
        if (logCategoryFilter === "night") {
          return isNightFeeCategory(e.feeCategory);
        }
        return true;
      });
      const holes =
        logCategoryFilter === "all"
          ? dayStats.totalHoles
          : activeDayEntries.reduce((acc, e) => acc + e.holes, 0);
      const caddieCount =
        logCategoryFilter === "all"
          ? dayStats.caddieCount
          : new Set(activeDayEntries.map((e) => e.employeeId)).size;
      return {
        isDayScoped: true,
        scopeTitle: `Ngày ${formatDateVi(selectedDateFilter)}`,
        caddieCount,
        count,
        holes,
        fee,
        label,
      };
    }

    const count =
      logCategoryFilter === "all"
        ? overview.totals.dailyEntries
        : logCategoryFilter === "booking"
          ? overview.totals.bookingEntries
          : overview.totals.nightEntries;
    const fee =
      logCategoryFilter === "all"
        ? overview.totals.dailyFee
        : logCategoryFilter === "booking"
          ? overview.totals.bookingFee
          : overview.totals.nightFee;
    const activePeriodCaddies = overview.byCaddie.filter((row) => {
      if (logCategoryFilter === "booking") return row.bookingTotal > 0;
      if (logCategoryFilter === "night") return row.nightTotal > 0;
      return row.dailyTotal > 0;
    }).length;
    const holes =
      logCategoryFilter === "all"
        ? overview.totals.totalHoles
        : overview.entries
            .filter((e) => {
              if (e.isVoided) return false;
              if (logCategoryFilter === "booking") {
                return isBookingFeeCategory(e.feeCategory);
              }
              return isNightFeeCategory(e.feeCategory);
            })
            .reduce((acc, e) => acc + e.holes, 0);
    return {
      isDayScoped: false,
      scopeTitle: `Toàn kỳ ${overview.periodLabel}`,
      caddieCount: activePeriodCaddies,
      count,
      holes,
      fee,
      label,
    };
  }, [logCategoryFilter, overview, selectedDateFilter, viewAllDays]);

  const anomalyReport = useMemo(
    () => detectFeeAnomalies(overview.entries),
    [overview.entries]
  );

  const yesterdayIso = useMemo(() => addDaysIso(todayIso, -1), [todayIso]);

  const dailyReconciliation = useMemo(() => {
    if (viewAllDays || !selectedDateFilter) return null;
    const dayStats = overview.byDate?.[selectedDateFilter];
    if (!dayStats) {
      return {
        dateIso: selectedDateFilter,
        caddieCount: 0,
        entryCount: 0,
        totalFee: 0,
        bookingFee: 0,
        nightFee: 0,
      };
    }
    return {
      dateIso: selectedDateFilter,
      caddieCount: activeFilterStats.caddieCount,
      entryCount: activeFilterStats.count,
      totalFee: activeFilterStats.fee,
      bookingFee: dayStats.bookingFee,
      nightFee: dayStats.nightFee,
    };
  }, [activeFilterStats, overview.byDate, selectedDateFilter, viewAllDays]);

  const filteredEntries = useMemo(() => {
    const trimmed = searchQuery.trim();
    const matched: Array<{ e: FeeEntryView; rank: number }> = [];
    for (const e of overview.entries) {
      if (onlyAnomalies && !anomalyReport.byEntryId[e.id]) continue;
      if (!showVoided && e.isVoided) continue;
      if (!viewAllDays && selectedDateFilter && e.feeDate !== selectedDateFilter) {
        continue;
      }
      if (
        logCategoryFilter === "booking" &&
        !isBookingFeeCategory(e.feeCategory)
      ) {
        continue;
      }
      if (
        logCategoryFilter === "night" &&
        !isNightFeeCategory(e.feeCategory)
      ) {
        continue;
      }
      const rank = trimmed
        ? getCdNameSearchRank(
            { cdCode: e.employeeCdCode, fullName: e.employeeName },
            trimmed
          )
        : 0;
      if (rank === null) continue;
      matched.push({ e, rank });
    }
    if (trimmed) {
      matched.sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank;
        if (a.e.feeDate !== b.e.feeDate) {
          return b.e.feeDate > a.e.feeDate ? 1 : -1;
        }
        return compareIsoDesc(a.e.createdAt, b.e.createdAt);
      });
    }
    return matched.map(({ e }) => e);
  }, [
    anomalyReport.byEntryId,
    logCategoryFilter,
    onlyAnomalies,
    overview.entries,
    searchQuery,
    selectedDateFilter,
    showVoided,
    viewAllDays,
  ]);

  const filteredSummary = useMemo(() => {
    const trimmed = searchQuery.trim();
    const matched: Array<{ row: FeePeriodOverview["byCaddie"][number]; rank: number }> = [];
    for (const row of overview.byCaddie) {
      const rank = trimmed
        ? getCdNameSearchRank(
            { cdCode: row.cdCode, fullName: row.fullName },
            trimmed
          )
        : 0;
      if (rank === null) continue;
      matched.push({ row, rank });
    }
    if (trimmed) {
      matched.sort(
        (a, b) => a.rank - b.rank || sortCdCodeAsc(a.row.cdCode, b.row.cdCode)
      );
    }
    return matched.map(({ row }) => row);
  }, [overview.byCaddie, searchQuery]);

  const rankedSummary = useMemo(() => {
    const sorted = [...overview.byCaddie].sort((a, b) => {
      if (b.dailyTotal !== a.dailyTotal) return b.dailyTotal - a.dailyTotal;
      if (b.totalHoles !== a.totalHoles) return b.totalHoles - a.totalHoles;
      if (b.entryCount !== a.entryCount) return b.entryCount - a.entryCount;
      const cdDiff = sortCdCodeAsc(a.cdCode, b.cdCode);
      if (cdDiff !== 0) return cdDiff;
      return compareVietnamese(a.fullName, b.fullName);
    });
    let prevFee: number | null = null;
    let currentRank = 0;
    return sorted.map((row, idx) => {
      if (prevFee === null || row.dailyTotal !== prevFee) {
        currentRank = idx + 1;
        prevFee = row.dailyTotal;
      }
      return {
        row,
        positionRank: currentRank,
      };
    });
  }, [overview.byCaddie]);

  const rankingStats = useMemo(() => {
    const count = rankedSummary.length;
    const maxFee = rankedSummary[0]?.row.dailyTotal ?? 0;
    const activeCount = rankedSummary.filter((r) => r.row.dailyTotal > 0).length;
    const sumFee = rankedSummary.reduce((acc, r) => acc + r.row.dailyTotal, 0);
    const avgFee = count > 0 ? Math.round((sumFee / count) * 100) / 100 : 0;
    return { count, maxFee, activeCount, avgFee };
  }, [rankedSummary]);

  const filteredRanking = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return rankedSummary;
    return rankedSummary
      .map((item) => ({
        item,
        searchRank: getCdNameSearchRank(
          { cdCode: item.row.cdCode, fullName: item.row.fullName },
          trimmed
        ),
      }))
      .filter(
        (
          x
        ): x is {
          item: (typeof rankedSummary)[number];
          searchRank: number;
        } => x.searchRank !== null
      )
      .sort(
        (a, b) =>
          a.searchRank - b.searchRank ||
          a.item.positionRank - b.item.positionRank
      )
      .map(({ item }) => item);
  }, [rankedSummary, searchQuery]);

  const selectedHoleOption =
    FEE_HOLE_OPTIONS.find((o) => o.holes === selectedHoles) ?? FEE_HOLE_OPTIONS[1];

  const MAX_FLIGHT_CADDIES = 12;

  const addFlightCaddie = useCallback(
    (caddie: FeeCaddieOption) => {
      if (flightCaddies.some((x) => x.id === caddie.id)) {
        setCdInput("");
        setSelectedEmployeeId("");
        return;
      }
      if (flightCaddies.length >= MAX_FLIGHT_CADDIES) {
        setFeedback({
          type: "error",
          text: `Chỉ chọn tối đa ${MAX_FLIGHT_CADDIES} CD cho mỗi lượt ký hàng loạt.`,
        });
        return;
      }
      setFlightCaddies((prev) => [...prev, caddie]);
      setCdInput("");
      setSelectedEmployeeId("");
    },
    [flightCaddies]
  );

  const removeFlightCaddie = useCallback((id: string) => {
    setFlightCaddies((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const resolvedTargetCaddies = useMemo(() => {
    if (!canSignAny) {
      return matchedCaddie ? [matchedCaddie] : [];
    }
    const targets = [...flightCaddies];
    if (
      matchedCaddie &&
      !targets.some((x) => x.id === matchedCaddie.id) &&
      targets.length < MAX_FLIGHT_CADDIES
    ) {
      targets.push(matchedCaddie);
    }
    return targets;
  }, [canSignAny, flightCaddies, matchedCaddie]);

  // Kiểm tra trùng BDC xuyên toàn sân theo đúng feeDate (kể cả khi feeDate khác ngày đang xem)
  useEffect(() => {
    const bdc = bdcLast4.trim();
    if (!bdc || !/^\d{1,4}$/.test(bdc) || !feeDate || !isOnline) {
      setRemoteBdcDuplicateCount(0);
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          checkBdc: bdc,
          feeDate,
        });
        const res = await fetch(`/api/fees?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: { duplicateCount?: number };
        };
        setRemoteBdcDuplicateCount(json.data?.duplicateCount ?? 0);
      } catch {
        // Ignore aborted or offline check
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [bdcLast4, feeDate, isOnline]);

  // Cảnh báo tức thời trên form ký: trùng số BDC cùng ngày & tổng >= 3 fee/ngày
  const formDuplicateBdcMatches = useMemo(() => {
    const bdc = bdcLast4.trim();
    if (!bdc) return [];
    const fromServer = overview.entries
      .filter(
        (e) =>
          !e.isVoided &&
          e.feeDate === feeDate &&
          (e.bdcLast4 ?? "").trim() === bdc
      )
      .map(
        (e) =>
          `CD ${e.employeeCdCode ?? e.employeeCode} · ${e.employeeName} (${e.holes} hố)`
      );
    const fromOffline = offlineQueue
      .filter(
        (item) =>
          item.payload.feeDate === feeDate &&
          (item.payload.bdcLast4 ?? "").trim() === bdc
      )
      .map((item) => `${item.employeeLabel} (đang chờ mạng)`);
    return [...fromServer, ...fromOffline];
  }, [bdcLast4, feeDate, offlineQueue, overview.entries]);

  const formHighDailyFeeTargets = useMemo(() => {
    const warnings: Array<{ label: string; projectedFee: number; projectedHoles: number }> = [];
    const targetList =
      resolvedTargetCaddies.length > 0
        ? resolvedTargetCaddies
        : !canSignAny && selfEmployeeId
          ? [
              {
                id: selfEmployeeId,
                cdCode: selfCdCode,
                employeeCode: selfCdCode ?? "",
                fullName: selfFullName,
                teamId: null,
                teamCode: null,
                teamName: null,
              },
            ]
          : [];

    for (const target of targetList) {
      const caddieSummary = overview.byCaddie.find(
        (r) => r.employeeId === target.id
      );
      const existingServerFee = caddieSummary?.dailyByDate[feeDate] ?? 0;
      const existingOffline = offlineQueue.filter(
        (item) =>
          item.payload.employeeId === target.id &&
          item.payload.feeDate === feeDate
      );
      const existingFee =
        existingServerFee +
        existingOffline.reduce((sum, item) => sum + item.payload.holes / 18, 0);
      const existingHoles =
        Math.round(existingServerFee * 18) +
        existingOffline.reduce((sum, item) => sum + item.payload.holes, 0);
      const projectedFee =
        Math.round((existingFee + selectedHoleOption.feeValue) * 100) / 100;
      const projectedHoles = existingHoles + selectedHoleOption.holes;
      if (projectedFee >= HIGH_DAILY_FEE_THRESHOLD) {
        warnings.push({
          label: `CD ${target.cdCode ?? target.employeeCode} · ${target.fullName}`,
          projectedFee,
          projectedHoles,
        });
      }
    }
    return warnings;
  }, [
    canSignAny,
    feeDate,
    offlineQueue,
    overview.byCaddie,
    resolvedTargetCaddies,
    selectedHoleOption.feeValue,
    selectedHoleOption.holes,
    selfCdCode,
    selfEmployeeId,
    selfFullName,
  ]);

  const handleSignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setFeedback(null);

    const targets: Array<FeeCaddieOption | null> = canSignAny
      ? resolvedTargetCaddies
      : [matchedCaddie];

    if (canSignAny && targets.length === 0) {
      setFeedback({
        type: "error",
        text: "Vui lòng nhập đúng Mã số CD hoặc chọn ít nhất 1 nhân sự từ gợi ý.",
      });
      return;
    }

    submitLockRef.current = true;

    const signedCategoryDesc =
      activeCategory === "daily"
        ? "Fee thường"
        : `1 lượt fee (Đánh dấu: ${FEE_CATEGORY_META[activeCategory].shortLabel})`;

    // Single caddie self-sign fallback or online/offline batch sign
    const isOffline =
      typeof window !== "undefined" && !window.navigator.onLine;
    if (isOffline) {
      let nextQueue = offlineQueue;
      for (const targetEmployee of targets) {
        const clientRequestId = createClientRequestId();
        const payload = {
          employeeId: targetEmployee?.id ?? selfEmployeeId ?? undefined,
          cdCode:
            targetEmployee?.cdCode ??
            (canSignAny ? cdInput.trim() : selfCdCode ?? undefined),
          feeDate,
          feeCategory: activeCategory,
          holes: selectedHoles,
          note: note.trim() || null,
          guestName: guestName.trim() || null,
          bdcLast4: bdcLast4.trim() || null,
          cartNumber: cartNumber.trim() || null,
          clientRequestId,
        };
        const employeeLabel = targetEmployee
          ? `CD ${targetEmployee.cdCode ?? targetEmployee.employeeCode} · ${targetEmployee.fullName}`
          : `CD ${selfCdCode ?? ""} · ${selfFullName}`;
        nextQueue = enqueueOfflineFeeItem(
          {
            clientRequestId,
            employeeLabel,
            createdAt: new Date().toISOString(),
            payload,
          },
          currentUserId
        );
      }
      setOfflineQueue(nextQueue);
      setNote("");
      setGuestName("");
      setBdcLast4("");
      setCartNumber("");
      if (canSignAny) {
        setCdInput("");
        setSelectedEmployeeId("");
        setFlightCaddies([]);
      }
      setFeedback({
        type: "info",
        text: `Đang ngoại tuyến: đã lưu tạm ${targets.length} lượt ký ${selectedHoleOption.label} (${selectedHoleOption.shortFee} fee). Hệ thống sẽ tự đồng bộ khi có mạng.`,
      });
      submitLockRef.current = false;
      return;
    }

    setSubmitting(true);
    let successCount = 0;
    let queuedCount = 0;
    const failedCaddies: FeeCaddieOption[] = [];
    const failedLabels: string[] = [];
    const serverWarnings: string[] = [];
    let lastErrorMessage = "";

    let networkDropped = false;
    try {
      for (const targetEmployee of targets) {
        const clientRequestId = createClientRequestId();
        const payload = {
          employeeId: targetEmployee?.id ?? selfEmployeeId ?? undefined,
          cdCode:
            targetEmployee?.cdCode ??
            (canSignAny ? cdInput.trim() : selfCdCode ?? undefined),
          feeDate,
          feeCategory: activeCategory,
          holes: selectedHoles,
          note: note.trim() || null,
          guestName: guestName.trim() || null,
          bdcLast4: bdcLast4.trim() || null,
          cartNumber: cartNumber.trim() || null,
          clientRequestId,
        };
        const employeeLabel = targetEmployee
          ? `CD ${targetEmployee.cdCode ?? targetEmployee.employeeCode} · ${targetEmployee.fullName}`
          : `CD ${selfCdCode ?? ""} · ${selfFullName}`;

        if (networkDropped) {
          const next = enqueueOfflineFeeItem(
            {
              clientRequestId,
              employeeLabel,
              createdAt: new Date().toISOString(),
              payload,
            },
            currentUserId
          );
          setOfflineQueue(next);
          queuedCount += 1;
          continue;
        }

        try {
          const res = await fetch("/api/fees", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (res.status >= 500) {
            networkDropped = true;
            const next = enqueueOfflineFeeItem(
              {
                clientRequestId,
                employeeLabel,
                createdAt: new Date().toISOString(),
                payload,
              },
              currentUserId
            );
            setOfflineQueue(next);
            queuedCount += 1;
            continue;
          }
          const json = (await res.json().catch(() => ({}))) as {
            error?: string;
            warnings?: string[];
          };
          if (!res.ok) {
            throw new Error(json.error || "Không thể ghi nhận ký fee");
          }
          if (Array.isArray(json.warnings)) {
            for (const w of json.warnings) {
              if (!serverWarnings.includes(w)) serverWarnings.push(w);
            }
          }
          successCount += 1;
        } catch (err) {
          if (err instanceof TypeError) {
            networkDropped = true;
            const next = enqueueOfflineFeeItem(
              {
                clientRequestId,
                employeeLabel,
                createdAt: new Date().toISOString(),
                payload,
              },
              currentUserId
            );
            setOfflineQueue(next);
            queuedCount += 1;
          } else {
            if (targetEmployee) failedCaddies.push(targetEmployee);
            failedLabels.push(employeeLabel);
            lastErrorMessage =
              err instanceof Error ? err.message : "Không thể ghi nhận ký fee";
          }
        }
      }

      if (canSignAny) {
        setCdInput("");
        setSelectedEmployeeId("");
        setFlightCaddies(failedCaddies);
      }
      if (failedCaddies.length === 0) {
        setNote("");
        setGuestName("");
        setBdcLast4("");
        setCartNumber("");
        setIsBookingChecked(false);
        setIsNightChecked(false);
      }

      if (successCount > 0) {
        await fetchPeriodData(
          periodCode,
          filterTeamId || undefined,
          viewAllDays ? "all" : selectedDateFilter
        );
      }

      if (targets.length === 1 && successCount === 1) {
        const single = targets[0];
        const employeeLabel = single
          ? `CD ${single.cdCode ?? single.employeeCode} · ${single.fullName}`
          : `CD ${selfCdCode ?? ""} · ${selfFullName}`;
        setFeedback({
          type: serverWarnings.length > 0 ? "info" : "success",
          text:
            serverWarnings.length > 0
              ? `Đã ký ${signedCategoryDesc} · ${selectedHoleOption.label} (${selectedHoleOption.shortFee} fee) cho ${employeeLabel}. ${serverWarnings.join(" ")}`
              : `Đã ký ${signedCategoryDesc} · ${selectedHoleOption.label} (${selectedHoleOption.shortFee} fee) cho ${employeeLabel}.`,
        });
      } else if (failedLabels.length > 0) {
        setFeedback({
          type: successCount > 0 ? "info" : "error",
          text: `Đã ký thành công ${successCount}/${targets.length} CD${queuedCount > 0 ? `, lưu offline ${queuedCount} CD` : ""}. Chưa ký được ${failedLabels.join(", ")}: ${lastErrorMessage}${serverWarnings.length > 0 ? ` ${serverWarnings.join(" ")}` : ""}`,
        });
      } else if (queuedCount > 0) {
        setFeedback({
          type: "info",
          text: `Đã ký ${successCount}/${targets.length} CD; mất mạng nên đã lưu offline ${queuedCount} CD vào hàng đợi.`,
        });
      } else {
        setFeedback({
          type: serverWarnings.length > 0 ? "info" : "success",
          text: `Đã ký thành công ${successCount}/${targets.length} CD · ${signedCategoryDesc} · ${selectedHoleOption.label} (${selectedHoleOption.shortFee} fee).${serverWarnings.length > 0 ? ` ${serverWarnings.join(" ")}` : ""}`,
        });
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || voidLockRef.current || voidSubmitting) return;
    voidLockRef.current = true;
    setVoidSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/fees/void", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryId: voidTarget.id,
          reason: voidReason.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Không thể hủy lượt ký fee");
      }
      setVoidTarget(null);
      setVoidReason("");
      setFeedback({
        type: "success",
        text: "Đã hủy lượt ký fee và lưu vết vào Nhật ký kiểm toán.",
      });
      await fetchPeriodData(
        periodCodeRef.current,
        filterTeamIdRef.current || undefined,
        viewAllDaysRef.current ? "all" : selectedDateRef.current
      );
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể hủy lượt ký fee",
      });
    } finally {
      voidLockRef.current = false;
      setVoidSubmitting(false);
    }
  };

  const handleConfirmLockAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockModalAction || lockActionLockRef.current || lockSubmitting) return;
    lockActionLockRef.current = true;
    setLockSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/fees/period-lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodCode: overview.periodCode,
          status: lockModalAction === "lock" ? "locked" : "open",
          reason: lockReason.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Không thể cập nhật trạng thái kỳ chốt");
      }
      setLockModalAction(null);
      setLockReason("");
      setFeedback({
        type: "success",
        text:
          lockModalAction === "lock"
            ? `Đã khóa chốt kỳ fee ${overview.periodLabel}.`
            : `Đã mở khóa lại kỳ fee ${overview.periodLabel}.`,
      });
      await fetchPeriodData(
        periodCodeRef.current,
        filterTeamIdRef.current || undefined,
        viewAllDaysRef.current ? "all" : selectedDateRef.current
      );
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể cập nhật trạng thái kỳ chốt",
      });
    } finally {
      lockActionLockRef.current = false;
      setLockSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Offline / Queue Banner */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            {!isOnline ? (
              <WifiOff className="w-4 h-4 shrink-0 text-amber-700" />
            ) : (
              <CloudOff className="w-4 h-4 shrink-0 text-amber-700" />
            )}
            <span>
              {!isOnline
                ? "Đang ở chế độ ngoại tuyến. Lượt ký fee sẽ được lưu tạm trên máy."
                : `Có ${offlineQueue.length} lượt ký fee đang chờ đồng bộ lên máy chủ.`}
            </span>
          </div>
          {isOnline && offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={handleSyncQueue}
              disabled={syncingQueue}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 text-white font-semibold hover:bg-amber-800 disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingQueue ? "animate-spin" : ""}`}
              />
              Đồng bộ ngay ({offlineQueue.length})
            </button>
          )}
        </div>
      )}

      {/* TOP BAR: Period switcher + Lock status + Export Excel */}
      <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap w-full sm:w-auto min-w-0">
              <button
                type="button"
                onClick={() => handleSwitchPeriod(shiftFeePeriodKey(periodCode, -1))}
                disabled={loadingPeriod}
                className="w-9 h-9 shrink-0 rounded-xl border border-[#cfe5d8] bg-[#f7fbf8] text-[#15342d] hover:bg-[#eaf4ee] flex items-center justify-center disabled:opacity-50 cursor-pointer"
                aria-label="Kỳ trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="min-w-0 flex-1 sm:flex-initial px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-[#f0f7f2] border border-[#cfe5d8]">
                <div className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-2 flex-wrap">
                  <span className="text-xs sm:text-sm font-bold text-[#15342d] whitespace-nowrap">
                    Kỳ {overview.periodLabel}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${
                      isLocked
                        ? "bg-rose-100 text-rose-800"
                        : "bg-[#e3f5ea] text-[#08634e]"
                    }`}
                  >
                    {isLocked ? (
                      <>
                        <Lock className="w-3 h-3" /> Đã khóa chốt
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Đang mở
                      </>
                    )}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-[#536d64] mt-0.5 truncate">
                  {overview.rangeLabel}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleSwitchPeriod(shiftFeePeriodKey(periodCode, 1))}
                disabled={loadingPeriod}
                className="w-9 h-9 shrink-0 rounded-xl border border-[#cfe5d8] bg-[#f7fbf8] text-[#15342d] hover:bg-[#eaf4ee] flex items-center justify-center disabled:opacity-50 cursor-pointer"
                aria-label="Kỳ kế tiếp"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {periodCode !== initialOverview.periodCode && (
              <button
                type="button"
                onClick={() => handleSwitchPeriod(initialOverview.periodCode)}
                className="text-xs font-semibold text-[#08634e] px-2.5 py-1.5 rounded-lg hover:bg-[#f0f7f2] cursor-pointer"
              >
                Về kỳ hiện tại
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loadingPeriod}
              title="Làm mới dữ liệu bảng Ký fee"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border border-[#cfe5d8] bg-[#f7fbf8] text-[#15342d] hover:bg-[#eaf4ee] disabled:opacity-60 transition cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingPeriod ? "animate-spin" : ""}`}
              />
              {loadingPeriod ? "Đang tải..." : "Làm mới"}
            </button>

            {canExport && (
              <>
                <FeeExcelExportButton
                  periodCode={overview.periodCode}
                  teamId={filterTeamId || undefined}
                  label="Xuất Excel 3 bảng"
                  onStatusChange={setFeedback}
                />
                <FeeGuestReportExportButton
                  todayIso={todayIso}
                  periodStartDate={overview.startDate}
                  periodEndDate={overview.endDate}
                  periodLabel={overview.periodLabel}
                  teamId={filterTeamId || undefined}
                  onStatusChange={setFeedback}
                />
              </>
            )}

            {canManagePeriods && (
              <button
                type="button"
                onClick={() => {
                  setLockReason("");
                  setLockModalAction(isLocked ? "unlock" : "lock");
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition ${
                  isLocked
                    ? "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
                    : "bg-white text-rose-800 border-rose-200 hover:bg-rose-50"
                }`}
              >
                {isLocked ? (
                  <>
                    <LockOpen className="w-4 h-4" /> Mở khóa kỳ
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" /> Khóa chốt kỳ
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {isLocked && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
            <div>
              <strong>Kỳ fee {overview.periodLabel} đã được khóa chốt</strong>
              {overview.periodRecord.lockedByName && (
                <span>
                  {" "}
                  bởi {overview.periodRecord.lockedByName} lúc{" "}
                  {formatDateTimeVi(overview.periodRecord.lockedAt)}
                </span>
              )}
              . Không thể ký bổ sung hoặc hủy lượt ký trong kỳ này.
            </div>
          </div>
        )}

        {/* Tổng hợp kỳ: Tổng Fee hàng ngày + Trong đó Booking / Đèn đêm (chọn để lọc bảng) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {/* Tổng Fee hàng ngày (tất cả lượt) */}
          <button
            type="button"
            onClick={() => setLogCategoryFilter("all")}
            className={`min-h-[72px] rounded-2xl border-2 px-4 py-3 text-left transition flex items-center justify-between gap-3 cursor-pointer ${
              logCategoryFilter === "all"
                ? "bg-[#08634e] text-white border-[#08634e] shadow-xs"
                : "bg-[#edf8f2] text-[#15342d] border-[#08634e]/30 hover:border-[#08634e]"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-extrabold leading-tight">
                  Tổng Fee hàng ngày
                </p>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    logCategoryFilter === "all"
                      ? "bg-white/20 text-[#f6e2b3]"
                      : "bg-[#08634e]/10 text-[#08634e]"
                  }`}
                >
                  Tất cả lượt
                </span>
              </div>
              <p
                className={`text-xs font-mono mt-1.5 ${
                  logCategoryFilter === "all"
                    ? "text-[#e7cf96] font-bold"
                    : "text-[#31594c] font-semibold"
                }`}
              >
                {formatFeeNumber(overview.totals.dailyFee)} fee ·{" "}
                {overview.totals.dailyEntries} lượt
              </p>
            </div>
          </button>

          {/* Trong đó: Đánh dấu Booking */}
          <button
            type="button"
            onClick={() =>
              setLogCategoryFilter((prev) =>
                prev === "booking" ? "all" : "booking"
              )
            }
            className={`min-h-[72px] rounded-2xl border-2 px-4 py-3 text-left transition flex items-center justify-between gap-3 cursor-pointer ${
              logCategoryFilter === "booking"
                ? "bg-[#eef2ff] text-[#1e1b4b] border-indigo-600 ring-2 ring-indigo-500/20 shadow-xs"
                : "bg-white text-[#15342d] border-[#cfe5d8] hover:border-indigo-400 hover:bg-[#f6f8ff]"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-extrabold leading-tight">
                  Trong đó: Booking
                </p>
                {logCategoryFilter === "booking" && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                    Đang lọc
                  </span>
                )}
              </div>
              <p
                className={`text-xs font-mono mt-1.5 ${
                  logCategoryFilter === "booking"
                    ? "text-indigo-800 font-bold"
                    : "text-[#536d64]"
                }`}
              >
                {formatFeeNumber(overview.totals.bookingFee)} fee ·{" "}
                {overview.totals.bookingEntries} lượt
              </p>
            </div>
          </button>

          {/* Trong đó: Đánh dấu Đèn đêm */}
          <button
            type="button"
            onClick={() =>
              setLogCategoryFilter((prev) =>
                prev === "night" ? "all" : "night"
              )
            }
            className={`min-h-[72px] rounded-2xl border-2 px-4 py-3 text-left transition flex items-center justify-between gap-3 cursor-pointer ${
              logCategoryFilter === "night"
                ? "bg-[#fff8e6] text-[#78350f] border-amber-500 ring-2 ring-amber-500/25 shadow-xs"
                : "bg-white text-[#15342d] border-[#cfe5d8] hover:border-amber-400 hover:bg-[#fffcf2]"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-extrabold leading-tight">
                  Trong đó: Đèn đêm
                </p>
                {logCategoryFilter === "night" && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-600 text-white">
                    Đang lọc
                  </span>
                )}
              </div>
              <p
                className={`text-xs font-mono mt-1.5 ${
                  logCategoryFilter === "night"
                    ? "text-amber-900 font-bold"
                    : "text-[#536d64]"
                }`}
              >
                {formatFeeNumber(overview.totals.nightFee)} fee ·{" "}
                {overview.totals.nightEntries} lượt
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* THỐNG KÊ THEO NGÀY ĐANG XEM + THANH LỊCH CỘT NGÀY 26 → 25 */}
      <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#08634e] shrink-0" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#15342d]">
                Thống kê &amp; Chọn ngày xem Fee ({activeFilterStats.scopeTitle})
              </h2>
              <p className="text-[11px] text-[#536d64]">
                Mặc định chỉ tải &amp; hiển thị lượt ký của 1 ngày (qua ngày mới tự ẩn ngày cũ). Bấm vào bất kỳ ngày nào trong kỳ 26 → 25 để xem chi tiết ngày đó.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              disabled={loadingDayEntries || loadingPeriod}
              onClick={() => void handleSelectDate(todayIso)}
              className={`px-3 py-1.5 rounded-full font-semibold border cursor-pointer transition disabled:opacity-50 ${
                !viewAllDays && selectedDateFilter === todayIso
                  ? "bg-[#08634e] text-white border-[#08634e]"
                  : "bg-white border-[#cfe5d8] text-[#31594c] hover:bg-[#f0f7f2]"
              }`}
            >
              Hôm nay
            </button>
            <button
              type="button"
              disabled={loadingDayEntries || loadingPeriod}
              onClick={() => void handleSelectDate(yesterdayIso)}
              className={`px-3 py-1.5 rounded-full font-semibold border cursor-pointer transition disabled:opacity-50 ${
                !viewAllDays && selectedDateFilter === yesterdayIso
                  ? "bg-[#08634e] text-white border-[#08634e]"
                  : "bg-white border-[#cfe5d8] text-[#31594c] hover:bg-[#f0f7f2]"
              }`}
            >
              Hôm qua
            </button>
            <input
              type="date"
              value={viewAllDays ? "" : selectedDateFilter}
              min={overview.startDate}
              max={overview.endDate}
              onChange={(e) => {
                if (e.target.value) void handleSelectDate(e.target.value);
              }}
              aria-label="Chọn ngày xem fee trong kỳ"
              className="h-8 px-2.5 rounded-full border border-[#cfe5d8] bg-[#f8fbf9] text-xs font-mono text-[#15342d]"
            />
            <button
              type="button"
              disabled={loadingDayEntries || loadingPeriod}
              onClick={() => void handleToggleViewAllDays()}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-semibold border cursor-pointer transition disabled:opacity-50 ${
                viewAllDays
                  ? "bg-amber-600 text-white border-amber-600"
                  : "bg-[#f8fbf9] border-[#cfe5d8] text-[#31594c] hover:bg-[#edf8f2]"
              }`}
              title="Tải gộp tất cả các ngày trong kỳ (nặng hơn khi cuối kỳ)"
            >
              <Layers className="w-3.5 h-3.5" />
              {viewAllDays ? "Đang xem gộp cả kỳ" : "Xem gộp cả kỳ"}
            </button>
          </div>
        </div>

        {/* Dải cột ngày 26 → 25 giống cột dọc file Excel 3 bảng */}
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-stretch gap-1.5 min-w-full">
            {overview.dates.map((d) => {
              const daySum = overview.byDate?.[d.iso];
              const dayVal =
                logCategoryFilter === "booking"
                  ? daySum?.bookingFee ?? 0
                  : logCategoryFilter === "night"
                    ? daySum?.nightFee ?? 0
                    : daySum?.dailyFee ?? 0;
              const dayCaddies = daySum?.caddieCount ?? 0;
              const isSelected = !viewAllDays && selectedDateFilter === d.iso;
              const isToday = d.iso === todayIso;
              const hasValue = dayVal > 0;
              return (
                <button
                  key={d.iso}
                  type="button"
                  disabled={loadingDayEntries || loadingPeriod}
                  onClick={() => void handleSelectDate(d.iso)}
                  title={`Fee ngày ${formatDateVi(d.iso)}: ${formatFeeNumber(dayVal)} fee (${dayCaddies} CD)`}
                  className={`min-w-[54px] flex-1 rounded-xl border px-1.5 py-2 text-center transition cursor-pointer flex flex-col items-center justify-between gap-1 ${
                    isSelected
                      ? "bg-[#08634e] text-white border-[#08634e] shadow-xs ring-2 ring-[#08634e]/25"
                      : isToday
                        ? "bg-[#edf8f2] text-[#15342d] border-[#08634e]/50 hover:bg-[#dff2e7]"
                        : hasValue
                          ? "bg-[#fffdf2] text-[#15342d] border-amber-200/90 hover:border-[#08634e]/50"
                          : "bg-[#f8fbf9] text-[#536d64] border-[#e3ede7] hover:border-[#b7d6c5]"
                  }`}
                >
                  <span className="text-[10px] font-mono font-bold leading-none">
                    {String(d.day).padStart(2, "0")}
                    <span className="opacity-65">/{d.iso.slice(5, 7)}</span>
                  </span>
                  <span
                    className={`text-xs font-mono font-extrabold leading-tight ${
                      isSelected
                        ? "text-[#f6e2b3]"
                        : hasValue
                          ? "text-[#b45309]"
                          : "text-stone-300"
                    }`}
                  >
                    {hasValue ? formatFeeNumber(dayVal) : "—"}
                  </span>
                  <span
                    className={`text-[9px] font-mono leading-none ${
                      isSelected
                        ? "text-emerald-100"
                        : isToday
                          ? "text-[#08634e] font-bold"
                          : "text-[#536d64]"
                    }`}
                  >
                    {dayCaddies > 0 ? `${dayCaddies} CD` : "0"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4 KPI SUMMARY CARDS CHO NGÀY ĐANG XEM (KÈM ĐỐI CHIẾU TOÀN KỲ) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
          <div className="rounded-xl border border-[#dce9e1] bg-[#f8fbf9] p-3">
            <p className="text-[11px] font-semibold text-[#536d64]">
              CD đi sân ({activeFilterStats.isDayScoped ? "Ngày chọn" : "Toàn kỳ"})
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-[#15342d] mt-0.5">
              {activeFilterStats.caddieCount}
            </p>
            <p className="text-[10px] text-[#536d64] mt-0.5">
              {activeFilterStats.scopeTitle}
            </p>
          </div>

          <div className="rounded-xl border border-[#dce9e1] bg-[#f8fbf9] p-3">
            <p className="text-[11px] font-semibold text-[#536d64]">
              Lượt ký ({activeFilterStats.label})
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-[#15342d] mt-0.5">
              {activeFilterStats.count}
            </p>
            <p className="text-[10px] text-[#536d64] mt-0.5">
              Lũy kế kỳ: {overview.totals.entryCount} lượt
            </p>
          </div>

          <div className="rounded-xl border border-[#dce9e1] bg-[#f8fbf9] p-3">
            <p className="text-[11px] font-semibold text-[#536d64]">
              Tổng số hố
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-[#08634e] mt-0.5">
              {activeFilterStats.holes}
            </p>
            <p className="text-[10px] text-[#536d64] mt-0.5">
              Lũy kế kỳ: {overview.totals.totalHoles} hố
            </p>
          </div>

          <div className="rounded-xl border border-amber-200/80 bg-[#fffaf0] p-3">
            <p className="text-[11px] font-semibold text-[#854d0e]">
              Tổng hệ số Fee ({activeFilterStats.isDayScoped ? "Ngày" : "Kỳ"})
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-[#b45309] mt-0.5">
              {formatFeeNumber(activeFilterStats.fee)}
            </p>
            <p className="text-[10px] text-[#854d0e]/80 mt-0.5">
              Lũy kế kỳ: {formatFeeNumber(overview.totals.dailyFee)} fee
            </p>
          </div>
        </div>
      </section>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start justify-between gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : feedback.type === "info"
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="shrink-0 opacity-70 hover:opacity-100"
            aria-label="Đóng thông báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SECRETARY READ-ONLY NOTICE */}
      {isSecretary && !canSignAny && !canSignSelf && (
        <div className="bg-white rounded-2xl border border-[#dce9e1] p-4 flex items-start gap-3 text-xs sm:text-sm text-[#31594c]">
          <Sparkles className="w-4.5 h-4.5 text-[#08634e] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-[#15342d]">
              Chế độ Thư ký Bộ phận (Chỉ xem &amp; Xuất Excel)
            </p>
            <p className="text-xs text-[#536d64] mt-0.5">
              Bạn có quyền xem toàn bộ số liệu Ký fee của tất cả các tổ và tải file Excel 3 bảng chuẩn Dragon Golf Links, không ký hoặc sửa/hủy lượt ký.
            </p>
          </div>
        </div>
      )}

      {/* QUICK-SIGN FORM (1-COLUMN MOBILE FIRST, 8 LARGE HOLE BUTTONS) */}
      {canSignForm && (
        <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#15342d]">
                Ký nhanh lượt fee
              </h2>
              <p className="text-xs text-[#536d64]">
                {canSignAny
                  ? "Fee hàng ngày tính theo hệ số số hố (9–72 hố = 0.5–4 fee). Riêng Booking & Đèn đêm mỗi lần ký tính cố định 1 lượt (18h); đi 2 lượt nhập 2 lần."
                  : `Tự ký fee trong vòng ${SELF_SIGN_LOOKBACK_DAYS} ngày gần nhất (Fee hàng ngày tính theo số hố · Booking/Đèn đêm luôn tính 1 lượt/18h).`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {!isBookingChecked && !isNightChecked ? (
                <span
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${CATEGORY_BADGE_CLASS.daily}`}
                >
                  Fee thường
                </span>
              ) : (
                <>
                  {isBookingChecked && (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${CATEGORY_BADGE_CLASS.booking}`}
                    >
                      Đánh dấu: Booking
                    </span>
                  )}
                  {isNightChecked && (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${CATEGORY_BADGE_CLASS.night}`}
                    >
                      Đánh dấu: Đèn đêm
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <form onSubmit={handleSignSubmit} className="space-y-4">
            {/* 2 dấu tích lớn ngay trong form ký (có thể tích đồng thời cả hai) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={isBookingChecked}
                onClick={() => setIsBookingChecked((prev) => !prev)}
                className={`min-h-[64px] rounded-2xl border-2 px-4 py-2.5 text-left transition flex items-center gap-3.5 cursor-pointer ${
                  isBookingChecked
                    ? "bg-[#eef2ff] text-[#1e1b4b] border-indigo-600 ring-2 ring-indigo-500/20 shadow-xs"
                    : "bg-[#f8fbf9] text-[#15342d] border-[#cfe5d8] hover:border-indigo-400 hover:bg-[#f6f8ff]"
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 transition ${
                    isBookingChecked
                      ? "bg-indigo-600 border-indigo-600 text-white shadow-xs"
                      : "bg-white border-indigo-300 text-transparent"
                  }`}
                  aria-hidden="true"
                >
                  <Check className="w-4.5 h-4.5 stroke-[3]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold leading-tight">
                      Đánh dấu Fee Booking
                    </p>
                    {isBookingChecked && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white shrink-0">
                        Đang chọn
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#536d64] mt-0.5">
                    Fee ngày tính theo số hố · bảng Booking luôn tính 1 lượt (18h)/lần ký
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="checkbox"
                aria-checked={isNightChecked}
                onClick={() => setIsNightChecked((prev) => !prev)}
                className={`min-h-[64px] rounded-2xl border-2 px-4 py-2.5 text-left transition flex items-center gap-3.5 cursor-pointer ${
                  isNightChecked
                    ? "bg-[#fff8e6] text-[#78350f] border-amber-500 ring-2 ring-amber-500/25 shadow-xs"
                    : "bg-[#f8fbf9] text-[#15342d] border-[#cfe5d8] hover:border-amber-400 hover:bg-[#fffcf2]"
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 transition ${
                    isNightChecked
                      ? "bg-amber-600 border-amber-600 text-white shadow-xs"
                      : "bg-white border-amber-400 text-transparent"
                  }`}
                  aria-hidden="true"
                >
                  <Check className="w-4.5 h-4.5 stroke-[3]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold leading-tight">
                      Đánh dấu Fee Đèn đêm
                    </p>
                    {isNightChecked && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-600 text-white shrink-0">
                        Đang chọn
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#536d64] mt-0.5">
                    Fee ngày tính theo số hố · bảng Đèn đêm luôn tính 1 lượt (18h)/lần ký
                  </p>
                </div>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Target Caddie input */}
              <div className="md:col-span-6 space-y-1.5 relative">
                <label className="block text-xs font-semibold text-[#15342d]">
                  {canSignAny ? "Số CD hoặc tên nhân sự *" : "Nhân sự tự ký"}
                </label>
                {canSignAny ? (
                  <>
                    {flightCaddies.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pb-1">
                        {flightCaddies.map((fc) => (
                          <span
                            key={fc.id}
                            className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-full bg-[#e7f5ee] border border-[#b4dcc8] text-xs font-semibold text-[#15342d]"
                          >
                            <span>
                              CD {fc.cdCode ?? fc.employeeCode} · {fc.fullName}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeFlightCaddie(fc.id)}
                              aria-label={`Bỏ ${fc.fullName}`}
                              className="w-4 h-4 rounded-full hover:bg-[#08634e]/15 flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => setFlightCaddies([])}
                          className="text-[11px] font-semibold text-rose-700 hover:underline px-1 cursor-pointer"
                        >
                          Xóa hết
                        </button>
                      </div>
                    )}
                    <input
                      type="text"
                      inputMode="search"
                      value={cdInput}
                      onChange={(e) => {
                        setCdInput(e.target.value);
                        setSelectedEmployeeId("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && matchedCaddie) {
                          e.preventDefault();
                          addFlightCaddie(matchedCaddie);
                        }
                      }}
                      placeholder="Nhập số CD (Enter/chọn để thêm nhiều CD vào Flight)..."
                      className="w-full h-11 px-3.5 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-base sm:text-sm font-medium text-[#15342d] focus:outline-none focus:ring-2 focus:ring-[#08634e]/30 focus:border-[#08634e]"
                    />
                    {matchedCaddie && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#edf8f2] border border-[#bfe3d1] text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <CdCodeBadge
                            code={matchedCaddie.cdCode}
                            fallbackLabel={matchedCaddie.employeeCode}
                            size="sm"
                          />
                          <span className="font-bold text-[#15342d] truncate">
                            {matchedCaddie.fullName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-mono text-[#08634e]">
                            {matchedCaddie.teamCode || "Chưa gán tổ"}
                          </span>
                          <button
                            type="button"
                            onClick={() => addFlightCaddie(matchedCaddie)}
                            className="px-2 py-0.5 rounded-md bg-[#08634e] text-white text-[11px] font-bold hover:bg-[#0f4c3a] cursor-pointer"
                          >
                            + Flight
                          </button>
                        </div>
                      </div>
                    )}
                    {cdSuggestions.length > 0 && (
                      <div className="rounded-xl border border-[#dce9e1] bg-white divide-y divide-[#eef4f0] shadow-sm overflow-hidden">
                        {cdSuggestions.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => addFlightCaddie(c)}
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs hover:bg-[#f0f7f2] cursor-pointer"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <CdCodeBadge
                                code={c.cdCode}
                                fallbackLabel={c.employeeCode}
                                size="sm"
                              />
                              <span className="font-semibold text-[#15342d] truncate">
                                {c.fullName}
                              </span>
                            </span>
                            <span className="text-[11px] font-mono text-[#536d64] shrink-0">
                              {c.teamCode || "—"} · + Thêm
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="h-11 px-3.5 rounded-xl border border-[#dce9e1] bg-[#f4f8f5] flex items-center gap-2">
                    <CdCodeBadge code={selfCdCode} size="sm" />
                    <span className="text-sm font-bold text-[#15342d] truncate">
                      {selfFullName}
                    </span>
                  </div>
                )}
              </div>

              {/* Date input */}
              <div className="md:col-span-3 space-y-1.5">
                <label className="block text-xs font-semibold text-[#15342d]">
                  Ngày phục vụ *
                </label>
                <input
                  type="date"
                  value={feeDate}
                  min={!canSignAny ? selfMinDate : undefined}
                  max={!canSignAny ? todayIso : undefined}
                  onChange={(e) => setFeeDate(e.target.value)}
                  required
                  className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-sm font-mono text-[#15342d] focus:outline-none focus:ring-2 focus:ring-[#08634e]/30 focus:border-[#08634e]"
                />
              </div>

              {/* Optional note */}
              <div className="md:col-span-3 space-y-1.5">
                <label className="block text-xs font-semibold text-[#15342d]">
                  Ghi chú (không bắt buộc)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={300}
                  placeholder="VD: Flight sáng, khách VIP..."
                  className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-sm text-[#15342d] focus:outline-none focus:ring-2 focus:ring-[#08634e]/30 focus:border-[#08634e]"
                />
              </div>
            </div>

            {/* Chọn số hố: 4 nút phổ biến (9-36 hố) + 1 ô gọn - / + từ 45 hố trở lên */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#15342d]">
                Chọn số hố phục vụ (tự quy đổi hệ số fee)
              </label>
              <FeeHolesSelector
                value={selectedHoles}
                onChange={setSelectedHoles}
              />
            </div>

            {/* 3 ô thông tin khách / BDC / Số xe ngay trên nút Xác nhận ký */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              <div className="col-span-2 sm:col-span-1 space-y-1.5 min-w-0">
                <label className="block text-xs font-semibold text-[#15342d]">
                  Tên khách
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  maxLength={120}
                  placeholder="VD: Anh Minh, Mr. Kim..."
                  className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-sm text-[#15342d] focus:outline-none focus:ring-2 focus:ring-[#08634e]/30 focus:border-[#08634e]"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <label className="block text-xs font-semibold text-[#15342d]">
                  4 số cuối BDC
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={bdcLast4}
                  onChange={(e) =>
                    setBdcLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                  maxLength={4}
                  placeholder="VD: 1234"
                  className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-sm font-mono text-[#15342d] focus:outline-none focus:ring-2 focus:ring-[#08634e]/30 focus:border-[#08634e]"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <label className="block text-xs font-semibold text-[#15342d]">
                  Số xe
                </label>
                <input
                  type="text"
                  value={cartNumber}
                  onChange={(e) => setCartNumber(e.target.value)}
                  maxLength={32}
                  placeholder="VD: 68"
                  className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-sm font-mono text-[#15342d] focus:outline-none focus:ring-2 focus:ring-[#08634e]/30 focus:border-[#08634e]"
                />
              </div>
            </div>

            {/* Cảnh báo tức thời trên form ký: Ký bù ngày khác, Trùng BDC & >= 3 fee/ngày */}
            {feeDate !== todayIso && (
              <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-sky-700 shrink-0" />
                <span>
                  Đang chọn ghi nhận cho{" "}
                  <strong>Fee ngày {formatDateVi(feeDate)}</strong> (khác ngày hôm
                  nay {formatDateVi(todayIso)}).
                </span>
              </div>
            )}

            {(formDuplicateBdcMatches.length > 0 ||
              remoteBdcDuplicateCount > 0) && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Cảnh báo trùng số BDC ({bdcLast4.trim()}) trong Fee ngày{" "}
                    {formatDateVi(feeDate)}
                  </p>
                  <p className="mt-0.5 text-rose-900">
                    {formDuplicateBdcMatches.length > 0 ? (
                      <>
                        Đã tồn tại ở:{" "}
                        {formDuplicateBdcMatches.slice(0, 3).join("; ")}
                        {formDuplicateBdcMatches.length > 3
                          ? ` và ${formDuplicateBdcMatches.length - 3} lượt khác`
                          : ""}
                        .
                      </>
                    ) : (
                      <>
                        Số BDC này đã được nhập ở{" "}
                        <strong>{remoteBdcDuplicateCount}</strong> lượt ký khác
                        trong ngày {formatDateVi(feeDate)}.
                      </>
                    )}{" "}
                    Vui lòng kiểm tra kỹ để tránh nhập trùng!
                  </p>
                </div>
              </div>
            )}

            {formHighDailyFeeTargets.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Cảnh báo ký ≥ {HIGH_DAILY_FEE_THRESHOLD} fee/ngày ngày{" "}
                    {formatDateVi(feeDate)} (trường hợp hiếm)
                  </p>
                  <p className="mt-0.5 text-amber-900">
                    {formHighDailyFeeTargets
                      .map(
                        (w) =>
                          `${w.label} → ${formatFeeNumber(w.projectedFee)} fee (${w.projectedHoles} hố)`
                      )
                      .join("; ")}
                    . Vui lòng kiểm tra kỹ trước khi xác nhận!
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-[#536d64]">
                {isBookingChecked || isNightChecked
                  ? `Fee hàng ngày cộng ${selectedHoleOption.shortFee} (${selectedHoleOption.label}) · riêng Booking/Đèn đêm luôn tính 1 lượt (18h)/lần ký (đi 2 lượt nhập 2 lần).`
                  : "Có thể ký nhiều lượt trong cùng 1 ngày (hệ thống tự cộng dồn vào ô ngày đó khi xuất Excel)."}
              </p>
              <button
                type="submit"
                disabled={submitting}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-white text-sm font-bold disabled:opacity-60 transition shadow-xs cursor-pointer ${
                  feeDate !== todayIso
                    ? "bg-sky-700 hover:bg-sky-800"
                    : "bg-[#08634e] hover:bg-[#0f4c3a]"
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting
                  ? "Đang ghi nhận..."
                  : canSignAny && resolvedTargetCaddies.length > 1
                    ? `Ký Fee hàng loạt (${resolvedTargetCaddies.length} CD) · ngày ${formatDateVi(feeDate)} · ${selectedHoleOption.label}`
                    : activeCategory === "daily"
                      ? `${feeDate !== todayIso ? "Ký bù" : "Xác nhận ký"} fee ngày ${formatDateVi(feeDate)} · ${selectedHoleOption.label} (${selectedHoleOption.shortFee})`
                      : `${feeDate !== todayIso ? "Ký bù" : "Xác nhận ký"} [${FEE_CATEGORY_META[activeCategory].shortLabel}] ngày ${formatDateVi(feeDate)} · ${selectedHoleOption.label}`}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* ANOMALY ALERT BANNER */}
      {anomalyReport.totalFlaggedEntries > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start gap-2.5 text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                Phát hiện {anomalyReport.totalFlaggedEntries} lượt ký cần đối soát lại
              </p>
              <p className="text-amber-900/90 mt-0.5">
                {anomalyReport.duplicateBdcCount > 0 && (
                  <span>
                    Trùng số BDC trong ngày:{" "}
                    <strong>{anomalyReport.duplicateBdcCount}</strong> lượt (
                    {anomalyReport.duplicateBdcGroupsCount} nhóm BDC)
                  </span>
                )}
                {anomalyReport.duplicateBdcCount > 0 &&
                  anomalyReport.highDailyFeeDaysCount > 0 &&
                  " · "}
                {anomalyReport.highDailyFeeDaysCount > 0 && (
                  <span>
                    CD ký <strong>≥ {HIGH_DAILY_FEE_THRESHOLD} fee/ngày</strong>:{" "}
                    <strong>{anomalyReport.highDailyFeeDaysCount}</strong> ngày-CD
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubView("entries");
              setOnlyAnomalies((prev) => !prev);
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer shrink-0 bg-white border-amber-300 text-amber-900 hover:bg-amber-100"
          >
            {onlyAnomalies ? "Hiện tất cả lượt ký" : "Chỉ xem lượt cần đối soát"}
          </button>
        </div>
      )}

      {/* LIST & SUMMARY SECTION */}
      <section className="bg-white rounded-2xl border border-[#dce9e1] shadow-2xs overflow-hidden">
        {/* Sub-view tabs + Search + Team Filter */}
        <div className="p-4 border-b border-[#e8f0eb] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex sm:inline-flex flex-nowrap items-center gap-0.5 sm:gap-1 p-1 rounded-xl bg-[#f0f7f2] border border-[#dce9e1] w-full sm:w-auto max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => setSubView("entries")}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  subView === "entries"
                    ? "bg-white text-[#08634e] shadow-2xs"
                    : "text-[#536d64] hover:text-[#15342d]"
                }`}
              >
                <span className="sm:hidden">Nhật ký</span>
                <span className="hidden sm:inline">Nhật ký lượt ký</span>
                <span className="tabular-nums">({filteredEntries.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSubView("summary")}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  subView === "summary"
                    ? "bg-white text-[#08634e] shadow-2xs"
                    : "text-[#536d64] hover:text-[#15342d]"
                }`}
              >
                <span className="sm:hidden">Theo CD</span>
                <span className="hidden sm:inline">Tổng hợp theo CD</span>
                <span className="tabular-nums">({filteredSummary.length})</span>
              </button>
              {canViewLeaderboard && (
                <button
                  type="button"
                  onClick={() => setSubView("ranking")}
                  className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                    subView === "ranking"
                      ? "bg-white text-[#b45309] shadow-2xs"
                      : "text-[#536d64] hover:text-[#15342d]"
                  }`}
                >
                  <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span className="sm:hidden">Xếp hạng</span>
                  <span className="hidden sm:inline">Xếp hạng Fee</span>
                  <span className="tabular-nums">({filteredRanking.length})</span>
                </button>
              )}
            </div>

            {subView === "entries" && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#536d64]">
                {logCategoryFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setLogCategoryFilter("all")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#edf8f2] text-[#08634e] border border-[#bfe3d1] font-semibold cursor-pointer"
                  >
                    Đang lọc: {activeFilterStats.label} <X className="w-3 h-3" />
                  </button>
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showVoided}
                    onChange={(e) => setShowVoided(e.target.checked)}
                    className="rounded border-[#cfe5d8] text-[#08634e]"
                  />
                  Hiện lượt đã hủy
                </label>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-7 relative">
              <Search className="w-4 h-4 text-[#536d64] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm theo Số CD hoặc Họ tên..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-xs sm:text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>

            {teams.length > 0 && (
              <div className="sm:col-span-5">
                <select
                  value={filterTeamId}
                  onChange={(e) => handleTeamFilterChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#cfe5d8] bg-[#f8fbf9] text-xs sm:text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
                >
                  <option value="">Tất cả các tổ trong phạm vi</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {subView === "entries" && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f0f7f2] border border-[#cfe5d8] text-[#15342d] font-semibold">
                  <Calendar className="w-3.5 h-3.5 text-[#08634e]" />
                  {viewAllDays
                    ? `Đang xem gộp toàn kỳ ${overview.periodLabel}`
                    : `Đang xem Fee ngày ${formatDateVi(selectedDateFilter)}`}
                </span>
                {loadingDayEntries && (
                  <span className="text-[11px] text-[#08634e] font-semibold">
                    Đang tải ngày đã chọn...
                  </span>
                )}
                {onlyAnomalies && (
                  <button
                    type="button"
                    onClick={() => setOnlyAnomalies(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-semibold cursor-pointer"
                  >
                    Đang lọc bất thường <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {dailyReconciliation && (
                <div className="px-3 py-1.5 rounded-xl bg-[#edf8f2] border border-[#bfe3d1] text-xs text-[#15342d] font-medium">
                  Đối soát ngày{" "}
                  <strong className="font-mono">
                    {formatDateVi(dailyReconciliation.dateIso)}
                  </strong>
                  : <strong>{dailyReconciliation.caddieCount}</strong> CD ·{" "}
                  <strong>{dailyReconciliation.entryCount}</strong> lượt ·{" "}
                  <strong className="font-mono text-[#08634e]">
                    {formatFeeNumber(dailyReconciliation.totalFee)}
                  </strong>{" "}
                  fee
                  {(dailyReconciliation.bookingFee > 0 ||
                    dailyReconciliation.nightFee > 0) && (
                    <span className="text-[#536d64]">
                      {" "}
                      (Booking: {formatFeeNumber(dailyReconciliation.bookingFee)} ·
                      Đèn đêm: {formatFeeNumber(dailyReconciliation.nightFee)})
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* SUB-VIEW 1: ENTRIES LOG */}
        {subView === "entries" && (
          <>
            {loadingDayEntries ? (
              <div className="p-8 text-center text-xs sm:text-sm text-[#536d64]">
                Đang tải danh sách lượt ký ngày{" "}
                <strong>{formatDateVi(selectedDateFilter)}</strong>...
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="p-8 text-center text-xs sm:text-sm text-[#536d64]">
                {viewAllDays ? (
                  <>
                    Chưa có lượt ký nào khớp điều kiện lọc trong kỳ{" "}
                    <strong>{overview.periodLabel}</strong>.
                  </>
                ) : (
                  <>
                    Chưa có lượt ký nào trong{" "}
                    <strong>Fee ngày {formatDateVi(selectedDateFilter)}</strong>.
                    Bấm vào ngày khác trên thanh lịch 26 → 25 để xem ngày cũ.
                  </>
                )}
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-[#e8f0eb]">
                  {filteredEntries.map((entry) => {
                    const backdated = isBackdatedFeeSign(
                      entry.feeDate,
                      entry.createdAt
                    );
                    return (
                      <div
                        key={entry.id}
                        className={`p-4 space-y-2 ${
                          entry.isVoided ? "bg-stone-50/80 opacity-75" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CdCodeBadge
                              code={entry.employeeCdCode}
                              fallbackLabel={entry.employeeCode}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-[#15342d] truncate">
                                {entry.employeeName}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#536d64] mt-0.5">
                                <span>{entry.teamName || "Chưa gán tổ"}</span>
                                <span>·</span>
                                <span className="font-mono font-bold text-[#08634e] bg-[#edf8f2] px-1.5 py-0.5 rounded">
                                  Fee ngày {formatDateVi(entry.feeDate)}
                                </span>
                                {backdated && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">
                                    Ký bù
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span
                              className={`inline-block text-xs font-mono font-bold px-2 py-0.5 rounded-lg ${
                                entry.isVoided
                                  ? "bg-stone-200 text-stone-600 line-through"
                                  : "bg-[#fef9c3] text-[#854d0e]"
                              }`}
                            >
                              {entry.holes} hố ({formatFeeNumber(entry.feeValue)})
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {entry.feeCategory === "daily" ? (
                              <span
                                className={`px-2 py-0.5 rounded-full border font-semibold ${CATEGORY_BADGE_CLASS.daily}`}
                              >
                                Fee thường
                              </span>
                            ) : (
                              <>
                                {isBookingFeeCategory(entry.feeCategory) && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full border font-semibold ${CATEGORY_BADGE_CLASS.booking}`}
                                  >
                                    Booking
                                  </span>
                                )}
                                {isNightFeeCategory(entry.feeCategory) && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full border font-semibold ${CATEGORY_BADGE_CLASS.night}`}
                                  >
                                    Đèn đêm
                                  </span>
                                )}
                              </>
                            )}
                            <span className="text-[#536d64] inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Ký lúc {formatDateTimeVi(entry.createdAt)} ·{" "}
                              {entry.recordedByName}
                            </span>
                          </div>

                          {(() => {
                            const withinWindow =
                              nowMs === null ||
                              isWithinSelfVoidWindow(entry.createdAt, nowMs);
                            const canShowEdit =
                              entry.canEdit && (canSignAny || withinWindow);
                            const canShowVoid =
                              entry.canVoid && (canSignAny || withinWindow);
                            if (!canShowEdit && !canShowVoid) return null;
                            const isSelfTimed =
                              !canSignAny &&
                              nowMs !== null &&
                              entry.recordedBy === currentUserId &&
                              isWithinSelfVoidWindow(entry.createdAt, nowMs);
                            const remMin = isSelfTimed
                              ? getRemainingSelfVoidMinutes(
                                  entry.createdAt,
                                  nowMs
                                )
                              : 0;
                            return (
                              <div className="inline-flex items-center gap-2.5">
                                {canShowEdit && (
                                  <button
                                    type="button"
                                    onClick={() => setEditTarget(entry)}
                                    className="inline-flex items-center gap-1 text-[#08634e] font-semibold hover:underline cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" /> Sửa
                                  </button>
                                )}
                                {canShowVoid && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVoidTarget(entry);
                                      setVoidReason("");
                                    }}
                                    className="inline-flex items-center gap-1 text-rose-700 font-semibold hover:underline cursor-pointer"
                                  >
                                    <Ban className="w-3.5 h-3.5" />{" "}
                                    {isSelfTimed
                                      ? `Hủy nhầm (${remMin}p)`
                                      : "Hủy lượt"}
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        {(entry.guestName ||
                          entry.bdcLast4 ||
                          entry.cartNumber) && (
                          <div className="flex flex-wrap gap-1.5 text-[11px] text-[#31594c]">
                            {entry.guestName && (
                              <span className="px-2 py-0.5 rounded-md bg-[#f0f7f2] border border-[#dce9e1]">
                                Khách: <strong>{entry.guestName}</strong>
                              </span>
                            )}
                            {entry.bdcLast4 && (
                              <span className="px-2 py-0.5 rounded-md bg-[#f0f7f2] border border-[#dce9e1] font-mono">
                                BDC: <strong>{entry.bdcLast4}</strong>
                              </span>
                            )}
                            {entry.cartNumber && (
                              <span className="px-2 py-0.5 rounded-md bg-[#f0f7f2] border border-[#dce9e1] font-mono">
                                Xe: <strong>{entry.cartNumber}</strong>
                              </span>
                            )}
                          </div>
                        )}
                        {entry.note && (
                          <p className="text-xs text-[#31594c] bg-[#f8fbf9] px-2.5 py-1.5 rounded-lg">
                            Ghi chú: {entry.note}
                          </p>
                        )}
                        {anomalyReport.byEntryId[entry.id] && (
                          <div className="flex flex-wrap gap-1.5">
                            {anomalyReport.byEntryId[entry.id].reasons.includes(
                              "duplicate_bdc"
                            ) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" /> Trùng BDC{" "}
                                {anomalyReport.byEntryId[entry.id].bdcLast4}
                              </span>
                            )}
                            {anomalyReport.byEntryId[entry.id].reasons.includes(
                              "high_daily_fee"
                            ) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" /> ≥
                                {HIGH_DAILY_FEE_THRESHOLD} fee/ngày (
                                {formatFeeNumber(
                                  anomalyReport.byEntryId[entry.id].dailyTotalFee ?? 0
                                )}{" "}
                                fee ·{" "}
                                {anomalyReport.byEntryId[entry.id].dailyTotalHoles}h)
                              </span>
                            )}
                          </div>
                        )}
                        {entry.isVoided && (
                          <p className="text-[11px] text-rose-700 bg-rose-50 px-2.5 py-1.5 rounded-lg">
                            Đã hủy: {entry.voidReason}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#f0f7f2] text-left font-semibold text-[#31594c] border-b border-[#dce9e1]">
                        <th className="px-4 py-3">Ngày của Fee</th>
                        <th className="px-3 py-3">CD / Họ tên</th>
                        <th className="px-3 py-3">Tổ</th>
                        <th className="px-3 py-3">Bảng fee</th>
                        <th className="px-3 py-3 text-right">Số hố / Hệ số</th>
                        <th className="px-3 py-3">Thời gian &amp; Người ký</th>
                        <th className="px-3 py-3">Ghi chú / Trạng thái</th>
                        <th className="px-4 py-3 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e8f0eb]">
                      {filteredEntries.map((entry) => {
                        const backdated = isBackdatedFeeSign(
                          entry.feeDate,
                          entry.createdAt
                        );
                        return (
                        <tr
                          key={entry.id}
                          className={
                            entry.isVoided
                              ? "bg-stone-50/80 text-stone-500"
                              : "hover:bg-[#f6fbf8]"
                          }
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <span className="font-mono font-bold text-[#08634e] bg-[#edf8f2] px-2 py-0.5 rounded-md">
                                {formatDateVi(entry.feeDate)}
                              </span>
                              {backdated && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">
                                  Ký bù
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <CdCodeBadge
                                code={entry.employeeCdCode}
                                fallbackLabel={entry.employeeCode}
                                size="sm"
                              />
                              <span className="font-semibold text-[#15342d]">
                                {entry.employeeName}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-[#536d64]">
                            {entry.teamCode || "—"}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-1">
                              {entry.feeCategory === "daily" ? (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full border font-semibold text-[11px] ${CATEGORY_BADGE_CLASS.daily}`}
                                >
                                  Fee thường
                                </span>
                              ) : (
                                <>
                                  {isBookingFeeCategory(entry.feeCategory) && (
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full border font-semibold text-[11px] ${CATEGORY_BADGE_CLASS.booking}`}
                                    >
                                      Booking
                                    </span>
                                  )}
                                  {isNightFeeCategory(entry.feeCategory) && (
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full border font-semibold text-[11px] ${CATEGORY_BADGE_CLASS.night}`}
                                    >
                                      Đèn đêm
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono">
                            <span
                              className={`font-bold ${
                                entry.isVoided
                                  ? "line-through text-stone-400"
                                  : "text-[#15342d]"
                              }`}
                            >
                              {entry.holes} hố
                            </span>
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#fef9c3] text-[#854d0e] font-bold">
                              {formatFeeNumber(entry.feeValue)}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-[#536d64]">
                            <p>{entry.recordedByName}</p>
                            <p className="text-[10px] font-mono">
                              {formatDateTimeVi(entry.createdAt)}
                            </p>
                          </td>
                          <td className="px-3 py-3 max-w-[240px]">
                            {entry.isVoided ? (
                              <span className="text-rose-700 font-medium">
                                Đã hủy: {entry.voidReason}
                              </span>
                            ) : (
                              <div className="space-y-1">
                                {(entry.guestName ||
                                  entry.bdcLast4 ||
                                  entry.cartNumber) && (
                                  <div className="flex flex-wrap gap-1 text-[11px] text-[#31594c]">
                                    {entry.guestName && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#f0f7f2] border border-[#dce9e1]">
                                        Khách: <strong>{entry.guestName}</strong>
                                      </span>
                                    )}
                                    {entry.bdcLast4 && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#f0f7f2] border border-[#dce9e1] font-mono">
                                        BDC: <strong>{entry.bdcLast4}</strong>
                                      </span>
                                    )}
                                    {entry.cartNumber && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#f0f7f2] border border-[#dce9e1] font-mono">
                                        Xe: <strong>{entry.cartNumber}</strong>
                                      </span>
                                    )}
                                  </div>
                                )}
                                <span className="text-[#536d64]">
                                  {entry.note ||
                                    (entry.guestName ||
                                    entry.bdcLast4 ||
                                    entry.cartNumber
                                      ? ""
                                      : "—")}
                                </span>
                                {anomalyReport.byEntryId[entry.id] && (
                                  <div className="flex flex-wrap gap-1">
                                    {anomalyReport.byEntryId[
                                      entry.id
                                    ].reasons.includes("duplicate_bdc") && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                                        Trùng BDC{" "}
                                        {anomalyReport.byEntryId[entry.id].bdcLast4}
                                      </span>
                                    )}
                                    {anomalyReport.byEntryId[
                                      entry.id
                                    ].reasons.includes("high_daily_fee") && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                                        ≥{HIGH_DAILY_FEE_THRESHOLD} fee/ngày (
                                        {formatFeeNumber(
                                          anomalyReport.byEntryId[entry.id]
                                            .dailyTotalFee ?? 0
                                        )}{" "}
                                        fee)
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {(() => {
                              const withinWindow =
                                nowMs === null ||
                                isWithinSelfVoidWindow(entry.createdAt, nowMs);
                              const canShowEdit =
                                entry.canEdit && (canSignAny || withinWindow);
                              const canShowVoid =
                                entry.canVoid && (canSignAny || withinWindow);
                              if (!canShowEdit && !canShowVoid) {
                                return <span className="text-stone-300">—</span>;
                              }
                              const isSelfTimed =
                                !canSignAny &&
                                nowMs !== null &&
                                entry.recordedBy === currentUserId &&
                                isWithinSelfVoidWindow(entry.createdAt, nowMs);
                              const remMin = isSelfTimed
                                ? getRemainingSelfVoidMinutes(
                                    entry.createdAt,
                                    nowMs
                                  )
                                : 0;
                              return (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {canShowEdit && (
                                    <button
                                      type="button"
                                      onClick={() => setEditTarget(entry)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#bfe3d1] bg-[#edf8f2] text-[#08634e] font-semibold hover:bg-[#dcf2e6] cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" /> Sửa
                                    </button>
                                  )}
                                  {canShowVoid && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setVoidTarget(entry);
                                        setVoidReason("");
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Ban className="w-3.5 h-3.5" />{" "}
                                      {isSelfTimed
                                        ? `Hủy (${remMin}p)`
                                        : "Hủy"}
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {/* SUB-VIEW 2: SUMMARY BY CADDIE */}
        {subView === "summary" && (
          <div>
            <div className="px-4 py-2.5 bg-[#f8fbf9] border-b border-[#e8f0eb] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#536d64]">
                Hiển thị tổng hợp kỳ <strong>{overview.periodLabel}</strong> (
                {logCategoryFilter === "booking"
                  ? "Bảng Booking"
                  : logCategoryFilter === "night"
                    ? "Bảng Đèn đêm"
                    : "Bảng Fee hàng ngày"}
                )
              </span>
              <div className="inline-flex p-0.5 rounded-lg bg-[#edf4ef] border border-[#dce9e1]">
                <button
                  type="button"
                  onClick={() => setSummaryDisplayMode("compact")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    summaryDisplayMode === "compact"
                      ? "bg-white text-[#08634e] shadow-2xs"
                      : "text-[#536d64] hover:text-[#15342d]"
                  }`}
                >
                  Tổng hợp gọn
                </button>
                <button
                  type="button"
                  onClick={() => setSummaryDisplayMode("daily_matrix")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    summaryDisplayMode === "daily_matrix"
                      ? "bg-white text-[#08634e] shadow-2xs"
                      : "text-[#536d64] hover:text-[#15342d]"
                  }`}
                >
                  Bảng cột ngày 26 → 25 (giống Excel)
                </button>
              </div>
            </div>

            {summaryDisplayMode === "compact" ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#f0f7f2] text-left font-semibold text-[#31594c] border-b border-[#dce9e1]">
                      <th className="px-4 py-3 w-12">STT</th>
                      <th className="px-3 py-3">CD / Họ và tên</th>
                      <th className="px-3 py-3">Tổ</th>
                      <th className="px-3 py-3 text-right bg-[#fef9c3]/70 text-[#854d0e]">
                        Hàng ngày (Tổng)
                      </th>
                      <th className="px-3 py-3 text-right">Booking (Riêng)</th>
                      <th className="px-3 py-3 text-right">Đèn đêm (Riêng)</th>
                      <th className="px-4 py-3 text-right">Số hố / Lượt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e8f0eb]">
                    {filteredSummary.map((row, idx) => (
                      <tr key={row.employeeId} className="hover:bg-[#f6fbf8]">
                        <td className="px-4 py-2.5 font-mono text-[#536d64]">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <CdCodeBadge
                              code={row.cdCode}
                              fallbackLabel={row.employeeCode}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#15342d] truncate">
                                {row.fullName}
                              </p>
                              <p className="text-[10px] text-[#536d64]">
                                {row.positionName}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[#536d64]">
                          {row.teamCode || "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold bg-[#fef9c3]/40 text-[#854d0e]">
                          {formatFeeNumber(row.dailyTotal)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {row.bookingTotal > 0 ? (
                            <span className="font-semibold text-indigo-700">
                              {formatFeeNumber(row.bookingTotal)}
                            </span>
                          ) : (
                            <span className="text-stone-300">0</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {row.nightTotal > 0 ? (
                            <span className="font-semibold text-amber-800">
                              {formatFeeNumber(row.nightTotal)}
                            </span>
                          ) : (
                            <span className="text-stone-300">0</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#536d64]">
                          {row.totalHoles} hố ({row.entryCount})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-[#f0f7f2] text-left font-semibold text-[#31594c] border-b border-[#dce9e1]">
                      <th className="sticky left-0 z-10 bg-[#f0f7f2] px-3 py-2.5 min-w-[170px] border-r border-[#dce9e1]">
                        CD / Họ tên
                      </th>
                      {overview.dates.map((d) => (
                        <th
                          key={d.iso}
                          className={`px-1.5 py-2 text-center font-mono min-w-[36px] border-r border-[#e8f0eb] ${
                            d.iso === todayIso
                              ? "bg-[#dcf3e6] text-[#08634e]"
                              : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSubView("entries");
                              void handleSelectDate(d.iso);
                            }}
                            title={`Xem chi tiết ngày ${formatDateVi(d.iso)}`}
                            className="hover:underline cursor-pointer"
                          >
                            {d.day}
                          </button>
                        </th>
                      ))}
                      <th className="px-2.5 py-2 text-right font-mono bg-[#fef9c3] text-[#854d0e] min-w-[56px]">
                        TỔNG
                      </th>
                      <th className="px-2 py-2 text-right font-mono min-w-[48px]">
                        CA LV
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e8f0eb]">
                    {filteredSummary.map((row) => {
                      const mapByDate =
                        logCategoryFilter === "booking"
                          ? row.bookingByDate
                          : logCategoryFilter === "night"
                            ? row.nightByDate
                            : row.dailyByDate;
                      const rowTotal =
                        logCategoryFilter === "booking"
                          ? row.bookingTotal
                          : logCategoryFilter === "night"
                            ? row.nightTotal
                            : row.dailyTotal;
                      const caLv = overview.dates.reduce(
                        (acc, d) => acc + ((mapByDate[d.iso] ?? 0) > 0 ? 1 : 0),
                        0
                      );
                      return (
                        <tr key={row.employeeId} className="hover:bg-[#f6fbf8]">
                          <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-[#dce9e1] whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <CdCodeBadge
                                code={row.cdCode}
                                fallbackLabel={row.employeeCode}
                                size="sm"
                              />
                              <span className="font-semibold text-[#15342d] truncate max-w-[125px]">
                                {row.fullName}
                              </span>
                            </div>
                          </td>
                          {overview.dates.map((d) => {
                            const val = mapByDate[d.iso] ?? 0;
                            return (
                              <td
                                key={d.iso}
                                className={`px-1 py-2 text-center font-mono border-r border-[#f1f6f3] ${
                                  val >= HIGH_DAILY_FEE_THRESHOLD
                                    ? "bg-amber-100/80 text-amber-950 font-bold"
                                    : val > 0
                                      ? "text-[#15342d] font-semibold"
                                      : "text-stone-300"
                                }`}
                              >
                                {val > 0 ? formatFeeNumber(val) : ""}
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-2 text-right font-mono font-bold bg-[#fef9c3]/50 text-[#854d0e]">
                            {formatFeeNumber(rowTotal)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[#536d64]">
                            {caLv}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#edf8f2] font-bold text-[#15342d] border-t-2 border-[#bfe3d1]">
                      <td className="sticky left-0 z-10 bg-[#edf8f2] px-3 py-2.5 border-r border-[#cfe5d8]">
                        TỔNG THEO NGÀY
                      </td>
                      {overview.dates.map((d) => {
                        const daySum = overview.byDate?.[d.iso];
                        const val =
                          logCategoryFilter === "booking"
                            ? daySum?.bookingFee ?? 0
                            : logCategoryFilter === "night"
                              ? daySum?.nightFee ?? 0
                              : daySum?.dailyFee ?? 0;
                        return (
                          <td
                            key={d.iso}
                            className="px-1 py-2 text-center font-mono text-[#08634e] border-r border-[#d7ebe0]"
                          >
                            {val > 0 ? formatFeeNumber(val) : ""}
                          </td>
                        );
                      })}
                      <td className="px-2.5 py-2 text-right font-mono bg-[#fef9c3] text-[#854d0e]">
                        {formatFeeNumber(
                          logCategoryFilter === "booking"
                            ? overview.totals.bookingFee
                            : logCategoryFilter === "night"
                              ? overview.totals.nightFee
                              : overview.totals.dailyFee
                        )}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-[#536d64]">
                        —
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUB-VIEW 3: FEE LEADERBOARD (Quản lý từ cấp Tổ trưởng trở lên) */}
        {subView === "ranking" && canViewLeaderboard && (
          <div className="space-y-0">
            <div className="px-4 py-3 bg-[#fffaf0] border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-950">
                <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Xếp hạng số fee kỳ {overview.periodLabel}</strong>{" "}
                  (nhiều fee nhất lên đầu · hiện chỉ hiển thị với cấp quản lý từ Tổ trưởng trở lên).
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#31594c]">
                <span>
                  Cao nhất:{" "}
                  <strong className="text-[#b45309]">
                    {formatFeeNumber(rankingStats.maxFee)} fee
                  </strong>
                </span>
                <span>
                  Trung bình:{" "}
                  <strong className="text-[#08634e]">
                    {formatFeeNumber(rankingStats.avgFee)} fee
                  </strong>
                </span>
                <span>
                  Có phát sinh:{" "}
                  <strong>
                    {rankingStats.activeCount}/{rankingStats.count} CD
                  </strong>
                </span>
              </div>
            </div>

            {filteredRanking.length === 0 ? (
              <div className="p-8 text-center text-xs sm:text-sm text-[#536d64]">
                Không tìm thấy nhân sự nào khớp điều kiện lọc trong kỳ{" "}
                <strong>{overview.periodLabel}</strong>.
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-[#e8f0eb]">
                  {filteredRanking.map(({ row, positionRank }) => {
                    const isTop1 = positionRank === 1 && row.dailyTotal > 0;
                    const isTop2 = positionRank === 2 && row.dailyTotal > 0;
                    const isTop3 = positionRank === 3 && row.dailyTotal > 0;
                    const pct =
                      rankingStats.maxFee > 0
                        ? Math.min(
                            100,
                            Math.round((row.dailyTotal / rankingStats.maxFee) * 100)
                          )
                        : 0;
                    return (
                      <div key={row.employeeId} className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg font-mono text-xs font-extrabold flex items-center justify-center shrink-0 ${
                                isTop1
                                  ? "bg-amber-400 text-amber-950"
                                  : isTop2
                                    ? "bg-slate-200 text-slate-800"
                                    : isTop3
                                      ? "bg-orange-200 text-orange-950"
                                      : "bg-[#f0f7f2] text-[#536d64]"
                              }`}
                            >
                              #{positionRank}
                            </span>
                            <CdCodeBadge
                              code={row.cdCode}
                              fallbackLabel={row.employeeCode}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-[#15342d] truncate">
                                {row.fullName}
                              </p>
                              <p className="text-[11px] text-[#536d64] truncate">
                                {row.teamCode || "—"} · {row.positionName}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono text-base font-extrabold text-[#b45309]">
                              {formatFeeNumber(row.dailyTotal)}
                            </p>
                            <p className="text-[10px] font-mono text-[#536d64]">
                              {row.totalHoles}h · {row.entryCount} lượt
                            </p>
                          </div>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#edf4ef] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isTop1
                                ? "bg-amber-500"
                                : isTop2
                                  ? "bg-slate-400"
                                  : isTop3
                                    ? "bg-orange-400"
                                    : "bg-[#08634e]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {(row.bookingTotal > 0 || row.nightTotal > 0) && (
                          <div className="flex items-center gap-2 text-[11px] font-mono">
                            {row.bookingTotal > 0 && (
                              <span className="px-2 py-0.5 rounded bg-[#eef2ff] text-indigo-800 font-semibold">
                                Booking: {formatFeeNumber(row.bookingTotal)}
                              </span>
                            )}
                            {row.nightTotal > 0 && (
                              <span className="px-2 py-0.5 rounded bg-[#fff8e6] text-amber-900 font-semibold">
                                Đèn đêm: {formatFeeNumber(row.nightTotal)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#f0f7f2] text-left font-semibold text-[#31594c] border-b border-[#dce9e1]">
                        <th className="px-4 py-3 w-20">Hạng</th>
                        <th className="px-3 py-3">CD / Họ và tên</th>
                        <th className="px-3 py-3">Tổ</th>
                        <th className="px-3 py-3 text-right bg-[#fef9c3]/70 text-[#854d0e]">
                          Tổng Fee kỳ
                        </th>
                        <th className="px-3 py-3 w-44">Tỷ lệ so với Top 1</th>
                        <th className="px-3 py-3 text-right">Booking</th>
                        <th className="px-3 py-3 text-right">Đèn đêm</th>
                        <th className="px-4 py-3 text-right">Số hố / Lượt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e8f0eb]">
                      {filteredRanking.map(({ row, positionRank }) => {
                        const isTop1 = positionRank === 1 && row.dailyTotal > 0;
                        const isTop2 = positionRank === 2 && row.dailyTotal > 0;
                        const isTop3 = positionRank === 3 && row.dailyTotal > 0;
                        const pct =
                          rankingStats.maxFee > 0
                            ? Math.min(
                                100,
                                Math.round(
                                  (row.dailyTotal / rankingStats.maxFee) * 100
                                )
                              )
                            : 0;
                        return (
                          <tr
                            key={row.employeeId}
                            className={
                              isTop1
                                ? "bg-amber-50/50 hover:bg-amber-50"
                                : "hover:bg-[#f6fbf8]"
                            }
                          >
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-flex items-center justify-center min-w-[34px] px-2 py-0.5 rounded-lg font-mono font-extrabold ${
                                  isTop1
                                    ? "bg-amber-400 text-amber-950"
                                    : isTop2
                                      ? "bg-slate-200 text-slate-800"
                                      : isTop3
                                        ? "bg-orange-200 text-orange-950"
                                        : "bg-[#f0f7f2] text-[#536d64]"
                                }`}
                              >
                                #{positionRank}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <CdCodeBadge
                                  code={row.cdCode}
                                  fallbackLabel={row.employeeCode}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#15342d] truncate">
                                    {row.fullName}
                                  </p>
                                  <p className="text-[10px] text-[#536d64]">
                                    {row.positionName}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[#536d64]">
                              {row.teamCode || "—"}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-sm font-extrabold bg-[#fef9c3]/40 text-[#854d0e]">
                              {formatFeeNumber(row.dailyTotal)}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 rounded-full bg-[#edf4ef] overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      isTop1
                                        ? "bg-amber-500"
                                        : isTop2
                                          ? "bg-slate-400"
                                          : isTop3
                                            ? "bg-orange-400"
                                            : "bg-[#08634e]"
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-mono text-[#536d64] w-8 text-right">
                                  {pct}%
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {row.bookingTotal > 0 ? (
                                <span className="font-semibold text-indigo-700">
                                  {formatFeeNumber(row.bookingTotal)}
                                </span>
                              ) : (
                                <span className="text-stone-300">0</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {row.nightTotal > 0 ? (
                                <span className="font-semibold text-amber-800">
                                  {formatFeeNumber(row.nightTotal)}
                                </span>
                              ) : (
                                <span className="text-stone-300">0</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[#536d64]">
                              {row.totalHoles} hố ({row.entryCount})
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* EDIT FEE MODAL */}
      {editTarget && (
        <FeeEditModal
          entry={editTarget}
          todayIso={todayIso}
          minDateIso={selfMinDate}
          enforceSelfWindow={!canSignAny}
          remainingMinutes={
            nowMs !== null
              ? getRemainingSelfVoidMinutes(editTarget.createdAt, nowMs)
              : SELF_VOID_WINDOW_MINUTES
          }
          showEmployeeHeader
          onClose={() => setEditTarget(null)}
          onSaved={async (updated, warnings) => {
            setEditTarget(null);
            setFeedback({
              type: warnings.length > 0 ? "info" : "success",
              text:
                warnings.length > 0
                  ? `Đã cập nhật lượt ký fee của CD ${updated.employeeCdCode ?? updated.employeeCode} · ${updated.employeeName}. ${warnings.join(" ")}`
                  : `Đã cập nhật lượt ký fee của CD ${updated.employeeCdCode ?? updated.employeeCode} · ${updated.employeeName} (Ngày ${formatDateVi(updated.feeDate)} · ${updated.holes} hố).`,
            });
            const targetPeriod = getFeePeriodForDate(updated.feeDate).periodCode;
            if (targetPeriod !== periodCodeRef.current) {
              setPeriodCode(targetPeriod);
            }
            const nextDate: string | "all" = viewAllDaysRef.current
              ? "all"
              : updated.feeDate;
            if (
              !viewAllDaysRef.current &&
              updated.feeDate !== selectedDateRef.current
            ) {
              setSelectedDateFilter(updated.feeDate);
            }
            await fetchPeriodData(
              targetPeriod,
              filterTeamIdRef.current || undefined,
              nextDate
            );
          }}
        />
      )}

      {/* SOFT VOID MODAL */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmVoid}
            className="bg-white rounded-2xl border border-[#dce9e1] max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold">Xác nhận hủy lượt ký fee</h3>
              </div>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#f8fbf9] border border-[#dce9e1] text-xs space-y-1">
              <p className="font-bold text-[#15342d]">
                CD {voidTarget.employeeCdCode ?? voidTarget.employeeCode} ·{" "}
                {voidTarget.employeeName}
              </p>
              <p className="text-[#536d64]">
                {FEE_CATEGORY_META[voidTarget.feeCategory].label} · Ngày{" "}
                {formatDateVi(voidTarget.feeDate)} ·{" "}
                <strong>
                  {voidTarget.holes} hố ({formatFeeNumber(voidTarget.feeValue)} fee)
                </strong>
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#15342d]">
                Lý do hủy (bắt buộc lưu vết Audit Log) *
              </label>
              <textarea
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                required
                minLength={3}
                maxLength={300}
                rows={3}
                placeholder="VD: CD bấm nhầm 36 hố thay vì 18 hố, hủy để ký lại..."
                className="w-full p-3 rounded-xl border border-[#cfe5d8] text-xs sm:text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#dce9e1] text-xs font-semibold text-[#536d64] hover:bg-[#f8fbf9]"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={voidSubmitting || voidReason.trim().length < 3}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 disabled:opacity-60"
              >
                {voidSubmitting ? "Đang hủy..." : "Xác nhận hủy lượt"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LOCK / UNLOCK PERIOD MODAL */}
      {lockModalAction && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmLockAction}
            className="bg-white rounded-2xl border border-[#dce9e1] max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-[#15342d]">
                {lockModalAction === "lock"
                  ? `Khóa chốt kỳ ${overview.periodLabel}`
                  : `Mở khóa kỳ ${overview.periodLabel}`}
              </h3>
              <button
                type="button"
                onClick={() => setLockModalAction(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#536d64]">
              {lockModalAction === "lock"
                ? `Sau khi khóa chốt kỳ ${overview.rangeLabel}, không ai có thể ký bổ sung hoặc hủy lượt ký trong kỳ này để đảm bảo số liệu khớp file Excel gửi Kế toán.`
                : `Mở khóa lại kỳ ${overview.rangeLabel} cho phép điều chỉnh lượt ký. Thao tác này sẽ được ghi nhận vào Nhật ký hệ thống.`}
            </p>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#15342d]">
                {lockModalAction === "unlock"
                  ? "Lý do mở khóa (bắt buộc) *"
                  : "Ghi chú chốt kỳ (tùy chọn)"}
              </label>
              <textarea
                value={lockReason}
                onChange={(e) => setLockReason(e.target.value)}
                required={lockModalAction === "unlock"}
                minLength={lockModalAction === "unlock" ? 3 : undefined}
                maxLength={300}
                rows={3}
                placeholder={
                  lockModalAction === "unlock"
                    ? "VD: Bổ sung 1 lượt đèn đêm CD 45 ngày 24..."
                    : "VD: Đã đối chiếu xong 3 tổ và bàn giao Thư ký xuất bảng lương."
                }
                className="w-full p-3 rounded-xl border border-[#cfe5d8] text-xs sm:text-sm focus:outline-none focus:border-[#08634e]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLockModalAction(null)}
                className="px-4 py-2 rounded-xl border border-[#dce9e1] text-xs font-semibold text-[#536d64]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={
                  lockSubmitting ||
                  (lockModalAction === "unlock" && lockReason.trim().length < 3)
                }
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-60 ${
                  lockModalAction === "lock"
                    ? "bg-rose-700 hover:bg-rose-800"
                    : "bg-[#08634e] hover:bg-[#0f4c3a]"
                }`}
              >
                {lockSubmitting
                  ? "Đang lưu..."
                  : lockModalAction === "lock"
                    ? "Xác nhận khóa chốt"
                    : "Xác nhận mở khóa"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
