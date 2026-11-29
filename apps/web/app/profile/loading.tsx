export default function ProfileLoading() {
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

      <main className="px-4 md:px-10 pt-4 max-w-7xl mx-auto flex flex-col gap-4">
        {/* Profile Header Hero Skeleton */}
        <section className="rounded-2xl bg-surface-container/50 border border-white/5 p-5 sm:p-6 md:p-8 flex flex-col md:flex-row items-center gap-4 sm:gap-6">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white/10 shrink-0" />
          <div className="flex-1 space-y-2.5 w-full">
            <div className="h-6 w-44 rounded bg-white/15 mx-auto md:mx-0" />
            <div className="h-3.5 w-52 max-w-full rounded bg-white/5 mx-auto md:mx-0" />
            <div className="h-8 w-40 rounded-lg bg-white/10 mx-auto md:mx-0" />
          </div>
          <div className="h-9 w-36 rounded-full bg-white/10 shrink-0" />
        </section>

        {/* PT Coach Bind Card Skeleton */}
        <div className="h-28 rounded-2xl bg-surface-container/40 border border-white/5 p-5 flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-4 w-40 rounded bg-white/10" />
            <div className="h-3 w-56 max-w-full rounded bg-white/5" />
          </div>
          <div className="h-9 w-28 rounded-xl bg-white/10 shrink-0" />
        </div>

        {/* Biometrics Grid Skeleton */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-surface-container/40 border border-white/5 p-4 flex flex-col justify-between"
            >
              <div className="h-3 w-16 rounded bg-white/10" />
              <div className="h-7 w-20 rounded bg-white/15" />
            </div>
          ))}
          <div className="col-span-2 md:col-span-4 h-28 rounded-2xl bg-surface-container/40 border border-white/5 p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white/10 shrink-0" />
                <div className="space-y-2">
                  <div className="h-3 w-16 rounded bg-white/10" />
                  <div className="h-5 w-28 rounded bg-white/15" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Transformation Journey Skeleton */}
        <div className="h-80 rounded-2xl bg-surface-container/40 border border-white/5 p-5 space-y-4">
          <div className="h-5 w-48 rounded bg-white/10" />
          <div className="h-56 rounded-2xl bg-white/5" />
        </div>

        {/* Daily Macro Target Master Skeleton */}
        <div className="h-48 rounded-2xl bg-surface-container/40 border border-white/5 p-5 space-y-4">
          <div className="h-5 w-52 rounded bg-white/10" />
          <div className="h-8 w-36 rounded bg-white/15" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-14 rounded-xl bg-white/5" />
            ))}
          </div>
        </div>

        {/* Settings List Skeleton */}
        <div className="h-36 rounded-2xl bg-surface-container/30 border border-white/5 p-4 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-9 rounded-xl bg-white/5" />
          ))}
        </div>
      </main>
    </div>
  );
}
