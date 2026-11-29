export default function StudentDetailLoading() {
  return (
    <main className="max-w-6xl mx-auto px-container-padding mt-4 md:mt-8 space-y-6 animate-pulse">
      <div className="w-10 h-10 rounded-full bg-surface-container/50 border border-white/10" />

      <div className="h-36 rounded-3xl bg-surface-container/50 border border-white/5 p-6 flex items-center gap-5">
        <div className="w-20 h-20 rounded-full bg-white/10 shrink-0" />
        <div className="flex-1 space-y-3">
          <div className="h-6 w-48 rounded bg-white/15" />
          <div className="h-3.5 w-60 rounded bg-white/5" />
          <div className="h-2.5 w-full max-w-md rounded-full bg-white/10" />
        </div>
      </div>

      <div className="h-12 rounded-2xl bg-surface-container/40 border border-white/5" />

      <div className="h-80 rounded-3xl bg-surface-container/40 border border-white/5 p-6 space-y-4">
        <div className="h-5 w-44 rounded bg-white/10" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-11 rounded-xl bg-white/5" />
          ))}
        </div>
        <div className="h-40 rounded-2xl bg-white/5" />
      </div>
    </main>
  );
}
