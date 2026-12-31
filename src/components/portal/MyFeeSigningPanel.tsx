"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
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
  Pencil,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  WifiOff,
  X,
} from "lucide-react";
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
import { formatDateTimeVi, formatDateVi } from "@/lib/utils";
import { FeeEditModal } from "@/components/fees/FeeEditModal";
import type {
  FeeCategory,
  FeeEntryView,
  FeeHoles,
  FeePeriodOverview,
} from "@/types/domain";

interface Props {
  initialOverview: FeePeriodOverview;
  employeeId: string;
  currentUserId?: string;
  cdCode: string | null;
  fullName: string;
  canSignSelf: boolean;
  canManageFees?: boolean;
  isSecretary: boolean;
  todayIso: string;
  minDateIso: string;
}

const CATEGORY_PILL_STYLE: Record<FeeCategory, string> = {
  daily: "bg-[#e7f5ee] text-[#08634e] border-[#bfe3d1]",
  booking: "bg-[#eef2ff] text-[#3730a3] border-[#c7d2fe]",
  night: "bg-[#fff4d6] text-[#92400e] border-[#fde68a]",
  booking_night: "bg-purple-50 text-purple-900 border-purple-200",
};

const QUICK_VOID_REASONS = [
  "Chọn nhầm số hố",
  "Quên tích Booking / Đèn đêm",
  "Bấm trùng lượt",
  "Chọn nhầm ngày phục vụ",
];

const INITIAL_VISIBLE_ENTRIES = 15;

