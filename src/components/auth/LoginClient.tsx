"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, KeyRound, ShieldAlert, UserCheck } from "lucide-react";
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

export function LoginClient({
  demoAccounts,
  isSupabaseLive,
  nextPath,
}: {
  demoAccounts: DemoAccount[];
  isSupabaseLive: boolean;
  nextPath?: string;
}) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitCredentials(targetId: string, targetPassword: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: targetId,
          password: targetPassword,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        redirectTo?: string;
      };
      if (!res.ok) {
        setError(json.error || "Đăng nhập thất bại");
        return;
      }
      const destination =
        nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : json.redirectTo || "/admin";
      router.push(destination);
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ đăng nhập.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f8f5] flex flex-col">
      <div className="max-w-5xl w-full mx-auto px-4 py-4 sm:py-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-[#54665f] hover:text-[#0f4c3a] font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Trang chủ
        </Link>
      </div>

      <div className="flex-1 flex items-start justify-center px-4 pb-12">
        <div className="max-w-5xl w-full grid lg:grid-cols-12 gap-5 sm:gap-6">
          {/* Login Form */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
            <div className="relative h-28 sm:h-32 w-full overflow-hidden bg-[#092c22]">
              <img
                src="/images/dragon-golf-course.jpg"
                alt="Dragon Golf Links"
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#092c22]/80 via-[#092c22]/25 to-transparent" />
              <span className="absolute top-3 right-3 text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full bg-[#062018]/65 backdrop-blur-xs text-[#e7cf96] border border-white/20">
                DRAGON GOLF LINKS
              </span>
            </div>

            <div className="p-5 sm:p-8 pt-0 sm:pt-0">
              <div className="-mt-8 relative z-10 mb-5 flex items-end gap-3.5">
                <BrandLogo
                  size="xl"
                  surface="light"
                  className="shadow-md border-2 border-white"
                />
                <div className="pt-8 min-w-0">
                  <h1 className="text-xl font-bold text-[#13221d]">
                    Đăng nhập Nội bộ
                  </h1>
                  <p className="text-xs text-[#54665f]">
                    Nhập <strong>Mã số CD</strong> (VD: 01, 03, 78) hoặc <strong>Email</strong>
                  </p>
                </div>
              </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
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
                <label className="block text-xs font-semibold text-[#13221d] mb-1.5">
                  Mã số CD hoặc Email
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="VD: 01, 03 hoặc master@edpcaddie.vn"
                  className="w-full px-3.5 py-3 text-base sm:text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#13221d] mb-1.5">
                  Mật khẩu
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-3 text-base sm:text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-[#0f4c3a] text-white font-semibold text-sm hover:bg-[#145a44] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? "Đang xác thực..." : "Đăng nhập"}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[#e3e8e2] text-xs text-[#54665f] space-y-1.5">
              <p className="font-semibold text-[#13221d]">
                Cơ cấu phân quyền v3.0 (Hợp nhất HR):
              </p>
              <p>
                • <strong>GOM (Trần Thị Miên)</strong> &amp;{" "}
                <strong>CD Master (Nguyễn Hoài Nam)</strong>: Toàn quyền 200 CD, PII, Phạt/Nghỉ/Đổi ca &amp; 9-Box.
              </p>
              <p>
                • <strong>Tổ trưởng Tổ 1–4</strong>: Quản lý hồ sơ &amp; đánh dấu Phạt/Nghỉ/Đổi ca tổ mình.
              </p>
              <p>
                • <strong>Assistant</strong>: Đánh dấu Phạt/Nghỉ/Đổi ca toàn bộ phận (ẩn điểm tổng &amp; PII).
              </p>
            </div>
            </div>
          </div>

          {/* Sandbox 7-Role Quick Login Panel */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-5 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-[#13221d] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#0f4c3a]" />
                  Tài khoản Kiểm thử 7 Vai trò (Sandbox v3.0)
                </h2>
                <p className="text-xs text-[#54665f] mt-0.5">
                  {isSupabaseLive
                    ? "Đang kết nối Supabase Auth Live — vui lòng đăng nhập bằng tài khoản thật."
                    : "Bấm chọn 1 tài khoản để đăng nhập nhanh (mật khẩu mẫu: Demo@123). CD có thể nhập thẳng số 01, 02, 03 vào ô đăng nhập."}
                </p>
              </div>
              {!isSupabaseLive && (
                <span className="text-[11px] font-mono bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full">
                  Mật khẩu: Demo@123
                </span>
              )}
            </div>

            {!isSupabaseLive && (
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
                        ) : (
                          <span className="text-[11px] font-mono text-[#54665f] group-hover:text-[#0f4c3a]">
                            {meta.defaultPath}
                          </span>
                        )}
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
