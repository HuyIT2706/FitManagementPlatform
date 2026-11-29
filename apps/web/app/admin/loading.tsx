export default function AdminLoading() {
  return (
    <div className="space-y-4 sm:space-y-6 md:space-y-8 animate-pulse">
      {/* Admin Section Header Skeleton */}
      <div className="h-16 rounded-2xl bg-surface-container/40 border border-white/5 px-5 flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-5 w-48 rounded bg-white/10" />
          <div className="h-3 w-64 max-w-full rounded bg-white/5" />
        </div>
        <div className="h-9 w-28 rounded-xl bg-white/10" />
      </div>

      {/* Bento Metrics Grid Skeleton */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-surface-container/40 border border-white/5 p-4 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-20 rounded bg-white/10" />
              <div className="w-8 h-8 rounded-xl bg-white/10" />
            </div>
            <div className="h-7 w-16 rounded bg-white/15" />
          </div>
        ))}
      </div>

      {/* Analytics Split Cards Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="h-64 rounded-3xl bg-surface-container/30 border border-white/5 p-6 space-y-4"
          >
            <div className="h-5 w-44 rounded bg-white/10" />
            <div className="space-y-3 pt-2">
              {Array.from({ length: 4 }).map((__, j) => (
                <div key={j} className="h-8 rounded-xl bg-white/5" />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Recent Activity Columns Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="h-60 rounded-3xl bg-surface-container/30 border border-white/5 p-6 space-y-4"
          >
            <div className="h-5 w-40 rounded bg-white/10" />
            {Array.from({ length: 3 }).map((__, j) => (
              <div key={j} className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white/10" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-36 rounded bg-white/10" />
                  <div className="h-3 w-24 rounded bg-white/5" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
