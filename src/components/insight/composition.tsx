"use client";

import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Card, Cells, Dot, classMeta, dateLabel } from "@/components/insight/chart-parts";
import type { InsightCategory } from "@/components/insight/insight-view";
import { formatHours } from "@/lib/format";
import { type InsightBlock, type Period, type Range, bucketsFor, categoryTotals, classOrder, classTotals, inRange, recordedDays } from "@/lib/insight";

export function bucketTitle(bucket: Range) {
  return bucket.start === bucket.end ? dateLabel(bucket.start, { weekday: "short", day: "numeric", month: "short" }) : `${dateLabel(bucket.start)} – ${dateLabel(bucket.end)}`;
}

/** Keeps axis labels apart on a phone. */
export const showLabel = (index: number, count: number) => count <= 12 || index % Math.ceil(count / 8) === 0;

export function Composition({ period, range, today, blocks, categories, classes, onOpen }: {
  period: Period;
  range: Range;
  today: string;
  blocks: InsightBlock[];
  categories: InsightCategory[];
  classes: InsightCategory["classification"][];
  onOpen: (cat: number) => void;
}) {
  const [active, setActive] = useState<number | null>(null);
  const { bars, whole, totals, highest } = useMemo(() => {
    const inside = inRange(blocks, range);
    const average = (list: InsightBlock[]) => {
      const days = recordedDays(list);
      const sums = classTotals(list, classes);
      return { days, values: classOrder.map((name) => (days ? sums[name] / days : 0)) };
    };
    const list = bucketsFor(period, range).map((bucket) => ({ bucket, ...average(inRange(inside, bucket)) }));
    return {
      bars: list,
      whole: average(inside),
      totals: [...categoryTotals(inside)],
      highest: Math.max(1, ...list.map((bar) => bar.values.reduce((sum, value) => sum + value, 0))),
    };
  }, [blocks, classes, period, range]);

  const shown = active === null ? whole : bars[active];
  const describe = (index: number) => {
    const bar = bars[index];
    return `${bucketTitle(bar.bucket)}: ${bar.days ? classOrder.map((name, i) => `${classMeta[name].label} ${formatHours(bar.values[i])}`).join(", ") : "belum dicatat"}`;
  };

  return (
    <Card label="Waktu habis ke mana">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <span className="min-w-28 font-medium">{active === null ? "Rata-rata harian" : bucketTitle(bars[active].bucket)}</span>
        {classOrder.map((name, index) => (
          <span key={name} className="inline-flex items-center gap-1.5"><Dot color={classMeta[name].color} />{classMeta[name].label}<span className="min-w-10 tabular-nums text-muted-foreground">{shown.days ? formatHours(shown.values[index]) : "–"}</span></span>
        ))}
      </div>

      <Cells label="Rata-rata jam per hari menurut jenis waktu" count={bars.length} active={active} onActive={setActive} className="flex h-52 gap-0.5 sm:gap-1.5">
        {(cell) => bars.map((bar, index) => (
          <div key={bar.bucket.start} {...cell(index, describe(index))} className={`flex min-w-0 flex-1 flex-col rounded-sm ${active === index ? "bg-muted" : ""}`}>
            <div className="mx-auto flex w-full max-w-7 flex-1 flex-col justify-end gap-0.5">
              {bar.days ? [...classOrder].reverse().map((name) => {
                const value = bar.values[classOrder.indexOf(name)];
                return value ? <span key={name} className="w-full rounded-[2px] transition-[height] duration-200 motion-reduce:transition-none" style={{ height: `${(value / highest) * 92}%`, background: classMeta[name].color }} /> : null;
              }) : bar.bucket.start <= today ? <span className="h-10 w-full rounded-[3px] border border-dashed border-muted-foreground/50" /> : null}
            </div>
            <span aria-hidden="true" className="mt-1.5 flex h-4 justify-center whitespace-nowrap text-[11px] text-muted-foreground">{showLabel(index, bars.length) ? bar.bucket.label : ""}</span>
          </div>
        ))}
      </Cells>

      {totals.length ? (
        <ul aria-label="Total per kategori" className="mt-5 grid gap-x-6 border-t border-border pt-3 sm:grid-cols-2 xl:grid-cols-3">
          {totals.map(([cat, minutes]) => (
            <li key={cat}>
              <button type="button" aria-haspopup="dialog" onClick={() => onOpen(cat)} className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
                <Dot color={categories[cat].color} />
                <span className="w-24 truncate">{categories[cat].name}</span>
                <span aria-hidden="true" className="h-1.5 flex-1 rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${(minutes / totals[0][1]) * 100}%`, background: categories[cat].color }} /></span>
                <span className="w-16 text-right tabular-nums text-muted-foreground">{formatHours(minutes)}</span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
