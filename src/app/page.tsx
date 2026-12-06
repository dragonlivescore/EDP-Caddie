import Link from "next/link";
import {
  ArrowRight,
  Award,
  Lock,
  QrCode,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth/session";
import { listPublicCaddies } from "@/lib/data/repository";
import { canAccessAdminPortal, ROLE_META } from "@/lib/rbac/permissions";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSessionUser();
  const publicCaddies = listPublicCaddies();
  const liveSupabase = isSupabaseConfigured();

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-[#e3e8e2] bg-white/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center font-bold text-sm tracking-tight shadow-sm">
              EDP
            </div>
            <div>
              <p className="font-semibold text-sm text-[#13221d] leading-tight">
                EDP Caddie Platform
              </p>
              <p className="text-[11px] text-[#54665f]">
                Quản lý, Đánh giá &amp; Phát triển 200 Caddie
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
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
              {liveSupabase ? "Supabase Live" : "Sandbox Demo · 200 Caddie"}
            </span>

            {session ? (
              <Link
                href={canAccessAdminPortal(session) ? "/admin" : "/my-profile"}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium bg-[#0f4c3a] text-white px-4 py-2 rounded-lg hover:bg-[#145a44] transition"
              >
                <span>{session.fullName.split("(")[0].trim()}</span>
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-white/15">
                  {ROLE_META[session.primaryRole].shortLabel}
                </span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-sm font-medium bg-[#0f4c3a] text-white px-4 py-2 rounded-lg hover:bg-[#145a44] transition"
              >
                <Lock className="w-3.5 h-3.5" />
                Đăng nhập nội bộ
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="bg-gradient-to-b from-[#092c22] via-[#0f4c3a] to-[#145a44] text-white py-14 sm:py-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="inline-flex items-center gap-2 text-xs font-medium tracking-wide uppercase px-3 py-1 rounded-full bg-white/10 text-[#e7cf96] border border-white/15 mb-5">
              <Award className="w-3.5 h-3.5" />
              Phase 1 · Nền tảng Phân quyền 7 Vai trò &amp; 200 Hồ sơ HR
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight max-w-3xl leading-[1.15]">
              Đánh giá để phát triển — Phát triển để tiến bộ — Tiến bộ để tạo cơ hội nghề nghiệp.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-emerald-100/85 max-w-2xl leading-relaxed">
              Kiến trúc 3 cổng tách biệt tuyệt đối giữa dữ liệu công khai phục vụ Golfer và hồ sơ phát triển nhân sự nội bộ (Tổ 1–4 · Full-time/Part-time · Hạng A/B/C · Chu kỳ đánh giá 6 tháng).
            </p>

            <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl">
              <div className="bg-white/10 border border-white/15 rounded-xl p-4">
                <p className="text-2xl font-bold font-mono text-[#e7cf96]">
                  {publicCaddies.length}
                </p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Hồ sơ Caddie công khai
                </p>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-4">
                <p className="text-2xl font-bold font-mono text-[#e7cf96]">4 Tổ</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Tổ 1, 2, 3, 4 · Hạng A/B/C
                </p>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-4">
                <p className="text-2xl font-bold font-mono text-[#e7cf96]">7 Vai trò</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  RBAC + PostgreSQL RLS
                </p>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-4">
                <p className="text-2xl font-bold font-mono text-[#e7cf96]">6 Tháng</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Chu kỳ đánh giá chính thức
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3 Portals Cards */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 -mt-8 pb-16">
          <div className="grid md:grid-cols-3 gap-5">
            {/* Portal 1 */}
            <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-6 flex flex-col justify-between hover:border-[#0f4c3a]/40 transition">
              <div>
                <div className="w-11 h-11 rounded-xl bg-[#fbf4e4] text-[#a87e29] flex items-center justify-center mb-4">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-[#13221d]">
                    1. Cổng Công khai &amp; QR
                  </h2>
                  <span className="text-[11px] font-mono bg-stone-100 text-stone-700 px-2 py-0.5 rounded">
                    /caddies
                  </span>
                </div>
                <p className="text-sm text-[#54665f] mt-2 leading-relaxed">
                  Tra cứu 200 Caddie sắp xếp theo số áo (không cần đăng nhập): số năm kinh nghiệm ngay dưới tên, ngoại ngữ, thẻ tính cách và sao chuyên môn từ EDP.
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[#54665f]">
                  <li>• Không lộ PII, không lộ điểm nội bộ hay 9-Box</li>
                  <li>• Khung xem trước trực tiếp 200 hồ sơ mẫu</li>
                  <li>• Sẵn sàng mở rộng form QR 4 ngôn ngữ ở Phase 2</li>
                </ul>
              </div>
              <Link
                href="/caddies"
                className="mt-6 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] font-medium text-sm hover:bg-[#e7f3ee] transition"
              >
                Mở Cổng Công khai
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Portal 2 */}
            <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-6 flex flex-col justify-between hover:border-[#0f4c3a]/40 transition">
              <div>
                <div className="w-11 h-11 rounded-xl bg-[#e7f3ee] text-[#0f4c3a] flex items-center justify-center mb-4">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-[#13221d]">
                    2. Cổng Cá nhân Caddie
                  </h2>
                  <span className="text-[11px] font-mono bg-stone-100 text-stone-700 px-2 py-0.5 rounded">
                    /my-profile
                  </span>
                </div>
                <p className="text-sm text-[#54665f] mt-2 leading-relaxed">
                  Không gian riêng tư cho từng nhân viên Caddie: xem hồ sơ năng lực, tổ/hạng/hình thức làm việc, quản lý trực tiếp và dòng thời gian quá trình công tác.
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[#54665f]">
                  <li>• Cô lập tuyệt đối phạm vi cá nhân (Self-only)</li>
                  <li>• Không xem được hồ sơ, điểm của đồng nghiệp</li>
                  <li>• Nền tảng cho Tự đánh giá &amp; IDP ở Phase 3–4</li>
                </ul>
              </div>
              <Link
                href="/my-profile"
                className="mt-6 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] font-medium text-sm hover:bg-[#e7f3ee] transition"
              >
                Vào Hồ sơ Cá nhân
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Portal 3 */}
            <div className="bg-white rounded-2xl border border-[#0f4c3a]/25 shadow-sm p-6 flex flex-col justify-between hover:border-[#0f4c3a] transition">
              <div>
                <div className="w-11 h-11 rounded-xl bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center mb-4">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-[#13221d]">
                    3. Cổng Quản trị EDP
                  </h2>
                  <span className="text-[11px] font-mono bg-emerald-50 text-emerald-900 px-2 py-0.5 rounded">
                    /admin
                  </span>
                </div>
                <p className="text-sm text-[#54665f] mt-2 leading-relaxed">
                  Dành cho Caddie Master, 4 Tổ trưởng, Đội Trainer, Đội Assistant, HR và System Admin theo đúng phân quyền RBAC/RLS từng vai trò.
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[#54665f]">
                  <li>• Quản lý 200 hồ sơ HR + Quá trình công tác bất biến</li>
                  <li>• Import / Export Excel kiểm tra trùng mã chi tiết</li>
                  <li>• Quản trị 7 vai trò &amp; Nhật ký kiểm toán Audit Log</li>
                </ul>
              </div>
              <Link
                href="/admin"
                className="mt-6 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-[#0f4c3a] text-white font-medium text-sm hover:bg-[#145a44] transition"
              >
                <Users className="w-4 h-4" />
                Mở Cổng Quản trị
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
