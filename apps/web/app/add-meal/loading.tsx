export default function AddMealLoading() {
  return (
    <div className="min-h-screen bg-background text-on-surface animate-pulse">
      {/* Skeleton Header */}
      <div className="h-14 border-b border-white/5 bg-surface-container/30 px-3 sm:px-4 flex items-center justify-between">
        <div className="w-16 flex items-center">
          <div className="w-8 h-8 rounded-full bg-white/10" />
        </div>
        <div className="h-8 w-36 rounded-full bg-white/10" />
        <div className="w-16 flex items-center justify-end gap-1.5">
          <div className="w-8 h-8 rounded-full bg-white/10" />
          <div className="w-8 h-8 rounded-full bg-white/10" />
        </div>
      </div>

      <main className="p-4 max-w-2xl mx-auto space-y-6 pb-32">
        {/* Selected Items Summary Skeleton */}
        <div className="h-24 rounded-2xl bg-surface-container/50 border border-white/5 p-4 flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-4 w-32 rounded bg-white/10" />
            <div className="h-3 w-48 rounded bg-white/5" />
          </div>
          <div className="h-7 w-20 rounded-full bg-white/15" />
        </div>

        {/* Search & Filter Skeleton */}
        <div className="space-y-3">
          <div className="h-12 rounded-2xl bg-surface-container/40 border border-white/5" />
          <div className="flex gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-8 w-20 rounded-full bg-surface-container/40 border border-white/5"
              />
            ))}
          </div>
        </div>

        {/* Food List Skeleton */}
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-20 rounded-2xl bg-surface-container/30 border border-white/5 p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 flex-1">
                <div className="w-12 h-12 rounded-xl bg-white/10 shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-44 max-w-full rounded bg-white/15" />
                  <div className="h-3 w-28 rounded bg-white/5" />
                </div>
              </div>
              <div className="w-9 h-9 rounded-full bg-white/10 shrink-0" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
