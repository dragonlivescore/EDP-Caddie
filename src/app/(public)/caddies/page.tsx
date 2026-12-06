import Link from "next/link";
import { ArrowLeft, Clock, Lock } from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";

export const dynamic = "force-dynamic";

export default function PublicCaddiesDeferredPage() {
  return (
    <div className="min-h-screen bg-[#f7f8f5] flex items-center justify-center px-4 py-10">
      <div className="max-w-md w-full bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-6 sm:p-8 text-center space-y-4">
        <BrandLogo size="lg" surface="light" className="mx-auto" />
        <div className="w-14 h-14 rounded-2xl bg-[#fbf4e4] text-[#a87e29] flex items-center justify-center mx-auto">
          <Clock className="w-7 h-7" />
        </div>
        <div>
          <span className="text-[11px] font-mono font-bold uppercase px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
            Tạm hoãn sang Phase 7
          </span>
          <h1 className="text-xl font-bold text-[#13221d] mt-3">
            Cổng Công khai CD chưa kích hoạt ở giai đoạn này
          </h1>
          <p className="text-xs sm:text-sm text-[#54665f] mt-2 leading-relaxed">
            Theo lộ trình v3.0, hệ thống hiện tập trung vận hành{" "}
            <strong>Quản lý Nhân sự Nội bộ</strong> (Hồ sơ theo Mã số CD, Phạt – Xin nghỉ – Xin đổi ca, Đánh giá &amp; Phát triển). Phần công khai cho khách hàng sẽ được mở ở <strong>Phase 7</strong>.
          </p>
        </div>

        <div className="pt-2 flex flex-col gap-2">
          <Link
            href="/login"
            className="inline-flex items-center justify-center gap-1.5 w-full py-3 rounded-xl bg-[#0f4c3a] text-white font-semibold text-sm hover:bg-[#145a44] transition"
          >
            <Lock className="w-4 h-4" />
            Đăng nhập Hệ thống Nội bộ
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#54665f] hover:text-[#0f4c3a] py-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Về Trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}
