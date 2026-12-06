"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, KeyRound, ShieldAlert, UserCheck } from "lucide-react";
import { getPrimaryRole, ROLE_META } from "@/lib/rbac/permissions";
import type { RoleCode } from "@/types/domain";

interface DemoAccount {
  id: string;
  email: string;
  fullName: string;
  roles: RoleCode[];
  scopedTeamIds: string[];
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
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
      <div className="max-w-5xl w-full mx-auto px-4 py-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-[#54665f] hover:text-[#0f4c3a] font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Trang chủ 3 Cổng
        </Link>
      </div>

      <div className="flex-1 flex items-start justify-center px-4 pb-12">
        <div className="max-w-5xl w-full grid lg:grid-cols-12 gap-6">
          {/* Login Form */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-6 sm:p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center font-bold">
                EDP
              </div>
              <div>
                <h1 className="text-xl font-bold text-[#13221d]">
                  Đăng nhập hệ thống
                </h1>
                <p className="text-xs text-[#54665f]">
                  Cổng Cá nhân (`/my-profile`) &amp; Cổng Quản trị (`/admin`)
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
                void submitCredentials(email, password);
              }}
            >
              <div>
                <label className="block text-xs font-semibold text-[#13221d] mb-1.5">
                  Email tài khoản
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="master@edpcaddie.vn"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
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
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0f4c3a] text-white font-semibold text-sm hover:bg-[#145a44] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? "Đang xác thực..." : "Đăng nhập"}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[#e3e8e2] text-xs text-[#54665f] space-y-1.5">
              <p className="font-semibold text-[#13221d]">
                Lưu ý về phân quyền [Q8]:
              </p>
              <p>
                • <strong>Caddie Master</strong> xem toàn bộ 200 Caddy, điểm tổng &amp; 9-Box.
              </p>
              <p>
                • <strong>Tổ trưởng Tổ 1–4</strong> chỉ xem &amp; quản lý riêng tổ mình.
              </p>
              <p>
                • <strong>Caddie Trainer &amp; Caddie Assistant</strong> không xem được điểm tổng hay PII.
              </p>
            </div>
          </div>

          {/* Sandbox 7-Role Quick Login Panel */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-[#13221d] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#0f4c3a]" />
                  Tài khoản Kiểm thử 7 Vai trò (Phase 1 Sandbox)
                </h2>
                <p className="text-xs text-[#54665f] mt-0.5">
                  {isSupabaseLive
                    ? "Đang kết nối Supabase Auth Live — vui lòng đăng nhập bằng tài khoản thật."
                    : "Bấm chọn 1 tài khoản bên dưới để đăng nhập tức thì và kiểm chứng phân quyền RBAC/RLS (mật khẩu: Demo@123)."}
                </p>
              </div>
              {!isSupabaseLive && (
                <span className="text-[11px] font-mono bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full">
                  Mật khẩu mẫu: Demo@123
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
                      onClick={() => void submitCredentials(acc.email, "Demo@123")}
                      className="text-left p-3.5 rounded-xl border border-[#e3e8e2] hover:border-[#0f4c3a] hover:bg-[#f3f9f6]/60 transition cursor-pointer group disabled:opacity-60"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${meta.badgeColor}`}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[11px] font-mono text-[#54665f] group-hover:text-[#0f4c3a]">
                          {meta.defaultPath}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#13221d] truncate">
                        {acc.fullName}
                      </p>
                      <p className="text-[11px] font-mono text-[#54665f] truncate">
                        {acc.email}
                      </p>
                      <p className="text-[11px] text-[#54665f] mt-1 line-clamp-1">
                        {meta.canSeeTotalScoreNote}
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
