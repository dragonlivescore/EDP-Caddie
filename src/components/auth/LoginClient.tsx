"use client";

import { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { getPrimaryRole, ROLE_META } from "@/lib/rbac/permissions";
import type { RoleCode } from "@/types/domain";

interface DemoAccount {
  id: string;
  email: string;
  fullName: string;
  roles: RoleCode[];
  scopedTeamIds: string[];
  cdCode?: string | null;
}

const LOGIN_SUCCEEDED_STORAGE_KEY = "edp_login_just_succeeded_at";
const LOGIN_BOUNCE_WINDOW_MS = 15_000;

function isInsecurePublicHttp(): boolean {
  if (typeof window === "undefined") return false;
  if (window.location.protocol !== "http:") return false;
  const host = window.location.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return false;
  }
  return true;
}

export function LoginClient({
  demoAccounts,
  isSupabaseLive,
  nextPath,
  logoutReason,
}: {
  demoAccounts: DemoAccount[];
  isSupabaseLive: boolean;
  nextPath?: string;
  logoutReason?: "expired" | "locked";
}) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cookieWarning, setCookieWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Nếu trang đang mở bằng http:// trên domain thật, chuyển ngay sang https://
    // để trình duyệt (đặc biệt Safari iOS) chấp nhận lưu cookie Secure.
    if (isInsecurePublicHttp()) {
      window.location.replace(window.location.href.replace(/^http:/i, "https:"));
      return;
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      // Nếu người dùng bấm Back về /login từ bfcache trên iOS Safari, mở lại nút đăng nhập
      if (event.persisted) {
        setLoading(false);
      }
    };
    window.addEventListener("pageshow", handlePageShow);

    let bouncedAfterLogin = false;
    try {
      const rawTs = window.sessionStorage.getItem(LOGIN_SUCCEEDED_STORAGE_KEY);
      if (rawTs) {
        window.sessionStorage.removeItem(LOGIN_SUCCEEDED_STORAGE_KEY);
        const ts = Number(rawTs);
        if (
          !logoutReason &&
          Number.isFinite(ts) &&
          Date.now() - ts <= LOGIN_BOUNCE_WINDOW_MS &&
          Boolean(nextPath)
        ) {
          bouncedAfterLogin = true;
        }
      }
    } catch {
      // Ignore restricted storage errors (e.g. strict Safari/in-app browser)
    }

    if (bouncedAfterLogin) {
      setCookieWarning(
        "Trình duyệt không lưu được phiên đăng nhập (Cookie đang bị chặn). Trên iPhone: vào Cài đặt → Safari → Nâng cao → tắt \"Chặn tất cả cookie\", hoặc mở đường dẫn trực tiếp bằng Safari / Chrome thay vì mở trong Zalo / Messenger."
      );
    } else if (
      typeof navigator !== "undefined" &&
      navigator.cookieEnabled === false
    ) {
      setCookieWarning(
        "Trình duyệt hiện đang tắt Cookie nên không thể giữ phiên đăng nhập. Vui lòng bật Cookie trong phần Cài đặt của Safari / Chrome rồi đăng nhập lại."
      );
    }

    return () => {
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [nextPath, logoutReason]);

  async function submitCredentials(targetId: string, targetPassword: string) {
    if (loading) return;
    if (isInsecurePublicHttp()) {
      window.location.replace(window.location.href.replace(/^http:/i, "https:"));
      return;
    }
    setError(null);
    setCookieWarning(null);
    setLoading(true);
    let navigating = false;
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          identifier: targetId,
          password: targetPassword,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        redirectTo?: string;
        mustChangePassword?: boolean;
      };
      if (!res.ok) {
        setError(json.error || "Đăng nhập thất bại");
        return;
      }
      let isSafeNextPath = false;
      if (
        nextPath &&
        !/[\u0000-\u001f\u007f]/.test(nextPath) &&
        /^\/(?![/\\])/.test(nextPath)
      ) {
        try {
          const parsedUrl = new URL(nextPath, window.location.origin);
          isSafeNextPath = parsedUrl.origin === window.location.origin;
        } catch {
          isSafeNextPath = false;
        }
      }
      const destination = json.mustChangePassword
        ? json.redirectTo || "/change-password?forced=1"
        : isSafeNextPath && nextPath
          ? nextPath
          : json.redirectTo || "/admin";

      // Xác minh nhanh cục bộ (0 gọi Supabase) rằng trình duyệt đã lưu cookie HttpOnly
      // đồng thời tạo 1 roundtrip ngắn để WebKit/Safari iOS hoàn tất commit cookie trước chuyển trang.
      // Có AbortController 3.5s để không treo nút khi mạng 4G chập chờn trên sân golf.
      const verifyController = new AbortController();
      const verifyTimeout = window.setTimeout(() => verifyController.abort(), 3500);
      try {
        const verifyRes = await fetch("/api/auth/refresh", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: verifyController.signal,
        });
        if (verifyRes.status === 401) {
          setCookieWarning(
            "Trình duyệt không lưu được cookie đăng nhập. Vui lòng đảm bảo địa chỉ bắt đầu bằng https:// và tắt \"Chặn tất cả cookie\" trong Cài đặt Safari, hoặc mở trực tiếp bằng Safari / Chrome thay vì Zalo."
          );
          return;
        }
      } catch {
        // Bỏ qua lỗi mạng/timeout thoáng qua và tiếp tục điều hướng
      } finally {
        window.clearTimeout(verifyTimeout);
      }

      try {
        window.sessionStorage.setItem(
          LOGIN_SUCCEEDED_STORAGE_KEY,
          String(Date.now())
        );
      } catch {
        // Ignore storage errors
      }

      // Dùng full-page navigation để Safari iOS / Chrome gửi chắc chắn cookie HttpOnly mới đặt
      // và giữ trạng thái loading để người dùng không bấm trùng khi trang đích đang tải.
      navigating = true;
      window.location.assign(destination);
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
    } finally {
      if (!navigating) {
        setLoading(false);
      }
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f8f5] flex flex-col">
      <div className="flex-1 flex items-start sm:items-center justify-center px-4 pt-6 sm:pt-10 pb-12">
        <div
          className={
            isSupabaseLive
              ? "w-full max-w-md mx-auto"
              : "max-w-5xl w-full grid lg:grid-cols-12 gap-5 sm:gap-6"
          }
        >
          {/* Login Form Card */}
          <div
            className={`${
              isSupabaseLive ? "" : "lg:col-span-5"
            } bg-white rounded-2xl border border-[#dce9e1] shadow-sm overflow-hidden`}
          >
            <div className="relative h-28 sm:h-32 w-full overflow-hidden bg-[#092c22]">
              <img
                src="/images/dragon-golf-course.jpg"
                alt="Dragon Golf Links"
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#092c22]/80 via-[#092c22]/25 to-transparent" />
              <span className="absolute top-3 right-3 text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full bg-[#062018]/70 backdrop-blur-xs text-[#e7cf96] border border-white/20">
                DRAGON GOLF LINKS
              </span>
            </div>

            <div className="p-5 sm:p-7 pt-0 sm:pt-0">
              <div className="-mt-8 relative z-10 mb-5 flex items-end gap-3.5">
                <BrandLogo
                  size="xl"
                  surface="light"
                  className="shadow-md border-2 border-white shrink-0"
                />
                <div className="pt-8 min-w-0">
                  <h1 className="text-xl font-bold text-[#13221d]">
                    Đăng nhập Caddie
                  </h1>
                  <p className="text-xs text-[#4b5d56]">
                    Ký fee · Theo dõi phạt &amp; nghỉ · Hồ sơ cá nhân
                  </p>
                </div>
              </div>

              {cookieWarning && !error && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-start gap-2"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>{cookieWarning}</span>
                </div>
              )}

              {logoutReason && !error && !cookieWarning && (
                <div
                  role="status"
                  className={
                    logoutReason === "locked"
                      ? "mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2"
                      : "mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2"
                  }
                >
                  <ShieldAlert
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      logoutReason === "locked" ? "text-red-700" : "text-amber-700"
                    }`}
                  />
                  <span>
                    {logoutReason === "locked"
                      ? "Tài khoản đã bị khóa hoặc không còn hoạt động. Vui lòng liên hệ System Admin hoặc Caddie Master."
                      : "Phiên đăng nhập trước đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại để tiếp tục."}
                  </span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitCredentials(identifier, password);
                }}
              >
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-bold text-[#13221d] mb-1.5"
                  >
                    Số CD / Tên đăng nhập
                  </label>
                  <input
                    id="login-identifier"
                    name="username"
                    type="text"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="VD: 01, 78, cd01 hoặc totruong1"
                    className="w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm rounded-xl border border-[#c8d4cd] text-[#13221d] placeholder:text-[#6b7d75] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-bold text-[#13221d] mb-1.5"
                  >
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Nhập mật khẩu của bạn"
                      className="w-full min-h-[48px] px-3.5 py-3 pr-12 text-base sm:text-sm rounded-xl border border-[#c8d4cd] text-[#13221d] placeholder:text-[#6b7d75] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#4b5d56] hover:text-[#0f4c3a] hover:bg-[#f0f7f2] cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-5 h-5" />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#0f4c3a] text-white font-bold text-sm hover:bg-[#145a44] active:scale-[0.99] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
                >
                  <KeyRound className="w-4 h-4" />
                  {loading ? "Đang đăng nhập..." : "Đăng nhập"}
                </button>
              </form>

              <div className="mt-5 p-3.5 rounded-xl bg-[#f4f8f5] border border-[#dce9e1] text-xs text-[#3f524a] space-y-1.5">
                <p className="font-bold text-[#13221d] flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4 text-[#0f4c3a] shrink-0" />
                  Hướng dẫn nhanh cho Caddie
                </p>
                <p>
                  1. Nhập <strong>Số CD</strong> (VD: <strong className="font-mono">01</strong>, <strong className="font-mono">78</strong>) hoặc tên đăng nhập.
                </p>
                <p>
                  2. Nhập mật khẩu (bấm biểu tượng <strong>con mắt</strong> để xem lại chữ vừa gõ).
                </p>
                <p>
                  3. <strong>Quên mật khẩu?</strong> Báo Tổ trưởng hoặc Caddie Master để được cấp lại mật khẩu mới.
                </p>
              </div>
            </div>
          </div>

          {/* Sandbox Demo Quick Login Panel (chỉ hiển thị ở bản thử nghiệm local) */}
          {!isSupabaseLive && (
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-5 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-[#13221d] flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#0f4c3a]" />
                    Tài khoản Demo theo Vai trò
                  </h2>
                  <p className="text-xs text-[#54665f] mt-0.5">
                    Bấm chọn 1 tài khoản để đăng nhập nhanh (mật khẩu mẫu: Demo@123). CD có thể nhập thẳng số 01, 02, 03 vào ô đăng nhập.
                  </p>
                </div>
                <span className="text-[11px] font-mono bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full">
                  Mật khẩu: Demo@123
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {demoAccounts.map((acc) => {
                  const primary = getPrimaryRole(acc.roles);
                  const meta = ROLE_META[primary];
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        void submitCredentials(acc.cdCode || acc.email, "Demo@123")
                      }
                      className="text-left p-3.5 rounded-xl border border-[#e3e8e2] hover:border-[#0f4c3a] hover:bg-[#f3f9f6]/60 active:scale-[0.99] transition cursor-pointer group disabled:opacity-60"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${meta.badgeColor}`}
                        >
                          {meta.shortLabel}
                        </span>
                        {acc.cdCode ? (
                          <CdCodeBadge code={acc.cdCode} size="sm" />
                        ) : null}
                      </div>
                      <p className="text-sm font-semibold text-[#13221d] truncate">
                        {acc.fullName}
                      </p>
                      <p className="text-[11px] font-mono text-[#54665f] truncate">
                        {acc.cdCode
                          ? `Đăng nhập bằng Mã số CD "${acc.cdCode}" hoặc ${acc.email}`
                          : acc.email}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