export function MyFeeSigningPanel({
  initialOverview,
  employeeId,
  currentUserId,
  cdCode,
  fullName,
  canSignSelf,
  canManageFees = false,
  isSecretary,
  todayIso,
  minDateIso,
}: Props) {
  const [overview, setOverview] = useState<FeePeriodOverview>(initialOverview);
  const [periodCode, setPeriodCode] = useState<string>(initialOverview.periodCode);
  const [loadingPeriod, setLoadingPeriod] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string>(
    initialOverview.selectedDate ??
      resolveDefaultFeeSelectedDate(initialOverview, todayIso)
  );
  const [viewAllDays, setViewAllDays] = useState<boolean>(
    initialOverview.selectedDate === null
  );
  const [loadingDayEntries, setLoadingDayEntries] = useState<boolean>(false);
  const [remoteBdcDuplicateCount, setRemoteBdcDuplicateCount] =
    useState<number>(0);
  const [remoteBdcDuplicateCdCodes, setRemoteBdcDuplicateCdCodes] = useState<
    string[]
  >([]);

  const [isBookingChecked, setIsBookingChecked] = useState<boolean>(false);
  const [isNightChecked, setIsNightChecked] = useState<boolean>(false);
  const category: FeeCategory =
    isBookingChecked && isNightChecked
      ? "booking_night"
      : isBookingChecked
        ? "booking"
        : isNightChecked
          ? "night"
          : "daily";
  const [feeDate, setFeeDate] = useState<string>(todayIso);
  const [holes, setHoles] = useState<FeeHoles>(18);
  const [note, setNote] = useState<string>("");
  const [guestName, setGuestName] = useState<string>("");
  const [bdcLast4, setBdcLast4] = useState<string>("");
  const [cartNumber, setCartNumber] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBdcChecking, setConfirmBdcChecking] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [showAllEntries, setShowAllEntries] = useState(false);
  const [showVoidedEntries, setShowVoidedEntries] = useState(false);

  const [voidTarget, setVoidTarget] = useState<FeeEntryView | null>(null);
  const [voidReason, setVoidReason] = useState<string>("");
  const [voidSubmitting, setVoidSubmitting] = useState<boolean>(false);
  const [editTarget, setEditTarget] = useState<FeeEntryView | null>(null);

  const [offlineQueue, setOfflineQueue] = useState<OfflineFeeItem[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  // Khởi tạo null để tránh lệch SSR/client hydration với Date.now(); cập nhật ngay sau mount
  const [nowMs, setNowMs] = useState<number | null>(null);

  const refreshSeqRef = useRef(0);
  const dayFetchSeqRef = useRef(0);
  const periodCodeRef = useRef(initialOverview.periodCode);
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const viewAllDaysRef = useRef(viewAllDays);
  viewAllDaysRef.current = viewAllDays;
  const submitLockRef = useRef(false);
  const pendingRequestIdRef = useRef<string | null>(null);
  periodCodeRef.current = periodCode;

  const yesterdayIso = useMemo(() => addDaysIso(todayIso, -1), [todayIso]);
  const isLocked = overview.periodRecord.status === "locked";
  const isCurrentPeriod = periodCode === initialOverview.periodCode;
  const mySummary = overview.byCaddie[0] ?? null;

  const activeEntries = useMemo(
    () => overview.entries.filter((e) => !e.isVoided),
    [overview.entries]
  );
  const voidedCount = useMemo(
    () => overview.entries.filter((e) => e.isVoided).length,
    [overview.entries]
  );
  const displayedEntries = useMemo(
    () => (showVoidedEntries ? overview.entries : activeEntries),
    [activeEntries, overview.entries, showVoidedEntries]
  );
  const visibleEntries = showAllEntries
    ? displayedEntries
    : displayedEntries.slice(0, INITIAL_VISIBLE_ENTRIES);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const hasActiveSelfVoidCandidate = useMemo(
    () =>
      nowMs !== null &&
      activeEntries.some(
        (e) => (e.canVoid || e.canEdit) && isWithinSelfVoidWindow(e.createdAt, nowMs)
      ),
    [activeEntries, nowMs]
  );

  // Refresh remaining minutes counter only while at least one entry is within the 15-min window
  useEffect(() => {
    if (!hasActiveSelfVoidCandidate) return undefined;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [hasActiveSelfVoidCandidate]);

  const sameDayEntries = useMemo(
    () => activeEntries.filter((e) => e.feeDate === feeDate),
    [activeEntries, feeDate]
  );
  const sameDayOffline = useMemo(
    () => offlineQueue.filter((item) => item.payload.feeDate === feeDate),
    [feeDate, offlineQueue]
  );
  // Dùng trực tiếp dailyByDate toàn kỳ để luôn chính xác kể cả khi chọn ký bù ngày khác ngày đang xem
  const sameDayServerFee = mySummary?.dailyByDate[feeDate] ?? 0;
  const sameDayServerHoles = Math.round(sameDayServerFee * 18);
  const sameDayServerEntryCount =
    overview.byDate?.[feeDate]?.entryCount ?? sameDayEntries.length;
  const sameDayTotalCount = sameDayServerEntryCount + sameDayOffline.length;
  const sameDayTotalHoles =
    sameDayServerHoles +
    sameDayOffline.reduce((acc, item) => acc + item.payload.holes, 0);
  const sameDayTotalFee =
    Math.round(
      (sameDayServerFee +
        sameDayOffline.reduce((acc, item) => acc + item.payload.holes / 18, 0)) *
        100
    ) / 100;

  const anomalyReport = useMemo(
    () => detectFeeAnomalies(overview.entries),
    [overview.entries]
  );

  const selectedOpt =
    FEE_HOLE_OPTIONS.find((o) => o.holes === holes) ?? FEE_HOLE_OPTIONS[1];

  const projectedDailyFee =
    Math.round((sameDayTotalFee + selectedOpt.feeValue) * 100) / 100;
  const projectedDailyHoles = sameDayTotalHoles + selectedOpt.holes;
  const isHighDailyFeeWarning = projectedDailyFee >= HIGH_DAILY_FEE_THRESHOLD;

  const bdcTrimmed = bdcLast4.trim();

  // Kiểm tra trùng mã BDC xuyên toàn sân trong đúng ngày feeDate
  useEffect(() => {
    if (confirmOpen) return undefined;
    setRemoteBdcDuplicateCount(0);
    setRemoteBdcDuplicateCdCodes([]);
    if (!bdcTrimmed || !/^\d{1,4}$/.test(bdcTrimmed) || !feeDate || !isOnline) {
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          checkBdc: bdcTrimmed,
          feeDate,
        });
        const res = await fetch(`/api/fees?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: { duplicateCount?: number; duplicateCdCodes?: string[] };
        };
        if (!controller.signal.aborted) {
          setRemoteBdcDuplicateCount(json.data?.duplicateCount ?? 0);
          setRemoteBdcDuplicateCdCodes(
            Array.isArray(json.data?.duplicateCdCodes)
              ? json.data.duplicateCdCodes
              : []
          );
        }
      } catch {
        // Ignore aborted or offline
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [bdcTrimmed, feeDate, isOnline, confirmOpen]);

  // Quét trực tiếp 1 lượt trùng BDC xuyên toàn sân ngay khi mở modal Xác nhận ký fee
  // để không bỏ sót lượt vừa ký từ CD khác hoặc trường hợp bấm Ký ngay sau khi gõ BDC.
  useEffect(() => {
    if (
      !confirmOpen ||
      !bdcTrimmed ||
      !/^\d{1,4}$/.test(bdcTrimmed) ||
      !feeDate ||
      !isOnline
    ) {
      setConfirmBdcChecking(false);
      return undefined;
    }
    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2500);
    setConfirmBdcChecking(true);
    (async () => {
      try {
        const params = new URLSearchParams({
          checkBdc: bdcTrimmed,
          feeDate,
        });
        const res = await fetch(`/api/fees?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: { duplicateCount?: number; duplicateCdCodes?: string[] };
        };
        if (!cancelled) {
          setRemoteBdcDuplicateCount(json.data?.duplicateCount ?? 0);
          setRemoteBdcDuplicateCdCodes(
            Array.isArray(json.data?.duplicateCdCodes)
              ? json.data.duplicateCdCodes
              : []
          );
        }
      } catch {
        // Fail-open: mạng chậm / timeout / offline không chặn CD xác nhận ký fee
      } finally {
        window.clearTimeout(timeoutId);
        if (!cancelled) {
          setConfirmBdcChecking(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
      setConfirmBdcChecking(false);
    };
  }, [confirmOpen, bdcTrimmed, feeDate, isOnline]);

  const duplicateBdcMatchesCount = useMemo(() => {
    if (!bdcTrimmed) return 0;
    const inServer = sameDayEntries.filter(
      (e) => (e.bdcLast4 ?? "").trim() === bdcTrimmed
    ).length;
    const inOffline = sameDayOffline.filter(
      (item) => (item.payload.bdcLast4 ?? "").trim() === bdcTrimmed
    ).length;
    return Math.max(inServer + inOffline, remoteBdcDuplicateCount + inOffline);
  }, [bdcTrimmed, remoteBdcDuplicateCount, sameDayEntries, sameDayOffline]);

  const { duplicateBdcCdLabel, isOnlySelfDuplicateBdc } = useMemo(() => {
    if (!bdcTrimmed) return { duplicateBdcCdLabel: "", isOnlySelfDuplicateBdc: false };
    const cdSet = new Set<string>(remoteBdcDuplicateCdCodes);
    if (cdSet.size === 0) {
      for (const e of sameDayEntries) {
        if ((e.bdcLast4 ?? "").trim() === bdcTrimmed) {
          const code = (e.employeeCdCode ?? e.cdCodeSnapshot ?? cdCode ?? "").trim();
          if (code) cdSet.add(code);
        }
      }
    }
    const list = Array.from(cdSet);
    if (list.length === 0) {
      return { duplicateBdcCdLabel: "", isOnlySelfDuplicateBdc: false };
    }
    const selfNorm = (cdCode ?? "").trim();
    const onlySelf = Boolean(selfNorm) && list.length === 1 && list[0] === selfNorm;
    return {
      duplicateBdcCdLabel: list.map((c) => `CD ${c}`).join(", "),
      isOnlySelfDuplicateBdc: onlySelf,
    };
  }, [bdcTrimmed, cdCode, remoteBdcDuplicateCdCodes, sameDayEntries]);

  const selectedDaySummary = useMemo(() => {
    if (viewAllDays || !selectedDate) return null;
    const dayBucket = overview.byDate?.[selectedDate];
    return {
      feeDate: selectedDate,
      dailyFee: mySummary?.dailyByDate[selectedDate] ?? dayBucket?.dailyFee ?? 0,
      bookingFee:
        mySummary?.bookingByDate[selectedDate] ?? dayBucket?.bookingFee ?? 0,
      nightFee: mySummary?.nightByDate[selectedDate] ?? dayBucket?.nightFee ?? 0,
      totalHoles: dayBucket?.totalHoles ?? 0,
      entryCount: dayBucket?.entryCount ?? 0,
    };
  }, [mySummary, overview.byDate, selectedDate, viewAllDays]);

  const refreshOverview = useCallback(
    async (
      targetPeriod: string = periodCodeRef.current,
      targetSelectedDate?: string | "all"
    ) => {
      const seq = ++refreshSeqRef.current;
      dayFetchSeqRef.current += 1;
      const isSwitchingPeriod = targetPeriod !== periodCodeRef.current;
      if (isSwitchingPeriod) {
        setShowAllEntries(false);
        setShowVoidedEntries(false);
      }
      let effectiveSelected = targetSelectedDate;
      if (effectiveSelected === undefined) {
        if (isSwitchingPeriod) {
          const [y, m] = targetPeriod.split("-").map(Number);
          const startYear = m === 1 ? y - 1 : y;
          const startMonth = m === 1 ? 12 : m - 1;
          const nextStart = `${startYear}-${String(startMonth).padStart(2, "0")}-26`;
          const nextEnd = `${y}-${String(m).padStart(2, "0")}-25`;
          effectiveSelected = resolveDefaultFeeSelectedDate(
            { startDate: nextStart, endDate: nextEnd },
            todayIso
          );
        } else {
          effectiveSelected = viewAllDaysRef.current
            ? "all"
            : selectedDateRef.current;
        }
      }
      setLoadingPeriod(true);
      try {
        const params = new URLSearchParams({
          periodCode: targetPeriod,
          employeeId,
          selectedDate: effectiveSelected,
        });
        const res = await fetch(`/api/fees?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (seq !== refreshSeqRef.current) return;
        if (res.ok && json.data) {
          const next = json.data as FeePeriodOverview;
          setOverview(next);
          setPeriodCode(targetPeriod);
          if (effectiveSelected === "all") {
            setViewAllDays(true);
          } else if (next.selectedDate) {
            setSelectedDate(next.selectedDate);
            setViewAllDays(false);
          }
          setNowMs(Date.now());
        } else if (!res.ok) {
          setFeedback({
            type: "error",
            text: json.error || "Không thể tải dữ liệu kỳ fee.",
          });
        }
      } catch {
        if (seq !== refreshSeqRef.current) return;
        setFeedback({
          type: "error",
          text: "Không thể kết nối để tải dữ liệu kỳ fee.",
        });
      } finally {
        if (seq === refreshSeqRef.current) {
          setLoadingPeriod(false);
        }
      }
    },
    [employeeId, todayIso]
  );

  const handleSelectDate = useCallback(
    async (dateIso: string) => {
      if (!dateIso) return;
      setSelectedDate(dateIso);
      setViewAllDays(false);
      setShowAllEntries(false);
      if (dateIso < overview.startDate || dateIso > overview.endDate) {
        const parts = dateIso.split("-").map(Number);
        const day = parts[2] ?? 1;
        const month = parts[1] ?? 1;
        const year = parts[0] ?? 2026;
        const targetYear = day >= 26 && month === 12 ? year + 1 : year;
        const targetMonth = day >= 26 ? (month === 12 ? 1 : month + 1) : month;
        const targetPeriod = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;
        await refreshOverview(targetPeriod, dateIso);
        return;
      }
      const seq = ++dayFetchSeqRef.current;
      setLoadingDayEntries(true);
      try {
        const params = new URLSearchParams({
          dayOnly: "1",
          periodCode: periodCodeRef.current,
          employeeId,
          feeDate: dateIso,
        });
        const res = await fetch(`/api/fees?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (seq !== dayFetchSeqRef.current) return;
        if (res.ok && json.data) {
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
        }
      } catch {
        // Ignore transient network errors
      } finally {
        if (seq === dayFetchSeqRef.current) {
          setLoadingDayEntries(false);
        }
      }
    },
    [employeeId, overview.endDate, overview.startDate, refreshOverview]
  );

  const handleToggleViewAllDays = async () => {
    if (viewAllDays) {
      const target =
        selectedDate || resolveDefaultFeeSelectedDate(overview, todayIso);
      await handleSelectDate(target);
    } else {
      await refreshOverview(periodCodeRef.current, "all");
    }
  };

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await flushOfflineFeeQueue(fetch, currentUserId);
      setOfflineQueue(readOfflineFeeQueue(currentUserId));
      if (res.authRequired) {
        setFeedback({
          type: "error",
          text: "Phiên đăng nhập đã hết hạn. Lượt ký ngoại tuyến vẫn được giữ an toàn — vui lòng đăng nhập lại để đồng bộ.",
        });
      } else if (res.synced > 0) {
        setFeedback({
          type: "success",
          text: `Đã đồng bộ thành công ${res.synced} lượt ký fee ngoại tuyến.`,
        });
        await refreshOverview(periodCodeRef.current);
      }
    } finally {
      setSyncing(false);
    }
  }, [currentUserId, refreshOverview]);

  useEffect(() => {
    setOfflineQueue(readOfflineFeeQueue(currentUserId));
    if (typeof window !== "undefined") {
      setIsOnline(window.navigator.onLine);
      const onOnline = () => {
        setIsOnline(true);
        void handleSync();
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
  }, [currentUserId, handleSync]);

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;
    setFeedback(null);
    pendingRequestIdRef.current = createClientRequestId();
    setConfirmOpen(true);
  };

  const executeSign = async () => {
    if (submitting || submitLockRef.current) return;
    submitLockRef.current = true;
    setConfirmOpen(false);
    setFeedback(null);

    const clientRequestId = pendingRequestIdRef.current ?? createClientRequestId();
    pendingRequestIdRef.current = null;
    const payload = {
      employeeId,
      cdCode: cdCode ?? undefined,
      feeDate,
      feeCategory: category,
      holes,
      note: note.trim() || null,
      guestName: guestName.trim() || null,
      bdcLast4: bdcLast4.trim() || null,
      cartNumber: cartNumber.trim() || null,
      clientRequestId,
    };

    const label = `CD ${cdCode ?? ""} · ${fullName}`;

    if (typeof window !== "undefined" && !window.navigator.onLine) {
      const next = enqueueOfflineFeeItem(
        {
          clientRequestId,
          employeeLabel: label,
          createdAt: new Date().toISOString(),
          payload,
        },
        currentUserId
      );
      setOfflineQueue(next);
      setNote("");
      setGuestName("");
      setBdcLast4("");
      setCartNumber("");
      setIsBookingChecked(false);
      setIsNightChecked(false);
      submitLockRef.current = false;
      setFeedback({
        type: "info",
        text: `Đang ngoại tuyến: đã lưu tạm lượt ký ${selectedOpt.label} (${selectedOpt.shortFee} fee). Tự động gửi khi có mạng.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/fees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status >= 500) {
        const next = enqueueOfflineFeeItem(
          {
            clientRequestId,
            employeeLabel: label,
            createdAt: new Date().toISOString(),
            payload,
          },
          currentUserId
        );
        setOfflineQueue(next);
        setFeedback({
          type: "info",
          text: "Máy chủ tạm gián đoạn: đã lưu tạm lượt ký fee vào máy để tự đồng bộ lại.",
        });
        return;
      }
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        warnings?: string[];
      };
      if (!res.ok) {
        throw new Error(json.error || "Không thể ghi nhận ký fee");
      }
      setNote("");
      setGuestName("");
      setBdcLast4("");
      setCartNumber("");
      setIsBookingChecked(false);
      setIsNightChecked(false);
      const signedDesc =
        category === "daily"
          ? "Fee thường"
          : `1 lượt fee (Đánh dấu: ${FEE_CATEGORY_META[category].shortLabel})`;
      const serverWarnings = Array.isArray(json.warnings) ? json.warnings : [];
      setFeedback({
        type: serverWarnings.length > 0 ? "info" : "success",
        text:
          serverWarnings.length > 0
            ? `Đã ký ${signedDesc} · ${selectedOpt.label} (${selectedOpt.shortFee} fee) ngày ${formatDateVi(feeDate)}. ${serverWarnings.join(" ")}`
            : `Đã ký ${signedDesc} · ${selectedOpt.label} (${selectedOpt.shortFee} fee) ngày ${formatDateVi(feeDate)}. Nếu bấm nhầm, bạn có thể tự sửa hoặc hủy trong vòng ${SELF_VOID_WINDOW_MINUTES} phút.`,
      });
      await refreshOverview(periodCodeRef.current);
    } catch (err) {
      if (err instanceof TypeError) {
        const next = enqueueOfflineFeeItem(
          {
            clientRequestId,
            employeeLabel: label,
            createdAt: new Date().toISOString(),
            payload,
          },
          currentUserId
        );
        setOfflineQueue(next);
        setFeedback({
          type: "info",
          text: "Mất kết nối mạng: đã lưu tạm lượt ký fee vào máy.",
        });
      } else {
        setFeedback({
          type: "error",
          text: err instanceof Error ? err.message : "Không thể ghi nhận ký fee",
        });
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || voidSubmitting || voidReason.trim().length < 3) return;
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
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Không thể hủy lượt ký fee");
      }
      setVoidTarget(null);
      setVoidReason("");
      setFeedback({
        type: "success",
        text: "Đã hủy lượt ký nhầm và lưu vết vào Nhật ký hệ thống.",
      });
      await refreshOverview(periodCodeRef.current);
    } catch (err) {
      setVoidTarget(null);
      setVoidReason("");
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể hủy lượt ký fee",
      });
      await refreshOverview(periodCodeRef.current);
    } finally {
      setVoidSubmitting(false);
    }
  };

  if (isSecretary && !canSignSelf) {
    return (
      <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f0f7f2] text-[#08634e] flex items-center justify-center shrink-0">
            <ReceiptText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#15342d]">
              Bảng tổng hợp Ký fee ({overview.periodLabel})
            </h2>
            <p className="text-xs text-[#536d64] mt-0.5">
              Vai trò <strong>Thư ký Bộ phận</strong> chỉ xem tổng hợp &amp; xuất file Excel 3 bảng toàn bộ phận, không thực hiện tự ký fee.
            </p>
          </div>
        </div>
        <Link
          href="/admin/fees"
          className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#08634e] text-white text-xs font-bold hover:bg-[#0f4c3a] shrink-0"
        >
          Mở bảng Ký fee →
        </Link>
      </section>
    );
  }

  return (
    <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-2xs space-y-4">
      {/* Header + Period Switcher */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#e5f4df] text-[#08634e] flex items-center justify-center shrink-0">
              <ReceiptText className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#15342d]">
                Ký fee cá nhân · {overview.periodLabel}
              </h2>
              <p className="text-xs font-mono text-[#536d64]">
                Chu kỳ {overview.rangeLabel}
              </p>
            </div>
          </div>
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
              isLocked
                ? "bg-rose-100 text-rose-800"
                : "bg-[#e3f5ea] text-[#08634e]"
            }`}
          >
            {isLocked ? "Kỳ đã khóa chốt" : "Kỳ đang mở"}
          </span>
        </div>

        {/* Period Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-[#f4f8f5] border border-[#dce9e1]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loadingPeriod}
              onClick={() => void refreshOverview(shiftFeePeriodKey(periodCode, -1))}
              className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#cfe5d8] text-xs font-semibold text-[#15342d] hover:bg-[#eaf4ee] disabled:opacity-50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Kỳ trước
            </button>
            <button
              type="button"
              disabled={loadingPeriod}
              onClick={() => void refreshOverview(shiftFeePeriodKey(periodCode, 1))}
              className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#cfe5d8] text-xs font-semibold text-[#15342d] hover:bg-[#eaf4ee] disabled:opacity-50 cursor-pointer"
            >
              Kỳ sau
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {!isCurrentPeriod ? (
            <button
              type="button"
              disabled={loadingPeriod}
              onClick={() => void refreshOverview(initialOverview.periodCode)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#08634e] text-white text-xs font-bold hover:bg-[#0f4c3a] disabled:opacity-50 cursor-pointer"
            >
              Về kỳ hiện tại
            </button>
          ) : (
            <span className="text-[11px] text-[#536d64] px-2">
              {loadingPeriod ? "Đang tải..." : "Đang xem kỳ hiện tại"}
            </span>
          )}
        </div>
      </div>

      {/* Offline Banner */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <span className="inline-flex items-center gap-1.5">
            {!isOnline ? (
              <WifiOff className="w-4 h-4 shrink-0" />
            ) : (
              <CloudOff className="w-4 h-4 shrink-0" />
            )}
            {!isOnline
              ? "Đang ngoại tuyến — lượt ký sẽ lưu tạm và tự đồng bộ."
              : `Có ${offlineQueue.length} lượt ký đang chờ đồng bộ.`}
          </span>
          {isOnline && offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-700 text-white font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
              Đồng bộ
            </button>
          )}
        </div>
      )}

      {/* 3 Personal Summary Cards (Lũy kế Kỳ) */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#536d64]">
          Lũy kế toàn kỳ {overview.periodLabel}
        </p>
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-[#fef9c3] border border-amber-300/70 p-3">
            <p className="text-[11px] text-[#854d0e] font-bold">
              Tổng Fee hàng ngày
            </p>
            <p className="text-lg font-bold font-mono text-[#854d0e] mt-0.5">
              {formatFeeNumber(mySummary?.dailyTotal ?? 0)}{" "}
              <span className="text-[11px] font-normal block sm:inline">
                ({mySummary?.totalHoles ?? 0} hố)
              </span>
            </p>
          </div>
          <div className="rounded-xl bg-[#f4f6ff] border border-indigo-100 p-3">
            <p className="text-[11px] text-indigo-800 font-semibold">
              Fee Booking (1 lượt/lần)
            </p>
            <p className="text-lg font-bold font-mono text-indigo-800 mt-0.5">
              {formatFeeNumber(mySummary?.bookingTotal ?? 0)}
            </p>
          </div>
          <div className="rounded-xl bg-[#fffaf0] border border-amber-200/80 p-3">
            <p className="text-[11px] text-amber-800 font-semibold">
              Fee Đèn đêm (1 lượt/lần)
            </p>
            <p className="text-lg font-bold font-mono text-amber-800 mt-0.5">
              {formatFeeNumber(mySummary?.nightTotal ?? 0)}
            </p>
          </div>
        </div>
      </div>

      {/* Thanh lịch cột ngày cá nhân 26 → 25 (nhìn rõ ngày nào đi bao nhiêu fee) */}
      <div className="rounded-2xl border border-[#dce9e1] bg-[#f8fbf9] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#15342d]">
            <Calendar className="w-4 h-4 text-[#08634e] shrink-0" />
            <span>Bảng cột Fee theo ngày (26 → 25)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              disabled={loadingDayEntries || loadingPeriod}
              onClick={() => void handleSelectDate(todayIso)}
              className={`px-2.5 py-1 rounded-full font-bold border cursor-pointer transition ${
                !viewAllDays && selectedDate === todayIso
                  ? "bg-[#08634e] text-white border-[#08634e]"
                  : "bg-white border-[#cfe5d8] text-[#31594c]"
              }`}
            >
              Hôm nay
            </button>
            <button
              type="button"
              disabled={loadingDayEntries || loadingPeriod}
              onClick={() => void handleToggleViewAllDays()}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold border cursor-pointer transition ${
                viewAllDays
                  ? "bg-amber-600 text-white border-amber-600"
                  : "bg-white border-[#cfe5d8] text-[#31594c]"
              }`}
            >
              <Layers className="w-3 h-3" />
              {viewAllDays ? "Đang xem cả kỳ" : "Xem gộp cả kỳ"}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-stretch gap-1.5 min-w-full">
            {overview.dates.map((d) => {
              const dayVal = mySummary?.dailyByDate[d.iso] ?? 0;
              const hasBooking = (mySummary?.bookingByDate[d.iso] ?? 0) > 0;
              const hasNight = (mySummary?.nightByDate[d.iso] ?? 0) > 0;
              const isSelected = !viewAllDays && selectedDate === d.iso;
              const isToday = d.iso === todayIso;
              return (
                <button
                  key={d.iso}
                  type="button"
                  disabled={loadingDayEntries || loadingPeriod}
                  onClick={() => void handleSelectDate(d.iso)}
                  title={`Fee ngày ${formatDateVi(d.iso)}: ${formatFeeNumber(dayVal)} fee`}
                  className={`min-w-[46px] flex-1 rounded-xl border px-1 py-1.5 text-center transition cursor-pointer flex flex-col items-center justify-between gap-0.5 ${
                    isSelected
                      ? "bg-[#08634e] text-white border-[#08634e] shadow-xs ring-2 ring-[#08634e]/25"
                      : isToday
                        ? "bg-[#edf8f2] text-[#15342d] border-[#08634e]/50"
                        : dayVal > 0
                          ? "bg-[#fffdf2] text-[#15342d] border-amber-200"
                          : "bg-white text-[#536d64] border-[#e3ede7]"
                  }`}
                >
                  <span className="text-[10px] font-mono font-bold leading-none">
                    {String(d.day).padStart(2, "0")}
                  </span>
                  <span
                    className={`text-xs font-mono font-extrabold leading-tight ${
                      isSelected
                        ? "text-[#f6e2b3]"
                        : dayVal > 0
                          ? "text-[#b45309]"
                          : "text-stone-300"
                    }`}
                  >
                    {dayVal > 0 ? formatFeeNumber(dayVal) : "—"}
                  </span>
                  <span className="flex items-center justify-center gap-0.5 h-2">
                    {hasBooking && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-indigo-500"
                        title="Có Booking"
                      />
                    )}
                    {hasNight && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-amber-500"
                        title="Có Đèn đêm"
                      />
                    )}
                    {!hasBooking && !hasNight && isToday && (
                      <span
                        className={`text-[8px] font-bold leading-none ${
                          isSelected ? "text-emerald-100" : "text-[#08634e]"
                        }`}
                      >
                        H.nay
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {selectedDaySummary && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#e3ede7] text-xs">
            <div className="text-[#15342d]">
              <strong>Fee ngày {formatDateVi(selectedDaySummary.feeDate)}:</strong>{" "}
              <strong className="font-mono text-[#b45309]">
                {formatFeeNumber(selectedDaySummary.dailyFee)} fee
              </strong>{" "}
              <span className="text-[#536d64]">
                ({selectedDaySummary.totalHoles} hố · {selectedDaySummary.entryCount} lượt
                {selectedDaySummary.bookingFee > 0
                  ? ` · Booking: ${formatFeeNumber(selectedDaySummary.bookingFee)}`
                  : ""}
                {selectedDaySummary.nightFee > 0
                  ? ` · Đèn đêm: ${formatFeeNumber(selectedDaySummary.nightFee)}`
                  : ""}
                )
              </span>
            </div>
            {canSignSelf &&
              !isLocked &&
              selectedDaySummary.feeDate >= minDateIso &&
              selectedDaySummary.feeDate <= todayIso &&
              selectedDaySummary.feeDate !== feeDate && (
                <button
                  type="button"
                  onClick={() => setFeeDate(selectedDaySummary.feeDate)}
                  className="px-2.5 py-1 rounded-lg bg-sky-100 text-sky-900 font-bold text-[11px] hover:bg-sky-200 cursor-pointer"
                >
                  Chọn ký cho ngày {formatDateVi(selectedDaySummary.feeDate)}
                </button>
              )}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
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
            aria-label="Đóng"
            className="shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Self-Signing Form */}
      {canSignSelf && !isLocked ? (
        <form
          onSubmit={handleOpenConfirm}
          className="rounded-2xl border border-[#dce9e1] bg-[#f8fbf9] p-3.5 sm:p-4 space-y-3.5"
        >
          {/* Mặc định tính vào Fee hàng ngày + 2 dấu tích lớn Booking & Đèn đêm */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#15342d] block">
              <span className="text-[#08634e] font-bold">Fee hàng ngày</span>{" "}
              tính theo số hố. Riêng{" "}
              <span className="text-indigo-800 font-bold">Booking</span> &amp;{" "}
              <span className="text-amber-800 font-bold">Đèn đêm</span> mỗi lần
              ký luôn tính cố định{" "}
              <span className="font-bold">1 lượt (18h)</span> — đi 2 lượt thì
              nhập 2 lần:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={isBookingChecked}
                onClick={() => setIsBookingChecked((prev) => !prev)}
                className={`min-h-[60px] px-3.5 py-2.5 rounded-xl border-2 text-left transition flex items-center gap-3 cursor-pointer ${
                  isBookingChecked
                    ? "bg-[#eef2ff] text-[#1e1b4b] border-indigo-600 ring-2 ring-indigo-500/20 shadow-2xs"
                    : "bg-white text-[#15342d] border-[#cfe5d8] hover:border-indigo-400"
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                    isBookingChecked
                      ? "bg-indigo-600 border-indigo-600 text-white"
                      : "bg-white border-indigo-300 text-transparent"
                  }`}
                  aria-hidden="true"
                >
                  <Check className="w-4.5 h-4.5 stroke-[3]" />
                </span>
                <div>
                  <p className="text-sm font-extrabold leading-tight">
                    Fee Booking
                  </p>
                  <p className="text-[11px] text-[#536d64] mt-0.5">
                    {isBookingChecked
                      ? "Đang chọn · Bảng Booking tính 1 lượt (18h)/lần ký"
                      : "Mỗi lần ký tính 1 lượt (18h) vào bảng Booking"}
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="checkbox"
                aria-checked={isNightChecked}
                onClick={() => setIsNightChecked((prev) => !prev)}
                className={`min-h-[60px] px-3.5 py-2.5 rounded-xl border-2 text-left transition flex items-center gap-3 cursor-pointer ${
                  isNightChecked
                    ? "bg-[#fff8e6] text-[#78350f] border-amber-500 ring-2 ring-amber-500/25 shadow-2xs"
                    : "bg-white text-[#15342d] border-[#cfe5d8] hover:border-amber-400"
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                    isNightChecked
                      ? "bg-amber-600 border-amber-600 text-white"
                      : "bg-white border-amber-400 text-transparent"
                  }`}
                  aria-hidden="true"
                >
                  <Check className="w-4.5 h-4.5 stroke-[3]" />
                </span>
                <div>
                  <p className="text-sm font-extrabold leading-tight">
                    Fee Đèn đêm
                  </p>
                  <p className="text-[11px] text-[#536d64] mt-0.5">
                    {isNightChecked
                      ? "Đang chọn · Bảng Đèn đêm tính 1 lượt (18h)/lần ký"
                      : "Mỗi lần ký tính 1 lượt (18h) vào bảng Đèn đêm"}
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="my-fee-date"
                className="block text-xs font-semibold text-[#15342d]"
              >
                Ngày phục vụ (trong {SELF_SIGN_LOOKBACK_DAYS} ngày gần nhất)
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFeeDate(todayIso)}
                  className={`min-h-[38px] px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer transition ${
                    feeDate === todayIso
                      ? "bg-[#08634e] text-white border-[#08634e]"
                      : "bg-white text-[#15342d] border-[#cfe5d8] hover:bg-[#f0f7f2]"
                  }`}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() => setFeeDate(yesterdayIso)}
                  className={`min-h-[38px] px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer transition ${
                    feeDate === yesterdayIso
                      ? "bg-[#08634e] text-white border-[#08634e]"
                      : "bg-white text-[#15342d] border-[#cfe5d8] hover:bg-[#f0f7f2]"
                  }`}
                >
                  Hôm qua
                </button>
              </div>
              <input
                id="my-fee-date"
                type="date"
                value={feeDate}
                min={minDateIso}
                max={todayIso}
                onChange={(e) => setFeeDate(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>

            <div className="space-y-1.5 sm:flex sm:flex-col sm:justify-end">
              <label
                htmlFor="my-fee-note"
                className="block text-xs font-semibold text-[#15342d]"
              >
                Ghi chú (tùy chọn)
              </label>
              <input
                id="my-fee-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="VD: Ca sáng, sân A-B..."
                className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>
          </div>

          {/* 8 Large Hole Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {FEE_HOLE_OPTIONS.map((opt) => {
              const active = holes === opt.holes;
              return (
                <button
                  key={opt.holes}
                  type="button"
                  onClick={() => setHoles(opt.holes)}
                  className={`min-h-[50px] px-3 py-2 rounded-xl border flex items-center justify-between transition cursor-pointer ${
                    active
                      ? "bg-[#08634e] text-white border-[#08634e] shadow-xs"
                      : "bg-white text-[#15342d] border-[#cfe5d8] hover:bg-[#f0f7f2]"
                  }`}
                >
                  <span className="text-sm font-bold">{opt.label}</span>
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

          {/* Nhắc rõ khi chọn ký bù ngày hôm trước */}
          {feeDate !== todayIso && (
            <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-sky-700 shrink-0" />
              <span>
                Bạn đang chọn <strong>Ký bù cho Fee ngày {formatDateVi(feeDate)}</strong>{" "}
                (khác ngày hôm nay {formatDateVi(todayIso)}).
              </span>
            </div>
          )}

          {/* Cảnh báo >= 3 fee/ngày & trùng số BDC */}
          {isHighDailyFeeWarning && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Cảnh báo ≥ 3 fee/ngày:</strong> Tổng Fee ngày{" "}
                <strong>{formatDateVi(feeDate)}</strong> sau lượt này là{" "}
                <strong>{formatFeeNumber(projectedDailyFee)} fee</strong> (
                {projectedDailyHoles} hố). Trường hợp ký từ 3 fee/ngày trở lên
                rất hiếm — vui lòng kiểm tra kỹ trước khi xác nhận!
              </span>
            </div>
          )}

          {duplicateBdcMatchesCount > 0 && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <span>
                <strong>Cảnh báo trùng số BDC:</strong> Số BDC{" "}
                <strong className="font-mono">{bdcTrimmed}</strong> đã có{" "}
                {duplicateBdcMatchesCount} lượt ký fee khác
                {duplicateBdcCdLabel ? (
                  <>
                    {" "}
                    bởi <strong>{duplicateBdcCdLabel}</strong>
                  </>
                ) : null}{" "}
                trong <strong>Fee ngày {formatDateVi(feeDate)}</strong>. Vui lòng
                kiểm tra lại!
              </span>
            </div>
          )}

          {/* 3 ô thông tin khách / BDC / Số xe ngay trên nút Ký fee */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label
                htmlFor="my-fee-guest-name"
                className="block text-xs font-semibold text-[#15342d]"
              >
                Tên khách
              </label>
              <input
                id="my-fee-guest-name"
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                maxLength={120}
                placeholder="VD: Anh Minh, Mr. Kim..."
                className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="my-fee-bdc-last4"
                className="block text-xs font-semibold text-[#15342d]"
              >
                4 số cuối BDC
              </label>
              <input
                id="my-fee-bdc-last4"
                type="text"
                inputMode="numeric"
                value={bdcLast4}
                onChange={(e) =>
                  setBdcLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
                }
                maxLength={4}
                placeholder="VD: 1234"
                className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="my-fee-cart-number"
                className="block text-xs font-semibold text-[#15342d]"
              >
                Số xe
              </label>
              <input
                id="my-fee-cart-number"
                type="text"
                value={cartNumber}
                onChange={(e) => setCartNumber(e.target.value)}
                maxLength={32}
                placeholder="VD: 12, B05..."
                className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] bg-white text-base sm:text-sm font-mono text-[#15342d] focus:outline-none focus:border-[#08634e]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className={`w-full h-12 rounded-xl text-white text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2 shadow-xs transition cursor-pointer ${
              feeDate !== todayIso
                ? "bg-sky-700 hover:bg-sky-800"
                : "bg-[#08634e] hover:bg-[#0f4c3a]"
            }`}
          >
            <CheckCircle2 className="w-4.5 h-4.5" />
            {submitting
              ? "Đang lưu lượt ký..."
              : category === "daily"
                ? `${feeDate !== todayIso ? "Ký bù" : "Ký"} fee ngày ${formatDateVi(feeDate)} · ${selectedOpt.label} (${selectedOpt.shortFee} fee)`
                : `${feeDate !== todayIso ? "Ký bù" : "Ký"} [${FEE_CATEGORY_META[category].shortLabel}] ngày ${formatDateVi(feeDate)} · ${selectedOpt.label} (${selectedOpt.shortFee} fee)`}
          </button>

          <p className="text-[11px] text-[#536d64] flex items-start gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
            <span>
              Bạn có thể <strong>tự sửa hoặc hủy lượt vừa ký nhầm trong vòng {SELF_VOID_WINDOW_MINUTES} phút</strong> (khi kỳ chưa khóa). Quá {SELF_VOID_WINDOW_MINUTES} phút, vui lòng báo Tổ trưởng hoặc CD Master hỗ trợ.
            </span>
          </p>
        </form>
      ) : isLocked ? (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          Kỳ fee {overview.periodLabel} đã được khóa chốt, không thể ký bổ sung, sửa hoặc hủy lượt ký.
        </div>
      ) : null}

      {/* History entries (inline offline queue + active/voided entries, scoped to selectedDate by default) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#15342d]">
            {viewAllDays
              ? `Lịch sử đã ký toàn kỳ ${overview.periodLabel}`
              : `Lịch sử Fee ngày ${formatDateVi(selectedDate)}`}{" "}
            ({activeEntries.length} lượt hợp lệ
            {offlineQueue.length > 0 ? ` · ${offlineQueue.length} chờ gửi` : ""})
          </p>
          {voidedCount > 0 && (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#536d64] cursor-pointer">
              <input
                type="checkbox"
                checked={showVoidedEntries}
                onChange={(e) => setShowVoidedEntries(e.target.checked)}
                className="rounded border-[#cfe5d8] accent-[#08634e]"
              />
              Hiện lượt đã hủy ({voidedCount})
            </label>
          )}
        </div>

        {loadingDayEntries ? (
          <p className="text-xs text-[#536d64] py-4 text-center rounded-xl bg-[#f8fbf9] border border-[#e8f0eb]">
            Đang tải lượt ký của ngày {formatDateVi(selectedDate)}...
          </p>
        ) : offlineQueue.length === 0 && displayedEntries.length === 0 ? (
          <p className="text-xs text-[#536d64] py-4 text-center rounded-xl bg-[#f8fbf9] border border-[#e8f0eb]">
            {viewAllDays
              ? `Chưa có lượt ký fee nào trong kỳ ${overview.periodLabel}.`
              : `Chưa có lượt ký nào cho Fee ngày ${formatDateVi(selectedDate)}. Bấm vào ngày khác trên bảng 26 → 25 ở trên để xem lại ngày cũ.`}
          </p>
        ) : (
          <div className="divide-y divide-[#e8f0eb] rounded-xl border border-[#e8f0eb] overflow-hidden">
            {/* Pending Offline Queue Items */}
            {offlineQueue.map((item) => {
              const feeVal = item.payload.holes / 18;
              return (
                <div
                  key={item.clientRequestId}
                  className="px-3.5 py-2.5 bg-amber-50/80 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-amber-950">
                        {formatDateVi(item.payload.feeDate)}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-950">
                        Đang chờ mạng để gửi
                      </span>
                      {(item.payload.feeDate < overview.startDate ||
                        item.payload.feeDate > overview.endDate) && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-amber-900 border border-amber-300">
                          Khác kỳ đang xem
                        </span>
                      )}
                      {isBookingFeeCategory(item.payload.feeCategory) && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CATEGORY_PILL_STYLE.booking}`}
                        >
                          + Booking
                        </span>
                      )}
                      {isNightFeeCategory(item.payload.feeCategory) && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CATEGORY_PILL_STYLE.night}`}
                        >
                          + Đèn đêm
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-amber-900/80 truncate">
                      Lưu tạm lúc {formatDateTimeVi(item.createdAt)}
                      {item.payload.note ? ` · ${item.payload.note}` : ""}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-xs px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 shrink-0">
                    {item.payload.holes} hố ({formatFeeNumber(feeVal)})
                  </span>
                </div>
              );
            })}

            {/* Server Entries */}
            {visibleEntries.map((entry) => {
              const isOwnEntry = Boolean(
                currentUserId && entry.recordedBy === currentUserId
              );
              const withinWindow =
                nowMs !== null && isWithinSelfVoidWindow(entry.createdAt, nowMs);
              const isOwnWithinWindow =
                !entry.isVoided &&
                (entry.canVoid || entry.canEdit) &&
                isOwnEntry &&
                withinWindow;
              const remainingMin =
                isOwnWithinWindow && nowMs !== null
                  ? getRemainingSelfVoidMinutes(entry.createdAt, nowMs)
                  : 0;
              const canShowEdit =
                !entry.isVoided &&
                entry.canEdit &&
                (canManageFees || nowMs === null || withinWindow);
              const canShowVoid =
                !entry.isVoided &&
                entry.canVoid &&
                (canManageFees || nowMs === null || withinWindow);
              const backdated = isBackdatedFeeSign(entry.feeDate, entry.createdAt);
              return (
                <div
                  key={entry.id}
                  className={`px-3.5 py-3 flex items-center justify-between gap-2 text-xs ${
                    entry.isVoided ? "bg-stone-50/90 opacity-75" : "bg-white"
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-[#08634e] bg-[#edf8f2] px-2 py-0.5 rounded-md">
                        Fee ngày {formatDateVi(entry.feeDate)}
                      </span>
                      {backdated && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800">
                          Ký bù
                        </span>
                      )}
                      {entry.feeCategory === "daily" ? (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CATEGORY_PILL_STYLE.daily}`}
                        >
                          Fee thường
                        </span>
                      ) : (
                        <>
                          {isBookingFeeCategory(entry.feeCategory) && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CATEGORY_PILL_STYLE.booking}`}
                            >
                              Booking
                            </span>
                          )}
                          {isNightFeeCategory(entry.feeCategory) && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CATEGORY_PILL_STYLE.night}`}
                            >
                              Đèn đêm
                            </span>
                          )}
                        </>
                      )}
                      {entry.isVoided && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                          Đã hủy
                        </span>
                      )}
                    </div>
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
                    <p className="text-[11px] text-[#536d64] truncate">
                      Ký lúc {formatDateTimeVi(entry.createdAt)}
                      {entry.note ? ` · ${entry.note}` : ""}
                    </p>
                    {entry.isVoided && entry.voidReason && (
                      <p className="text-[11px] text-rose-700">
                        Lý do hủy: {entry.voidReason}
                      </p>
                    )}
                    {!entry.isVoided && anomalyReport.byEntryId[entry.id] && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {anomalyReport.byEntryId[entry.id].reasons.includes(
                          "duplicate_bdc"
                        ) && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                            <AlertTriangle className="w-2.5 h-2.5" /> Trùng BDC{" "}
                            {anomalyReport.byEntryId[entry.id].bdcLast4}
                          </span>
                        )}
                        {anomalyReport.byEntryId[entry.id].reasons.includes(
                          "high_daily_fee"
                        ) && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                            <AlertTriangle className="w-2.5 h-2.5" /> ≥3 fee/ngày (
                            {formatFeeNumber(
                              anomalyReport.byEntryId[entry.id].dailyTotalFee ?? 0
                            )}{" "}
                            fee)
                          </span>
                        )}
                      </div>
                    )}
                    {(canShowEdit || canShowVoid) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {canShowEdit && (
                          <button
                            type="button"
                            onClick={() => setEditTarget(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#bfe3d1] bg-[#edf8f2] text-[#08634e] text-[11px] font-bold hover:bg-[#dcf2e6] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Sửa
                          </button>
                        )}
                        {canShowVoid && (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidTarget(entry);
                              setVoidReason("");
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-bold hover:bg-rose-100 cursor-pointer"
                          >
                            {isOwnWithinWindow && !canManageFees ? (
                              <>
                                <Clock className="w-3 h-3" />
                                Hủy nhầm (còn {remainingMin}p)
                              </>
                            ) : (
                              <>
                                <Ban className="w-3 h-3" />
                                Hủy lượt
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <span
                    className={`font-mono font-bold text-xs px-2.5 py-1 rounded-lg shrink-0 ${
                      entry.isVoided
                        ? "bg-stone-200 text-stone-600 line-through"
                        : "bg-[#fef9c3] text-[#854d0e]"
                    }`}
                  >
                    {entry.holes} hố ({formatFeeNumber(entry.feeValue)})
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {displayedEntries.length > INITIAL_VISIBLE_ENTRIES && (
          <button
            type="button"
            onClick={() => setShowAllEntries((prev) => !prev)}
            className="w-full min-h-[42px] rounded-xl border border-[#cfe5d8] bg-[#f4f8f5] text-xs font-bold text-[#08634e] hover:bg-[#e7f3ee] cursor-pointer"
          >
            {showAllEntries
              ? "Thu gọn danh sách"
              : viewAllDays
                ? `Xem tất cả (${displayedEntries.length} lượt trong kỳ)`
                : `Xem tất cả (${displayedEntries.length} lượt trong ngày)`}
          </button>
        )}
      </div>

      {/* 1-Tap Sign Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-[#dce9e1] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-[#15342d]">
                Xác nhận lượt ký fee
              </h3>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#f4f8f5] border border-[#dce9e1] p-3.5 text-sm space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-[#536d64]">Ngày phục vụ</span>
                <strong className="font-mono text-[#15342d]">
                  {formatDateVi(feeDate)}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#536d64]">Phân loại</span>
                <strong className="text-[#08634e] text-right">
                  {category === "daily"
                    ? "Fee thường (tính theo số hố)"
                    : `${FEE_CATEGORY_META[category].shortLabel} (1 lượt/18h · ngày tính ${selectedOpt.shortFee} fee)`}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#536d64]">Số hố / Hệ số</span>
                <strong className="font-mono text-[#854d0e]">
                  {selectedOpt.label} ({selectedOpt.shortFee} fee)
                </strong>
              </div>
              {guestName.trim() && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#536d64]">Tên khách</span>
                  <strong className="text-[#15342d] text-right">
                    {guestName.trim()}
                  </strong>
                </div>
              )}
              {bdcLast4.trim() && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#536d64]">4 số cuối BDC</span>
                  <strong className="font-mono text-[#15342d]">
                    {bdcLast4.trim()}
                  </strong>
                </div>
              )}
              {cartNumber.trim() && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#536d64]">Số xe</span>
                  <strong className="font-mono text-[#15342d]">
                    {cartNumber.trim()}
                  </strong>
                </div>
              )}
              {note.trim() && (
                <div className="flex justify-between gap-2 pt-1 border-t border-[#dce9e1]">
                  <span className="text-[#536d64]">Ghi chú</span>
                  <span className="text-[#15342d] text-right">{note.trim()}</span>
                </div>
              )}
            </div>

            {isHighDailyFeeWarning && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Cảnh báo ≥ 3 fee/ngày:</strong> Ngày{" "}
                  {formatDateVi(feeDate)} sau lượt này sẽ có tổng{" "}
                  <strong>{formatFeeNumber(projectedDailyFee)} fee</strong> (
                  {projectedDailyHoles} hố). Trường hợp 3 fee/ngày khá hiếm — vui
                  lòng xác nhận đúng thực tế!
                </span>
              </div>
            )}

            {confirmBdcChecking && (
              <div className="p-2.5 rounded-xl bg-stone-50 border border-[#dce9e1] text-xs text-[#536d64] flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#08634e] shrink-0" />
                <span>
                  Đang quét kiểm tra trùng số BDC{" "}
                  <strong className="font-mono">{bdcTrimmed}</strong> trong ngày{" "}
                  {formatDateVi(feeDate)}...
                </span>
              </div>
            )}

            {!confirmBdcChecking && duplicateBdcMatchesCount > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span>
                  {isOnlySelfDuplicateBdc ? (
                    <>
                      <strong>Cảnh báo trùng số BDC:</strong> Số BDC{" "}
                      <strong className="font-mono">{bdcTrimmed}</strong> đã có{" "}
                      <strong>{duplicateBdcMatchesCount} lượt ký fee khác</strong>{" "}
                      của chính bạn (<strong>{duplicateBdcCdLabel}</strong>)
                      trong ngày <strong>{formatDateVi(feeDate)}</strong>. Vui
                      lòng kiểm tra lại để tránh ký trùng (nếu đúng thực tế vẫn
                      bấm xác nhận ký bình thường).
                    </>
                  ) : (
                    <>
                      <strong>Cảnh báo trùng số BDC:</strong> Số BDC{" "}
                      <strong className="font-mono">{bdcTrimmed}</strong> đã có{" "}
                      <strong>{duplicateBdcMatchesCount} lượt ký fee khác</strong>
                      {duplicateBdcCdLabel ? (
                        <>
                          {" "}
                          bởi <strong>{duplicateBdcCdLabel}</strong>
                        </>
                      ) : null}{" "}
                      trong ngày <strong>{formatDateVi(feeDate)}</strong>. Vui
                      lòng kiểm tra lại hoặc báo{" "}
                      <strong>{duplicateBdcCdLabel || "quản lý"}</strong> cùng
                      kiểm tra (trong trường hợp{" "}
                      {duplicateBdcCdLabel ? (
                        <>
                          <strong>{duplicateBdcCdLabel}</strong> nhập nhầm hoặc
                          bạn là người đổi CD cho{" "}
                          <strong>{duplicateBdcCdLabel}</strong>
                        </>
                      ) : (
                        "người trước nhập nhầm hoặc bạn là người đổi CD"
                      )}
                      , vẫn bấm xác nhận ký bình thường).
                    </>
                  )}
                </span>
              </div>
            )}

            {!isHighDailyFeeWarning && sameDayTotalCount > 0 && (
              <div className="p-3 rounded-xl bg-[#f0f7f2] border border-[#cfe5d8] text-xs text-[#31594c] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#08634e] shrink-0 mt-0.5" />
                <span>
                  Ngày {formatDateVi(feeDate)} bạn đã có{" "}
                  <strong>{sameDayTotalCount} lượt ký</strong> ({sameDayTotalHoles} hố ·{" "}
                  {formatFeeNumber(sameDayTotalFee)} fee). Sau lượt này tổng là{" "}
                  <strong>{formatFeeNumber(projectedDailyFee)} fee</strong>.
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="min-h-[46px] rounded-xl border border-[#cfe5d8] bg-white text-sm font-semibold text-[#4b5d56] hover:bg-[#f4f8f5] cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={submitting || confirmBdcChecking}
                onClick={() => void executeSign()}
                className="min-h-[46px] rounded-xl bg-[#08634e] text-white text-sm font-bold hover:bg-[#0f4c3a] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? "Đang lưu..."
                  : confirmBdcChecking
                    ? "Đang kiểm tra BDC..."
                    : "Đồng ý ký ngay"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Fee Modal */}
      {editTarget && (
        <FeeEditModal
          entry={editTarget}
          todayIso={todayIso}
          minDateIso={minDateIso}
          enforceSelfWindow={!canManageFees}
          remainingMinutes={
            nowMs !== null
              ? getRemainingSelfVoidMinutes(editTarget.createdAt, nowMs)
              : SELF_VOID_WINDOW_MINUTES
          }
          onClose={() => setEditTarget(null)}
          onSaved={async (updated, warnings) => {
            setEditTarget(null);
            setFeedback({
              type: warnings.length > 0 ? "info" : "success",
              text:
                warnings.length > 0
                  ? `Đã cập nhật lượt ký Fee ngày ${formatDateVi(updated.feeDate)} (${updated.holes} hố · ${formatFeeNumber(updated.feeValue)} fee). ${warnings.join(" ")}`
                  : `Đã cập nhật lượt ký Fee ngày ${formatDateVi(updated.feeDate)} (${updated.holes} hố · ${formatFeeNumber(updated.feeValue)} fee).`,
            });
            const targetPeriod = getFeePeriodForDate(updated.feeDate).periodCode;
            if (targetPeriod !== periodCodeRef.current) {
              setPeriodCode(targetPeriod);
            }
            const nextDate: string | "all" = viewAllDaysRef.current
              ? "all"
              : updated.feeDate;
            if (!viewAllDaysRef.current && updated.feeDate !== selectedDateRef.current) {
              setSelectedDate(updated.feeDate);
            }
            await refreshOverview(targetPeriod, nextDate);
          }}
        />
      )}

      {/* Self-Void Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleConfirmVoid}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-[#dce9e1] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold">Hủy lượt ký nhầm</h3>
              </div>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#f8fbf9] border border-[#dce9e1] text-xs space-y-1">
              <p className="font-bold text-[#15342d]">
                Ngày {formatDateVi(voidTarget.feeDate)} · {voidTarget.holes} hố (
                {formatFeeNumber(voidTarget.feeValue)} fee)
              </p>
              <p className="text-[#536d64]">
                {FEE_CATEGORY_META[voidTarget.feeCategory].label} · Ký lúc{" "}
                {formatDateTimeVi(voidTarget.createdAt)}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#15342d]">
                Chọn nhanh lý do hủy:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_VOID_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setVoidReason(preset)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                      voidReason === preset
                        ? "bg-rose-700 text-white border-rose-700"
                        : "bg-white border-[#dce9e1] text-[#15342d] hover:bg-rose-50"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                required
                minLength={3}
                maxLength={300}
                placeholder="Hoặc nhập lý do hủy (tối thiểu 3 ký tự)..."
                className="w-full h-11 px-3 rounded-xl border border-[#cfe5d8] text-base sm:text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="min-h-[46px] rounded-xl border border-[#dce9e1] text-sm font-semibold text-[#536d64] hover:bg-[#f8fbf9] cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="submit"
                disabled={voidSubmitting || voidReason.trim().length < 3}
                className="min-h-[46px] rounded-xl bg-rose-700 text-white text-sm font-bold hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
              >
                {voidSubmitting ? "Đang hủy..." : "Xác nhận hủy"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
