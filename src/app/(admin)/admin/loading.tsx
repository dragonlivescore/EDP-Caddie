export default function AdminLoading() {
  return (
    <div
      className="space-y-5"
      role="status"
      aria-live="polite"
      aria-label="Đang tải dữ liệu quản trị"
    >
      <div className="space-y-5 animate-pulse motion-reduce:animate-none">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-2">
            <div className="h-6 w-56 rounded-lg bg-[#dfe8e2]" />
            <div className="h-4 w-80 max-w-full rounded-md bg-[#e8efe9]" />
          </div>
          <div className="flex gap-2">
            <div className="h-10 w-28 rounded-xl bg-[#dfe8e2]" />
            <div className="h-10 w-32 rounded-xl bg-[#dfe8e2]" />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3"
            >
              <div className="h-3.5 w-24 rounded bg-[#e8efe9]" />
              <div className="h-7 w-16 rounded-md bg-[#dfe8e2]" />
              <div className="h-3 w-32 rounded bg-[#eef3ef]" />
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap gap-2.5 pb-2 border-b border-[#edf1ee]">
            <div className="h-9 w-48 rounded-xl bg-[#e8efe9]" />
            <div className="h-9 w-32 rounded-xl bg-[#eef3ef]" />
            <div className="h-9 w-32 rounded-xl bg-[#eef3ef]" />
          </div>
          {[0, 1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="h-12 w-full rounded-xl bg-[#f3f6f4] border border-[#edf1ee]"
            />
          ))}
        </div>
      </div>

      <p className="text-center text-xs text-[#5c6e67]">
        Đang tải dữ liệu quản trị...
      </p>
    </div>
  );
}
