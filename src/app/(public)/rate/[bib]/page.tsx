import Link from "next/link";
import { ArrowLeft, Lock, QrCode } from "lucide-react";
import { normalizeCdCode } from "@/lib/utils";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";

export const dynamic = "force-dynamic";

export default async function QrRateDeferredPage({
  params,
}: {
  params: Promise<{ bib: string }>;
}) {
  const { bib } = await params;
  const cdCode = normalizeCdCode(bib);

  return (
    <div className="min-h-screen bg-[#f7f8f5] flex items-center justify-center px-4 py-10">
      <div className="max-w-md w-full bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-6 text-center space-y-4">
        <BrandLogo size="lg" surface="light" className="mx-auto" />
        <div className="w-14 h-14 rounded-2xl bg-[#fbf4e4] text-[#a87e29] flex items-center justify-center mx-auto">
          <QrCode className="w-7 h-7" />
        </div>
        {cdCode && (
          <div className="flex justify-center">
            <CdCodeBadge code={cdCode} size="lg" />
          </div>
        )}
        <div>
          <h1 className="text-lg font-bold text-[#13221d]">
            Cổng Đánh giá Khách hàng QR tạm hoãn sang Phase 7
          </h1>
          <p className="text-xs sm:text-sm text-[#54665f] mt-1.5 leading-relaxed">
            Hệ thống hiện ưu tiên triển khai quản lý nhân sự nội bộ trước. Cổng quét mã QR đánh giá theo Mã số CD sẽ được kích hoạt ở giai đoạn mở rộng (Phase 7).
          </p>
        </div>

        <div className="pt-2 flex flex-col gap-2">
          <Link
            href="/login"
            className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-[#0f4c3a] text-white font-semibold text-sm hover:bg-[#145a44]"
          >
            <Lock className="w-4 h-4" />
            Đăng nhập Nội bộ
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1 text-xs font-medium text-[#54665f] hover:text-[#0f4c3a] py-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Về Trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}
