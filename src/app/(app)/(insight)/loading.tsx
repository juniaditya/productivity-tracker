const block = "skeleton rounded-xl border border-border";

export default function InsightLoading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="h-11 w-full max-w-md rounded-lg skeleton" />
      <div className={`${block} h-80 sm:h-52`} />
      <div className={`${block} h-96`} />
      <div className={`${block} h-80 md:h-52`} />
      <div className="grid gap-4 xl:grid-cols-2"><div className={`${block} h-80`} /><div className={`${block} h-80`} /></div>
    </div>
  );
}
