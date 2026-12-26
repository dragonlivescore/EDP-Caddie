import Link from "next/link";
import { ArrowLeft, KeyRound } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { ROLE_META } from "@/lib/rbac/permissions";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { ChangePasswordPageClient } from "@/components/auth/ChangePasswordPageClient";
import { SessionKeepAlive } from "@/components/auth/SessionKeepAlive";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ forced?: string }>;
}) {
  const session = await requireSession();
  const params = await searchParams;
  const forced = Boolean(session.mustChangePassword) || params.forced === "1";
  const fallbackPath = ROLE_META[session.primaryRole].defaultPath;

  return (
    <div className="min-h-screen bg-[#f7f8f5] flex flex-col">
      <SessionKeepAlive />
      <header className="bg-white border-b border-[#e3e8e2] sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="sm" surface="light" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#13221d] truncate">
                Bảo mật Tài khoản
              </p>
              <p className="text-[11px] text-[#54665f] truncate">
                {session.fullName} · {session.email}
              </p>
            </div>
          </div>
          <div className="shrink-0">
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-start justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-4">
          {!forced && (
            <Link
              href={fallbackPath}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#54665f] hover:text-[#0f4c3a]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Quay lại {fallbackPath === "/admin" ? "Cổng Quản trị" : "Hồ sơ Cá nhân"}
            </Link>
          )}

          <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
            <div className="px-5 py-4 bg-[#f7f8f5] border-b border-[#eef1ed] flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center shrink-0">
                <KeyRound className="w-4.5 h-4.5" />
              </span>
              <div>
                <h1 className="text-base font-bold text-[#13221d]">
                  {forced ? "Yêu cầu đổi mật khẩu" : "Đổi mật khẩu"}
                </h1>
                <p className="text-[11px] text-[#54665f]">
                  {forced
                    ? "Bắt buộc hoàn tất để tiếp tục truy cập hệ thống"
                    : "Đặt lại mật khẩu đăng nhập mới cho tài khoản của bạn"}
                </p>
              </div>
            </div>
            <div className="p-5 sm:p-6">
              <ChangePasswordPageClient forced={forced} fallbackPath={fallbackPath} />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
