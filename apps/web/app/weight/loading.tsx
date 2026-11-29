export default function WeightLoading() {
  return (
    <div className="min-h-screen bg-background pb-20 text-on-surface animate-pulse">
      {/* Skeleton Header */}
      <div className="h-16 border-b border-white/5 bg-surface-container/30 px-4 flex items-center justify-between">
        <div className="w-10 h-10 rounded-full bg-white/10" />
        <div className="h-5 w-36 rounded bg-white/10" />
        <div className="w-10 h-10 rounded-full bg-white/10" />
      </div>

      <main className="max-w-md mx-auto px-4 pt-5 space-y-6">
        {/* Top Summary Card Skeleton */}
        <div className="h-28 rounded-3xl bg-surface-container/50 border border-white/5 p-5 grid grid-cols-3 gap-3 items-center">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2 flex flex-col items-center">
              <div className="h-3 w-14 rounded bg-white/10" />
              <div className="h-6 w-16 rounded bg-white/15" />
            </div>
          ))}
        </div>

        {/* Status Message Pill Skeleton */}
        <div className="h-10 w-56 mx-auto rounded-full bg-surface-container/40 border border-white/5" />

        {/* Time Range Filter Skeleton */}
        <div className="h-11 rounded-full bg-surface-container/40 border border-white/5 p-1 grid grid-cols-3 gap-1">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-full bg-white/5" />
          ))}
        </div>

        {/* Chart Card Skeleton */}
        <div className="rounded-3xl bg-surface-container/40 border border-white/5 p-5 pt-6 pb-7 flex gap-3">
          <div className="w-10 h-[220px] flex flex-col justify-between py-1 shrink-0">
            <div className="h-3 w-7 rounded bg-white/10" />
            <div className="h-3 w-7 rounded bg-white/10" />
            <div className="h-3 w-7 rounded bg-white/10" />
            <div className="h-3 w-7 rounded bg-white/10" />
          </div>
          <div className="flex-1 h-[220px] rounded-2xl bg-white/5" />
        </div>

        {/* History Logs Skeleton */}
        <div className="rounded-3xl bg-surface-container/30 border border-white/5 p-5 space-y-3">
          <div className="h-4 w-32 rounded bg-white/10" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-14 rounded-2xl bg-white/5 border border-white/5 px-4 flex items-center justify-between"
            >
              <div className="space-y-1.5">
                <div className="h-4 w-20 rounded bg-white/15" />
                <div className="h-3 w-24 rounded bg-white/5" />
              </div>
              <div className="w-8 h-8 rounded-lg bg-white/10" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
