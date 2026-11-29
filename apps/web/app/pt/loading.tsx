export default function PtLoading() {
  return (
    <main className="max-w-7xl mx-auto px-container-padding mt-3 sm:mt-4 md:mt-8 space-y-4 sm:space-y-6 animate-pulse">
      {/* Welcome Header Skeleton */}
      <div className="h-24 rounded-3xl bg-surface-container/50 border border-white/5 p-6 flex items-center justify-between">
        <div className="space-y-2.5">
          <div className="h-6 w-52 rounded bg-white/15" />
          <div className="h-3.5 w-72 max-w-full rounded bg-white/5" />
        </div>
        <div className="hidden sm:block w-12 h-12 rounded-2xl bg-white/10" />
      </div>

      {/* Bento Stats Bar Skeleton */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-surface-container/40 border border-white/5 p-4 flex items-center justify-between"
          >
            <div className="space-y-2">
              <div className="h-3 w-20 rounded bg-white/10" />
              <div className="h-6 w-14 rounded bg-white/15" />
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/10" />
          </div>
        ))}
      </div>

      {/* Schedule & Roster Split Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        <div className="lg:col-span-8 rounded-3xl bg-surface-container/40 border border-white/5 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-5 w-44 rounded bg-white/10" />
            <div className="h-8 w-24 rounded-full bg-white/5" />
          </div>
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-20 rounded-2xl bg-white/5 border border-white/5 p-4 flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-white/10" />
                <div className="space-y-2">
                  <div className="h-4 w-36 rounded bg-white/10" />
                  <div className="h-3 w-24 rounded bg-white/5" />
                </div>
              </div>
              <div className="h-8 w-24 rounded-xl bg-white/10" />
            </div>
          ))}
        </div>

        <div className="lg:col-span-4 rounded-3xl bg-surface-container/30 border border-white/5 p-6 space-y-4">
          <div className="h-5 w-36 rounded bg-white/10" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 py-2">
              <div className="w-10 h-10 rounded-full bg-white/10 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-28 rounded bg-white/10" />
                <div className="h-3 w-20 rounded bg-white/5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
