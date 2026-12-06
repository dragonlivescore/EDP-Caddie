import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { listPublicCaddies } from "@/lib/data/repository";
import { PublicCaddiesPreview } from "@/components/public/PublicCaddiesPreview";

export const dynamic = "force-dynamic";

export default function PublicCaddiesPage() {
  const caddies = listPublicCaddies();

  return (
    <div className="min-h-screen bg-[#f7f8f5]">
      <header className="bg-[#0f4c3a] text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-xs text-emerald-200 hover:text-white mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Trang chủ 3 Cổng
            </Link>
            <h1 className="text-2xl font-bold tracking-tight">
              Danh sách Đội ngũ Caddie Công khai
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/85 mt-1">
              Cổng Công khai (`/caddies`) — Tra cứu minh bạch, không cần đăng nhập, tách biệt tuyệt đối với dữ liệu nhân sự nhạy cảm.
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 hover:bg-white/25 border border-white/20 px-3.5 py-2 rounded-xl self-start sm:self-center transition"
          >
            <Lock className="w-3.5 h-3.5" />
            Đăng nhập nội bộ
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <PublicCaddiesPreview caddies={caddies} />
      </main>
    </div>
  );
}
