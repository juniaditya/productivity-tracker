const card = "rounded-xl border border-border bg-card p-3 sm:p-5";

export default function HabitsLoading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-[1500px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Habits</h1>
      <p className="sr-only" role="status">Memuat Habits</p>
      <div className="space-y-4">
        <div className={card}>
          <div className="flex items-center justify-between"><div className="skeleton size-11 rounded-lg" /><div className="skeleton h-5 w-28 rounded" /><div className="skeleton size-11 rounded-lg" /></div>
          <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, habit) => <div key={habit} className="skeleton h-16 rounded-xl" />)}</div>
        </div>
        <div className={card}>
          <div className="skeleton mx-auto h-11 w-48 rounded-lg sm:mx-0" />
          <div className="mt-4 space-y-2">{Array.from({ length: 6 }, (_, row) => <div key={row} className="skeleton h-8 rounded" />)}</div>
        </div>
      </div>
    </div>
  );
}
