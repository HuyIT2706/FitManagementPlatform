export default function PtProfileLoading() {
  return (
    <main className="max-w-4xl mx-auto px-3 sm:px-4 md:px-container-padding mt-3 sm:mt-4 md:mt-8 space-y-4 sm:space-y-6 animate-pulse">
      {/* PT Profile Hero Card Skeleton */}
      <section className="rounded-2xl sm:rounded-3xl bg-surface-container/50 border border-white/5 p-5 sm:p-6 md:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white/10 shrink-0" />
          <div className="flex-1 space-y-2.5 w-full">
            <div className="h-6 w-48 rounded bg-white/15 mx-auto sm:mx-0" />
            <div className="h-3.5 w-56 max-w-full rounded bg-white/5 mx-auto sm:mx-0" />
            <div className="h-8 w-36 rounded-full bg-white/10 mx-auto sm:mx-0" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/5">
          <div className="h-16 rounded-2xl bg-white/5" />
          <div className="h-16 rounded-2xl bg-white/5" />
        </div>
      </section>

      {/* PT Code & QR Card Skeleton */}
      <section className="rounded-2xl sm:rounded-3xl bg-surface-container/40 border border-white/5 p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5">
        <div className="w-36 h-36 rounded-2xl bg-white/10 shrink-0" />
        <div className="flex-1 space-y-3 w-full">
          <div className="h-5 w-44 rounded bg-white/15" />
          <div className="h-3.5 w-64 max-w-full rounded bg-white/5" />
          <div className="h-10 w-40 rounded-xl bg-white/10" />
        </div>
      </section>

      {/* Account Settings List Skeleton */}
      <section className="rounded-2xl sm:rounded-3xl bg-surface-container/30 border border-white/5 p-4 space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-12 rounded-xl bg-white/5" />
        ))}
      </section>
    </main>
  );
}
