export default function TrainingLoading() {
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

      <main className="max-w-7xl mx-auto px-container-padding md:mt-8 space-y-6 pt-4">
        {/* VIP Coach / Training Banner Skeleton */}
        <div className="h-32 rounded-3xl bg-surface-container/50 border border-white/5 p-6 flex items-center justify-between gap-4">
          <div className="space-y-3 flex-1">
            <div className="h-4 w-36 rounded bg-white/10" />
            <div className="h-7 w-64 max-w-full rounded bg-white/15" />
            <div className="h-3 w-48 max-w-full rounded bg-white/5" />
          </div>
          <div className="hidden sm:block w-28 h-10 rounded-full bg-white/10 shrink-0" />
        </div>

        {/* Daily Burned Calories Strip Skeleton */}
        <div className="h-20 rounded-3xl bg-surface-container/40 border border-white/5 p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10" />
            <div className="space-y-2">
              <div className="h-4 w-44 rounded bg-white/10" />
              <div className="h-3 w-56 rounded bg-white/5" />
            </div>
          </div>
          <div className="h-9 w-32 rounded-full bg-white/10 shrink-0" />
        </div>

        {/* Assigned Workout & Meal Plan Cards Skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="h-44 rounded-3xl bg-surface-container/40 border border-white/5 p-5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between">
                <div className="h-5 w-40 rounded bg-white/10" />
                <div className="w-9 h-9 rounded-xl bg-white/10" />
              </div>
              <div className="space-y-2">
                <div className="h-4 w-full rounded bg-white/5" />
                <div className="h-4 w-3/4 rounded bg-white/5" />
              </div>
              <div className="h-8 w-28 rounded-full bg-white/10" />
            </div>
          ))}
        </div>

        {/* Exercise Library Filter + Grid Skeleton */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2 overflow-hidden">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-9 w-20 rounded-full bg-surface-container/40 border border-white/5" />
              ))}
            </div>
            <div className="h-10 w-full sm:w-64 rounded-2xl bg-surface-container/40 border border-white/5" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-56 rounded-2xl bg-surface-container/30 border border-white/5 p-4 flex flex-col justify-between"
              >
                <div className="h-28 rounded-xl bg-white/5" />
                <div className="space-y-2">
                  <div className="h-4 w-3/4 rounded bg-white/10" />
                  <div className="h-3 w-1/2 rounded bg-white/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
