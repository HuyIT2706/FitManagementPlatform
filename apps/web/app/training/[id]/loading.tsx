export default function ExerciseDetailLoading() {
  return (
    <div className="min-h-screen bg-background text-on-surface flex flex-col animate-pulse">
      {/* Skeleton Header */}
      <div className="h-14 sm:h-16 border-b border-white/5 bg-surface-container/30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3">
          <div className="w-10 h-10 rounded-full bg-white/10 shrink-0" />
          <div className="h-5 w-48 max-w-[50%] rounded bg-white/10" />
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-10 h-10 rounded-full bg-white/10" />
            <div className="w-10 h-10 rounded-full bg-white/10" />
          </div>
        </div>
      </div>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-7 pb-28">
        <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
          {/* Left Media Column Skeleton */}
          <div className="lg:col-span-6">
            <div className="h-80 sm:h-96 rounded-3xl bg-surface-container/50 border border-white/5" />
          </div>

          {/* Right Details Column Skeleton */}
          <div className="lg:col-span-6 space-y-5 mt-5 lg:mt-0">
            {/* Segmented Control Skeleton */}
            <div className="h-11 rounded-full bg-surface-container/40 border border-white/5 p-1 grid grid-cols-3 gap-1">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="rounded-full bg-white/5" />
              ))}
            </div>

            {/* Tag Pills & Title Skeleton */}
            <div className="space-y-3">
              <div className="flex gap-2">
                <div className="h-6 w-20 rounded-full bg-white/10" />
                <div className="h-6 w-24 rounded-full bg-white/10" />
                <div className="h-6 w-20 rounded-full bg-white/10" />
              </div>
              <div className="h-8 w-3/4 rounded bg-white/15" />
              <div className="h-4 w-full rounded bg-white/5" />
              <div className="h-4 w-5/6 rounded bg-white/5" />
            </div>

            {/* Prescription Cards Skeleton */}
            <div className="grid grid-cols-2 gap-3">
              <div className="h-24 rounded-2xl bg-surface-container/40 border border-white/5 p-4 space-y-2">
                <div className="h-3 w-20 rounded bg-white/10" />
                <div className="h-6 w-24 rounded bg-white/15" />
              </div>
              <div className="h-24 rounded-2xl bg-surface-container/40 border border-white/5 p-4 space-y-2">
                <div className="h-3 w-20 rounded bg-white/10" />
                <div className="h-6 w-24 rounded bg-white/15" />
              </div>
            </div>

            {/* Instruction Steps Skeleton */}
            <div className="rounded-3xl bg-surface-container/30 border border-white/5 p-5 space-y-3">
              <div className="h-5 w-40 rounded bg-white/10" />
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-12 rounded-2xl bg-white/5" />
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
