export default function HistoryLoading() {
  return (
    <div className="min-h-screen bg-background pb-32 text-on-surface animate-pulse">
      {/* Skeleton Header */}
      <div className="h-16 border-b border-white/5 bg-surface-container/30 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10" />
          <div className="h-5 w-28 rounded bg-white/10" />
        </div>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-white/10" />
          <div className="w-9 h-9 rounded-full bg-white/10" />
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-container-padding mt-4 md:mt-8 space-y-gutter">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter">
          {/* Streak Hero Card Skeleton */}
          <div className="md:col-span-8 h-72 rounded-3xl bg-surface-container/50 border border-white/5 p-6 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="h-4 w-36 rounded bg-white/10" />
              <div className="h-10 w-52 rounded bg-white/15" />
            </div>
            <div className="grid grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-20 rounded-2xl bg-white/5 border border-white/5" />
              ))}
            </div>
          </div>

          {/* Month Calendar Grid Skeleton */}
          <div className="md:col-span-4 h-72 rounded-3xl bg-surface-container/40 border border-white/5 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="h-5 w-28 rounded bg-white/10" />
              <div className="flex gap-2">
                <div className="w-7 h-7 rounded-lg bg-white/10" />
                <div className="w-7 h-7 rounded-lg bg-white/10" />
              </div>
            </div>
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: 28 }).map((_, i) => (
                <div key={i} className="h-7 rounded-lg bg-white/5" />
              ))}
            </div>
          </div>

          {/* Daily Nutrition Details & Meal Cards Skeleton */}
          <div className="md:col-span-12 space-y-4">
            <div className="h-28 rounded-3xl bg-surface-container/40 border border-white/5 p-5 flex items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="h-5 w-48 rounded bg-white/10" />
                <div className="h-3.5 w-36 rounded bg-white/5" />
              </div>
              <div className="h-8 w-32 rounded-full bg-white/10" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-40 rounded-2xl bg-surface-container/30 border border-white/5 p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="h-4 w-24 rounded bg-white/10" />
                    <div className="w-8 h-8 rounded-lg bg-white/5" />
                  </div>
                  <div className="h-6 w-20 rounded bg-white/15" />
                  <div className="h-3 w-28 rounded bg-white/5" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
