"use client";

import { useEffect, useRef } from "react";
import {
  AUTH_SESSION_CHANNEL_NAME,
  AUTH_SESSION_STORAGE_KEY,
} from "@/lib/auth/jwt-expiry";

const REFRESH_BUFFER_MS = 10 * 60 * 1000;
const MIN_TIMER_DELAY_MS = 15 * 1000;
const MAX_TIMER_DELAY_MS = 45 * 60 * 1000;
const RETRY_DELAY_MS = 60 * 1000;
const RACE_RECHECK_DELAY_MS = 2000;
const CROSS_TAB_DEBOUNCE_MS = 30 * 1000;
const LOCK_NAME = "edp-auth-refresh";

interface SharedSessionState {
  expiresAtMs: number;
  refreshedAtMs: number;
}

interface RefreshResponseBody {
  ok?: boolean;
  expiresAtMs?: number | null;
  refreshed?: boolean;
  needsRefresh?: boolean;
  code?: string;
}

function readSharedState(): SharedSessionState | null {
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SharedSessionState>;
    if (
      typeof parsed.expiresAtMs === "number" &&
      Number.isFinite(parsed.expiresAtMs) &&
      typeof parsed.refreshedAtMs === "number" &&
      Number.isFinite(parsed.refreshedAtMs)
    ) {
      return {
        expiresAtMs: parsed.expiresAtMs,
        refreshedAtMs: parsed.refreshedAtMs,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function clearSharedState() {
  try {
    window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function writeSharedState(
  state: SharedSessionState,
  channel: BroadcastChannel | null
) {
  try {
    window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota/privacy failures
  }
  try {
    channel?.postMessage({ type: "session_updated", ...state });
  } catch {
    // Ignore closed channel
  }
}

/**
 * Keeps authenticated PC sessions alive seamlessly across 4-5+ hour shifts
 * by proactively rotating the HttpOnly auth cookie BEFORE JWT expiry using
 * single-flight + Web Locks + BroadcastChannel across all open browser tabs.
 */
export function SessionKeepAlive() {
  const timerRef = useRef<number | null>(null);
  const expiresAtRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const redirectedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let channel: BroadcastChannel | null = null;

    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(AUTH_SESSION_CHANNEL_NAME);
      } catch {
        channel = null;
      }
    }

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const redirectToLogin = (reason: "expired" | "locked" = "expired") => {
      if (redirectedRef.current || cancelled) return;
      redirectedRef.current = true;
      clearTimer();
      clearSharedState();
      const next = `${window.location.pathname}${window.location.search}`;
      const params = new URLSearchParams({ reason });
      if (next && !next.startsWith("/login")) {
        params.set("next", next);
      }
      window.location.assign(`/login?${params.toString()}`);
    };

    const scheduleFromExpiry = (
      expiresAtMs: number | null,
      fallbackDelayMs?: number
    ) => {
      if (cancelled) return;
      clearTimer();
      if (expiresAtMs !== null) {
        expiresAtRef.current = expiresAtMs;
      }
      let delayMs = fallbackDelayMs ?? MAX_TIMER_DELAY_MS;
      if (fallbackDelayMs === undefined && expiresAtMs !== null) {
        const untilRefresh = expiresAtMs - REFRESH_BUFFER_MS - Date.now();
        delayMs = Math.min(
          MAX_TIMER_DELAY_MS,
          Math.max(MIN_TIMER_DELAY_MS, untilRefresh)
        );
      }
      timerRef.current = window.setTimeout(() => {
        void refreshSessionSingleFlight();
      }, delayMs);
    };

    const recheckCookieAfterRace = async (
      previousExpiresAt: number | null
    ): Promise<boolean> => {
      await new Promise((resolve) =>
        window.setTimeout(resolve, RACE_RECHECK_DELAY_MS)
      );
      if (cancelled) return true;
      try {
        const checkRes = await fetch("/api/auth/refresh", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        });
        if (cancelled) return true;
        if (checkRes.ok) {
          const checkBody = (await checkRes.json()) as RefreshResponseBody;
          if (cancelled) return true;
          const nextExp =
            typeof checkBody.expiresAtMs === "number" &&
            Number.isFinite(checkBody.expiresAtMs)
              ? checkBody.expiresAtMs
              : null;
          if (
            nextExp !== null &&
            (!checkBody.needsRefresh ||
              (previousExpiresAt !== null && nextExp > previousExpiresAt))
          ) {
            writeSharedState(
              { expiresAtMs: nextExp, refreshedAtMs: Date.now() },
              channel
            );
            scheduleFromExpiry(nextExp);
            return true;
          }
        }
      } catch {
        scheduleFromExpiry(expiresAtRef.current, RETRY_DELAY_MS);
        return true;
      }
      return false;
    };

    const executeRefreshRequest = async (): Promise<void> => {
      const now = Date.now();
      const shared = readSharedState();
      if (
        shared &&
        now - shared.refreshedAtMs < CROSS_TAB_DEBOUNCE_MS &&
        shared.expiresAtMs - now > REFRESH_BUFFER_MS
      ) {
        scheduleFromExpiry(shared.expiresAtMs);
        return;
      }

      const prevExpiresAt = expiresAtRef.current;
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        cache: "no-store",
        credentials: "same-origin",
      });

      if (cancelled) return;

      if (res.status === 409) {
        // Another tab/request just rotated the token — wait & re-check cookie,
        // and allow one retry POST in case a slow 4G connection has not committed it yet.
        const recovered = await recheckCookieAfterRace(prevExpiresAt);
        if (cancelled) return;
        if (!recovered) {
          const retryRes = await fetch("/api/auth/refresh", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
            cache: "no-store",
            credentials: "same-origin",
          });
          if (cancelled) return;
          if (retryRes.ok) {
            const retryBody = (await retryRes.json()) as RefreshResponseBody;
            if (cancelled) return;
            const retryExp =
              typeof retryBody.expiresAtMs === "number" &&
              Number.isFinite(retryBody.expiresAtMs)
                ? retryBody.expiresAtMs
                : null;
            if (retryExp !== null) {
              writeSharedState(
                { expiresAtMs: retryExp, refreshedAtMs: Date.now() },
                channel
              );
            }
            scheduleFromExpiry(retryExp);
            return;
          }
          if (retryRes.status === 401 || retryRes.status === 403) {
            redirectToLogin(retryRes.status === 403 ? "locked" : "expired");
            return;
          }
          scheduleFromExpiry(expiresAtRef.current, RETRY_DELAY_MS);
        }
        return;
      }

      if (res.status === 403) {
        redirectToLogin("locked");
        return;
      }

      if (res.status === 401) {
        // One defensive re-check in case a sibling tab rotated the cookie a moment earlier.
        const recovered = await recheckCookieAfterRace(prevExpiresAt);
        if (!recovered) {
          redirectToLogin("expired");
        }
        return;
      }

      if (!res.ok) {
        // Transient error (5xx / network) — never force logout; retry shortly.
        scheduleFromExpiry(expiresAtRef.current, RETRY_DELAY_MS);
        return;
      }

      const body = (await res.json()) as RefreshResponseBody;
      const nextExpiresAt =
        typeof body.expiresAtMs === "number" && Number.isFinite(body.expiresAtMs)
          ? body.expiresAtMs
          : null;

      if (nextExpiresAt !== null) {
        writeSharedState(
          { expiresAtMs: nextExpiresAt, refreshedAtMs: Date.now() },
          channel
        );
      }
      scheduleFromExpiry(nextExpiresAt);
    };

    const refreshSessionSingleFlight = async (): Promise<void> => {
      if (cancelled || inFlightRef.current || redirectedRef.current) return;
      inFlightRef.current = true;
      try {
        if (
          typeof navigator !== "undefined" &&
          "locks" in navigator &&
          navigator.locks?.request
        ) {
          await navigator.locks.request(LOCK_NAME, async () => {
            if (cancelled) return;
            await executeRefreshRequest();
          });
        } else {
          await executeRefreshRequest();
        }
      } catch {
        if (!cancelled) {
          scheduleFromExpiry(expiresAtRef.current, RETRY_DELAY_MS);
        }
      } finally {
        inFlightRef.current = false;
      }
    };

    const bootstrap = async () => {
      try {
        const res = await fetch("/api/auth/refresh", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        });
        if (cancelled) return;

        if (res.status === 401) {
          redirectToLogin("expired");
          return;
        }
        if (!res.ok) {
          scheduleFromExpiry(null, RETRY_DELAY_MS);
          return;
        }
        const body = (await res.json()) as RefreshResponseBody;
        const expiresAtMs =
          typeof body.expiresAtMs === "number" && Number.isFinite(body.expiresAtMs)
            ? body.expiresAtMs
            : null;
        expiresAtRef.current = expiresAtMs;

        if (body.needsRefresh) {
          await refreshSessionSingleFlight();
        } else {
          scheduleFromExpiry(expiresAtMs);
        }
      } catch {
        if (!cancelled) {
          scheduleFromExpiry(null, RETRY_DELAY_MS);
        }
      }
    };

    const checkOnWake = () => {
      if (cancelled || redirectedRef.current) return;
      if (document.visibilityState === "hidden") return;
      const exp = expiresAtRef.current;
      if (exp === null || Date.now() >= exp - REFRESH_BUFFER_MS) {
        void refreshSessionSingleFlight();
      } else {
        scheduleFromExpiry(exp);
      }
    };

    if (channel) {
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as
          | Partial<SharedSessionState & { type?: string }>
          | null;
        if (data?.type === "logout") {
          redirectedRef.current = true;
          clearTimer();
          clearSharedState();
          window.location.assign("/login");
          return;
        }
        if (
          data?.type === "session_updated" &&
          typeof data.expiresAtMs === "number" &&
          Number.isFinite(data.expiresAtMs)
        ) {
          scheduleFromExpiry(data.expiresAtMs);
        }
      };
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      // iOS Safari & Android Chrome PWA restore pages from bfcache without re-running mount effects.
      if (event.persisted) {
        checkOnWake();
      }
    };

    document.addEventListener("visibilitychange", checkOnWake);
    window.addEventListener("focus", checkOnWake);
    window.addEventListener("online", checkOnWake);
    window.addEventListener("pageshow", handlePageShow);

    void bootstrap();

    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener("visibilitychange", checkOnWake);
      window.removeEventListener("focus", checkOnWake);
      window.removeEventListener("online", checkOnWake);
      window.removeEventListener("pageshow", handlePageShow);
      channel?.close();
    };
  }, []);

  return null;
}
