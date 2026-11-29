export default function PtScheduleLoading() {
  return (
    <main className="w-full overflow-x-hidden max-w-6xl mx-auto px-3 sm:px-6 mt-3 sm:mt-4 md:mt-8 space-y-4 sm:space-y-6 animate-pulse">
      {/* Top Banner & Toolbar Controls Skeleton */}
      <section className="rounded-2xl sm:rounded-3xl bg-surface-container/50 border border-white/5 p-4 sm:p-6 md:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="space-y-2">
            <div className="h-6 w-32 rounded-full bg-white/10" />
            <div className="h-3.5 w-60 max-w-full rounded bg-white/5" />
          </div>
          <div className="h-10 w-full sm:w-40 rounded-2xl bg-white/10 shrink-0" />
        </div>

        <div className="pt-3 border-t border-white/5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="h-10 w-52 rounded-2xl bg-white/5" />
          <div className="h-10 w-full sm:w-48 rounded-2xl bg-white/5" />
        </div>
      </section>

      {/* Monthly Calendar Grid Skeleton */}
      <section className="rounded-2xl sm:rounded-3xl bg-surface-container/40 border border-white/5 p-4 sm:p-6 space-y-3">
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-5 rounded bg-white/10" />
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 35 }).map((_, i) => (
            <div
              key={i}
              className="h-14 sm:h-24 rounded-xl bg-white/5 border border-white/5"
            />
          ))}
        </div>
      </section>
    </main>
  );
}
