const card = "rounded-xl border border-border bg-card p-4 sm:p-5";

export default function SettingsLoading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-2xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <p className="sr-only" role="status">Memuat Settings</p>
      <div className={`${card} flex items-center justify-between`}><h2 className="font-semibold">Tampilan</h2><div className="skeleton h-11 w-32 rounded-lg" /></div>
      {[3, 6, 2].map((rows) => (
        <div key={rows} className={`${card} space-y-3`}>{Array.from({ length: rows }, (_, row) => <div key={row} className="skeleton h-11 rounded-lg" />)}</div>
      ))}
    </div>
  );
}
