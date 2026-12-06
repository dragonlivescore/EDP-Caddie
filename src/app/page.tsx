import Link from "next/link";
import {
  ArrowRight,
  Award,
  CalendarClock,
  Lock,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Users,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth/session";
import { canAccessAdminPortal, ROLE_META } from "@/lib/rbac/permissions";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { BrandLogo } from "@/components/ui/BrandLogo";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSessionUser();
  const liveSupabase = isSupabaseConfigured();

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-[#e3e8e2] bg-white/95 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <BrandLogo size="md" surface="light" />
            <div className="min-w-0">
              <p className="font-bold text-sm text-[#13221d] leading-tight truncate">
                Dragon Golf Links
              </p>
              <p className="text-[11px] text-[#54665f] truncate">
                EDP Caddie · Quản lý Nhân sự &amp; Phát triển ~200 CD
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium border ${
                liveSupabase
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveSupabase ? "bg-emerald-600" : "bg-amber-500"
                }`}
              />
              {liveSupabase ? "Supabase Live" : "Sandbox · 200 CD"}
            </span>

            {session ? (
              <Link
                href={canAccessAdminPortal(session) ? "/admin" : "/my-profile"}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold bg-[#0f4c3a] text-white px-3.5 py-2 rounded-xl hover:bg-[#145a44] transition"
              >
                <span className="max-w-[120px] sm:max-w-none truncate">
                  {session.fullName.split("(")[0].trim()}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/15">
                  {ROLE_META[session.primaryRole].shortLabel}
                </span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold bg-[#0f4c3a] text-white px-4 py-2 rounded-xl hover:bg-[#145a44] transition"
              >
                <Lock className="w-3.5 h-3.5" />
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden bg-[#092c22] text-white py-10 sm:py-16">
          <img
            src="/images/dragon-golf-course.jpg"
            alt="Toàn cảnh sân Dragon Golf Links"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#062018]/92 via-[#092c22]/82 to-[#0f4c3a]/68" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#092c22]/85 via-transparent to-transparent" />
          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6">
            <div className="inline-flex items-center gap-2 text-[11px] sm:text-xs font-semibold tracking-wide uppercase px-3 py-1 rounded-full bg-white/10 text-[#e7cf96] border border-white/15 mb-4">
              <Award className="w-3.5 h-3.5" />
              v3.0 · Ưu tiên Quản lý Nhân sự Nội bộ &amp; Mobile-First
            </div>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight max-w-3xl leading-[1.18]">
              Quản trị 200 CD theo Mã số CD — Minh bạch, Nhanh gọn trên Điện thoại.
            </h1>
            <p className="mt-3 sm:mt-4 text-sm sm:text-base text-emerald-100/85 max-w-2xl leading-relaxed">
              Tập trung vào hệ thống nội bộ cho{" "}
              <strong className="text-white">GOM Trần Thị Miên</strong>,{" "}
              <strong className="text-white">Caddie Master Nguyễn Hoài Nam</strong>, 4 Tổ trưởng, Đội Assistant, Trainer &amp; 200 CD: quản lý hồ sơ nhân sự (hợp nhất HR), đánh dấu &amp; thống kê{" "}
              <strong className="text-[#e7cf96]">Phạt – Xin nghỉ – Xin đổi ca</strong> theo tháng hoặc tùy chọn thời gian.
            </p>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                href={
                  session
                    ? canAccessAdminPortal(session)
                      ? "/admin"
                      : "/my-profile"
                    : "/login"
                }
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#e7cf96] text-[#092c22] font-bold text-sm hover:bg-[#f1dca9] transition shadow-sm"
              >
                <Users className="w-4 h-4" />
                {session ? "Vào Không gian Làm việc" : "Đăng nhập Hệ thống Nội bộ"}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/admin/ops"
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white font-semibold text-sm hover:bg-white/20 transition"
              >
                <CalendarClock className="w-4 h-4 text-[#e7cf96]" />
                Phạt · Xin nghỉ · Đổi ca
              </Link>
            </div>

            <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl">
              <div className="bg-[#062018]/45 backdrop-blur-xs border border-white/20 rounded-xl p-3.5 sm:p-4">
                <p className="text-xl sm:text-2xl font-bold font-mono text-[#e7cf96]">
                  01 → 200
                </p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Định danh nổi bật Mã số CD
                </p>
              </div>
              <div className="bg-[#062018]/45 backdrop-blur-xs border border-white/20 rounded-xl p-3.5 sm:p-4">
                <p className="text-xl sm:text-2xl font-bold font-mono text-[#e7cf96]">
                  GOM &amp; Master
                </p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  7 vai trò · Hợp nhất HR
                </p>
              </div>
              <div className="bg-[#062018]/45 backdrop-blur-xs border border-white/20 rounded-xl p-3.5 sm:p-4">
                <p className="text-xl sm:text-2xl font-bold font-mono text-[#e7cf96]">
                  Phase 1–2
                </p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Hồ sơ + Phạt/Nghỉ/Đổi ca
                </p>
              </div>
              <div className="bg-[#062018]/45 backdrop-blur-xs border border-white/20 rounded-xl p-3.5 sm:p-4">
                <p className="text-xl sm:text-2xl font-bold font-mono text-[#e7cf96]">
                  Mobile PWA
                </p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Tác nghiệp nhanh trên sân
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2 Active Internal Portals */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 -mt-6 pb-12 space-y-5">
          <div className="grid md:grid-cols-2 gap-5">
            {/* Portal 1: Internal Admin */}
            <div className="bg-white rounded-2xl border border-[#0f4c3a]/25 shadow-sm p-6 flex flex-col justify-between hover:border-[#0f4c3a] transition">
              <div>
                <div className="w-11 h-11 rounded-xl bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center mb-4">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-[#13221d]">
                    1. Cổng Quản trị Nội bộ
                  </h2>
                  <span className="text-[11px] font-mono bg-emerald-50 text-emerald-900 px-2 py-0.5 rounded">
                    /admin
                  </span>
                </div>
                <p className="text-sm text-[#54665f] mt-2 leading-relaxed">
                  Dành cho <strong>GOM Trần Thị Miên</strong>,{" "}
                  <strong>Caddie Master Nguyễn Hoài Nam</strong> (kiêm HR toàn bộ phận), 4 Tổ trưởng (kiêm HR cấp tổ), Đội Assistant, Đội Trainer &amp; System Admin.
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[#54665f]">
                  <li>• Quản lý ~200 hồ sơ CD nổi bật Mã số CD (03, 78, 212) &amp; Import/Export Excel</li>
                  <li>• Đánh dấu nhanh Xin nghỉ, Xin đổi ca &amp; Ghi nhận Phạt theo ngày (không duyệt rườm rà)</li>
                  <li>• Thống kê theo tháng &amp; tùy chọn khoảng thời gian + Xuất Excel 3 sheet</li>
                  <li>• Lộ trình phát triển &amp; Cán bộ nguồn giới hạn trần tại Caddie Master</li>
                </ul>
              </div>
              <Link
                href="/admin"
                className="mt-6 inline-flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-[#0f4c3a] text-white font-semibold text-sm hover:bg-[#145a44] transition"
              >
                Mở Cổng Quản trị
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Portal 2: Self Service */}
            <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-6 flex flex-col justify-between hover:border-[#0f4c3a]/50 transition">
              <div>
                <div className="w-11 h-11 rounded-xl bg-[#e7f3ee] text-[#0f4c3a] flex items-center justify-center mb-4">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-[#13221d]">
                    2. Cổng Cá nhân CD
                  </h2>
                  <span className="text-[11px] font-mono bg-stone-100 text-stone-700 px-2 py-0.5 rounded">
                    /my-profile
                  </span>
                </div>
                <p className="text-sm text-[#54665f] mt-2 leading-relaxed">
                  Tối ưu cho điện thoại cá nhân của từng CD: đăng nhập trực tiếp bằng{" "}
                  <strong>Mã số CD + Mật khẩu</strong> để theo dõi hồ sơ &amp; lịch sử của chính mình.
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[#54665f]">
                  <li>• Xem thống kê Phạt (số lần &amp; số ngày phạt), Xin nghỉ, Xin đổi ca của chính mình</li>
                  <li>• Lọc theo tháng hoặc khoảng thời gian tùy chọn hoàn toàn minh bạch</li>
                  <li>• Theo dõi quá trình công tác bất biến &amp; lộ trình lên Hạng A → Tổ trưởng → CD Master</li>
                  <li>• Cô lập tuyệt đối phạm vi cá nhân (không xem được dữ liệu của CD khác)</li>
                </ul>
              </div>
              <Link
                href="/my-profile"
                className="mt-6 inline-flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] font-semibold text-sm hover:bg-[#e7f3ee] transition"
              >
                Vào Hồ sơ Cá nhân
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Note about Deferred Phase 7 & Mobile PWA */}
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#54665f]">
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-[#0f4c3a] shrink-0 mt-0.5" />
              <p>
                <strong className="text-[#13221d]">Chiến lược Nội bộ Trước:</strong>{" "}
                Cổng Công khai cho khách hàng (<span className="font-mono">/caddies</span>) và Đánh giá QR đã được tạm hoãn sang <strong>Phase 7</strong> để tập trung hoàn thiện quản lý nhân sự nội bộ trước.
              </p>
            </div>
            <Link
              href="/login"
              className="font-semibold text-[#0f4c3a] hover:underline shrink-0"
            >
              Đăng nhập ngay →
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
