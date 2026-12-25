"use client";

import { useMemo, useState } from "react";
import { Card, Cells, dateLabel, shade } from "@/components/insight/chart-parts";
import { shiftDateKey } from "@/lib/date";
import { formatHours } from "@/lib/format";
import { type InsightBlock, type Range, dayCount, productiveByDay, weekday } from "@/lib/insight";
import type { CategoryClassification } from "@/lib/types";

const levels = [0, 0.3, 0.5, 0.75, 1];
const level = (minutes: number) => (minutes === 0 ? 0 : minutes <= 120 ? 1 : minutes <= 240 ? 2 : minutes <= 360 ? 3 : 4);

export function YearMap({ range, today, blocks, classes }: { range: Range; today: string; blocks: InsightBlock[]; classes: CategoryClassification[] }) {
  const [active, setActive] = useState<number | null>(null);
  const year = (range.end < today ? range.end : today).slice(0, 4);
  const days = useMemo(() => productiveByDay(blocks, classes), [blocks, classes]);
  const first = `${year}-01-01`;
  const lastPast = today < `${year}-12-31` ? today : `${year}-12-31`;
  const past = dayCount({ start: first, end: lastPast });

  // Two half years: side by side on a wide screen, stacked on a phone.
  const halves = [{ start: first, end: `${year}-06-30`, month: 1 }, { start: `${year}-07-01`, end: `${year}-12-31`, month: 7 }].map((half) => {
    const offset = weekday(half.start);
    const count = dayCount(half);
    return { ...half, offset, count, base: dayCount({ start: first, end: half.start }) - 1, columns: Math.ceil((offset + count) / 7) };
  });

  const describe = (index: number) => {
    const date = shiftDateKey(first, index);
    const minutes = days.get(date);
    return `${dateLabel(date)}: ${minutes === undefined ? "belum dicatat" : `${formatHours(minutes)} produktif`}`;
  };

  return (
    <Card label={`Peta produktif ${year}`}>
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{active === null ? year : describe(active)}</span>
        <span aria-hidden="true" className="flex items-center gap-1">0{levels.map((share) => <span key={share} className="size-2.5 rounded-[2px]" style={{ background: shade(share) }} />)}6+ j</span>
      </div>
      <Cells label={`Jam produktif setiap hari pada ${year}`} count={past} active={active} onActive={setActive} stepX={7} stepY={1} className="flex flex-col gap-4 md:flex-row md:gap-2">
        {(cell) => halves.map((half) => (
          <div key={half.start} role="presentation" className="min-w-0 flex-1">
            <div aria-hidden="true" className="mb-1 grid h-4 gap-[2px] text-[11px] text-muted-foreground" style={{ gridTemplateColumns: `repeat(${half.columns}, minmax(0, 1fr))` }}>
              {Array.from({ length: 6 }, (_, index) => {
                const start = `${year}-${String(half.month + index).padStart(2, "0")}-01`;
                const column = Math.floor((half.offset + dayCount({ start: half.start, end: start }) - 1) / 7) + 1;
                return <span key={start} className="whitespace-nowrap" style={{ gridColumn: `${column} / span 3`, gridRow: 1 }}>{dateLabel(start, { month: "short" })}</span>;
              })}
            </div>
            <div role="presentation" className="grid grid-flow-col gap-[2px]" style={{ gridTemplateRows: "repeat(7, auto)", gridTemplateColumns: `repeat(${half.columns}, minmax(0, 1fr))` }}>
              {Array.from({ length: half.count }, (_, day) => {
                const index = half.base + day;
                const minutes = days.get(shiftDateKey(first, index));
                const position = day === 0 ? { gridRow: half.offset + 1, gridColumn: 1 } : undefined;
                if (index >= past) return <span key={index} aria-hidden="true" className="aspect-square" style={position} />;
                return (
                  <span
                    key={index}
                    {...cell(index, describe(index))}
                    className={`aspect-square rounded-[2px] ${minutes === undefined ? "border border-dashed border-muted-foreground/45" : ""} ${active === index ? "outline-2 outline-foreground" : ""}`}
                    style={{ ...position, background: minutes === undefined ? undefined : shade(levels[level(minutes)]) }}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </Cells>
    </Card>
  );
}
