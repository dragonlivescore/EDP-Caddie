"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    console.error("[EDP-Caddie] Unhandled page error:", error);
  }, [error]);

  function handleRetry() {
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <div
      role="alert"
      className="min-h-dvh bg-[#f7f8f5] text-[#13221d] flex items-center justify-center px-4 py-10"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#dce9e1] shadow-sm p-6 space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a]">
            Dragon Golf Links · EDP Caddie
          </p>
          <h1 className="text-lg font-bold text-[#13221d]">
            Trang tạm thời gặp sự cố hiển thị
          </h1>
          <p className="text-sm text-[#4b5d56] leading-relaxed">
            Trình duyệt hoặc kết nối mạng vừa gặp gián đoạn khi tải trang. Vui
            lòng thử tải lại hoặc quay về màn hình đăng nhập.
          </p>
          {error.digest && (
            <p className="text-[11px] font-mono text-[#6a7c75] pt-0.5">
              Mã lỗi: {error.digest}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={isPending}
            onClick={handleRetry}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0f4c3a] text-white font-semibold text-sm hover:bg-[#145a44] cursor-pointer disabled:opacity-60"
          >
            {isPending ? "Đang thử lại..." : "Thử lại"}
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] border border-[#cfe0d7] font-semibold text-sm hover:bg-[#e7f3ee] cursor-pointer"
          >
            Tải lại trang
          </button>
        </div>

        <div className="pt-2 border-t border-[#e3e8e2] text-center">
          <a
            href="/login"
            className="inline-flex items-center justify-center min-h-[44px] px-3 text-xs font-semibold text-[#0f4c3a] hover:underline"
          >
            Quay về trang đăng nhập
          </a>
        </div>
      </div>
    </div>
  );
}
