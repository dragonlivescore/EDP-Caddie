import Link from "next/link";

export default function AdminNotFound() {
  return (
    <div className="py-10 px-4 flex items-center justify-center">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#dce9e1] shadow-sm p-6 space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a]">
            Cổng quản trị · EDP Caddie
          </p>
          <p className="text-3xl font-extrabold text-[#0f4c3a]/90">404</p>
          <h1 className="text-lg font-bold text-[#13221d]">
            Không tìm thấy trang hoặc dữ liệu yêu cầu
          </h1>
          <p className="text-sm text-[#4b5d56] leading-relaxed">
            Hồ sơ nhân sự, phiếu đánh giá hoặc đường dẫn quản trị bạn vừa mở
            không tồn tại hoặc nằm ngoài phạm vi tổ phụ trách.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Link
            href="/admin"
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0f4c3a] text-white font-semibold text-sm hover:bg-[#145a44] inline-flex items-center justify-center text-center"
          >
            Về Tổng quan
          </Link>
          <Link
            href="/admin/employees"
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] border border-[#cfe0d7] font-semibold text-sm hover:bg-[#e7f3ee] inline-flex items-center justify-center text-center"
          >
            Danh sách nhân sự
          </Link>
        </div>
      </div>
    </div>
  );
}
