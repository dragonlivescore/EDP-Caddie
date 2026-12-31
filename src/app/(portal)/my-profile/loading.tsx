export default function MyProfileLoading() {
  return (
    <div
      className="min-h-dvh bg-[#f7f8f5] text-[#13221d]"
      role="status"
      aria-live="polite"
      aria-label="Đang tải hồ sơ cá nhân"
    >
      <header className="bg-white border-b border-[#e3e8e2]">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3 animate-pulse motion-reduce:animate-none">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#dfe8e2]" />
            <div className="space-y-1.5">
              <div className="h-4 w-36 rounded bg-[#dfe8e2]" />
              <div className="h-3 w-24 rounded bg-[#e8efe9]" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-[#e8efe9]" />
            <div className="w-9 h-9 rounded-full bg-[#e8efe9]" />
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-5 space-y-4">
        <div className="space-y-4 animate-pulse motion-reduce:animate-none">
          <div className="bg-[#0f4c3a]/90 rounded-2xl p-4 sm:p-5 flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-white/20 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-5 w-44 rounded-md bg-white/25" />
              <div className="h-3.5 w-60 max-w-full rounded bg-white/15" />
              <div className="flex gap-2 pt-1">
                <div className="h-6 w-20 rounded-full bg-white/15" />
                <div className="h-6 w-24 rounded-full bg-white/15" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 bg-white rounded-2xl border border-[#e3e8e2] p-1.5">
            {[0, 1, 2, 3].map((tab) => (
              <div key={tab} className="h-10 rounded-xl bg-[#eef3ef]" />
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 space-y-3">
            <div className="h-5 w-40 rounded bg-[#dfe8e2]" />
            <div className="h-16 w-full rounded-xl bg-[#f3f6f4]" />
            <div className="h-16 w-full rounded-xl bg-[#f3f6f4]" />
            <div className="h-16 w-full rounded-xl bg-[#f3f6f4]" />
          </div>
        </div>

        <p className="text-center text-xs text-[#5c6e67]">
          Đang tải hồ sơ cá nhân...
        </p>
      </div>
    </div>
  );
}
