const block = "rounded-xl border border-border bg-card";

export default function InsightLoading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-7xl animate-pulse space-y-4 px-4 py-6 motion-reduce:animate-none sm:px-6 lg:px-8 lg:py-8">
      <div className="h-11 w-full max-w-md rounded-lg bg-muted" />
      <div className={`${block} h-80 sm:h-52`} />
      <div className={`${block} h-96`} />
      <div className={`${block} h-80 md:h-52`} />
      <div className="grid gap-4 xl:grid-cols-2"><div className={`${block} h-80`} /><div className={`${block} h-80`} /></div>
    </div>
  );
}
