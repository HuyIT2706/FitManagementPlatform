export default function PtStudentsLoading() {
  return (
    <main className="max-w-7xl mx-auto px-container-padding mt-3 sm:mt-4 md:mt-8 space-y-4 sm:space-y-6 animate-pulse">
      {/* Header Summary & Add Student Action Skeleton */}
      <div className="rounded-2xl sm:rounded-3xl bg-surface-container/50 border border-white/5 p-4 sm:p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="space-y-2.5">
          <div className="h-7 w-64 max-w-full rounded bg-white/15" />
          <div className="h-3.5 w-80 max-w-full rounded bg-white/5" />
        </div>
        <div className="h-10 w-full sm:w-44 rounded-2xl bg-white/10 shrink-0" />
      </div>

      {/* Student Roster Cards Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl sm:rounded-2xl bg-surface-container/40 border border-white/5 p-3.5 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/10 shrink-0" />
                <div className="space-y-2">
                  <div className="h-4 w-32 rounded bg-white/15" />
                  <div className="h-3 w-24 rounded bg-white/5" />
                </div>
              </div>
              <div className="space-y-1.5 text-right">
                <div className="h-4 w-10 rounded bg-white/15 ml-auto" />
                <div className="h-3 w-16 rounded bg-white/5" />
              </div>
            </div>
            <div className="pt-3 border-t border-white/5">
              <div className="h-9 rounded-xl bg-white/5" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
