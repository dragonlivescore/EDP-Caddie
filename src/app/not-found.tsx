import Link from "next/link";

export default function RootNotFound() {
  return (
    <div className="min-h-dvh bg-[#f7f8f5] text-[#13221d] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#dce9e1] shadow-sm p-6 space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a]">
            Dragon Golf Links · EDP Caddie
          </p>
          <p className="text-3xl font-extrabold text-[#0f4c3a]/90">404</p>
          <h1 className="text-lg font-bold text-[#13221d]">
            Không tìm thấy trang yêu cầu
          </h1>
          <p className="text-sm text-[#4b5d56] leading-relaxed">
            Đường dẫn bạn truy cập không tồn tại, đã được thay đổi hoặc bạn không
            có quyền xem nội dung này.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Link
            href="/my-profile"
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0f4c3a] text-white font-semibold text-sm hover:bg-[#145a44] inline-flex items-center justify-center text-center"
          >
            Hồ sơ cá nhân
          </Link>
          <Link
            href="/admin"
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] border border-[#cfe0d7] font-semibold text-sm hover:bg-[#e7f3ee] inline-flex items-center justify-center text-center"
          >
            Trang quản trị
          </Link>
        </div>

        <div className="pt-2 border-t border-[#e3e8e2] text-center">
          <Link
            href="/login"
            className="inline-flex items-center justify-center min-h-[44px] px-3 text-xs font-semibold text-[#0f4c3a] hover:underline"
          >
            Quay về trang đăng nhập
          </Link>
        </div>
      </div>
    </div>
  );
}
