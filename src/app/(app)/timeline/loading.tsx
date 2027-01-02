import { SkeletonDay } from "@/components/skeleton";

const hours = Array.from({ length: 25 }, (_, hour) => hour);
const button = "skeleton size-11 rounded-lg sm:size-9";

/** The empty calendar in the same place as the real one: a day on a phone, a week on a wide screen. */
export default function TimelineLoading() {
  return (
    <div aria-busy="true" className="flex h-full flex-col overflow-hidden">
      <p className="sr-only" role="status">Memuat Timeline</p>
      <div className="flex shrink-0 items-center gap-1 border-b border-border bg-card px-2 py-1.5 sm:gap-2 sm:px-4 sm:py-3">
        <div className={button} />
        <div className="skeleton h-5 w-24 rounded" />
        <div className={button} />
        <div className={`${button} ml-auto sm:w-40`} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col border-x border-b border-border bg-card">
        <div className="hidden h-[61px] shrink-0 border-b border-border md:block" />
        <div className="relative my-2.5 ml-12 min-h-0 flex-1 border-l border-border md:ml-16">
          {hours.map((hour) => (
            <div key={hour} className={`absolute inset-x-0 border-t border-border/80 ${hour % 2 ? "[@media(max-height:710px)]:hidden" : ""}`} style={{ top: `${hour / 0.24}%` }}>
              <span className="absolute right-full mr-2 -translate-y-1/2 font-mono text-[11px] leading-none tabular-nums text-muted-foreground">{String(hour).padStart(2, "0")}:00</span>
            </div>
          ))}
          <div className="absolute inset-0 grid md:grid-cols-7">
            {hours.slice(0, 7).map((day) => <div key={day} className={`relative border-r border-border/80 last:border-r-0 ${day ? "hidden md:block" : ""}`}><SkeletonDay date={day} /></div>)}
          </div>
        </div>
      </div>
    </div>
  );
}
