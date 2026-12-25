"use client";

import { useMemo, useState } from "react";
import { Card, Cells, Dot, Toggle, shade } from "@/components/insight/chart-parts";
import type { InsightCategory } from "@/components/insight/insight-view";
import { minuteLabel } from "@/lib/format";
import { type InsightBlock, type Period, type Range, bestHours, compareRanges, typicalDay, weekday } from "@/lib/insight";

const dayNames = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

type Props = {
  period: Period;
  range: Range;
  today: string;
  blocks: InsightBlock[];
  categories: InsightCategory[];
  classes: InsightCategory["classification"][];
};

export function TimePattern(props: Props) {
  const [view, setView] = useState<"hours" | "day">("hours");
  return (
    <Card label="Pola waktu">
      <Toggle label="Pola waktu" value={view} onChange={setView} options={[{ value: "hours", label: "Jam terbaik" }, { value: "day", label: "Hari tipikal" }]} />
      {view === "hours" ? <BestHours {...props} /> : <TypicalDay {...props} />}
    </Card>
  );
}

function BestHours({ blocks, classes, range }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const grid = useMemo(() => bestHours(blocks, classes, range).flat(), [blocks, classes, range]);
  const best = grid.reduce<number | null>((top, value, index) => (value && (top === null || value > (grid[top] ?? 0)) ? index : top), null);
  const describe = (index: number) => {
    const start = (index % 12) * 120;
    const value = grid[index];
    return `${dayNames[Math.floor(index / 12)]} ${minuteLabel(start)}–${minuteLabel(start + 120)}: ${value === null ? "belum dicatat" : `${Math.round(value * 100)}% produktif`}`;
  };
  const shown = active ?? best;

  return (
    <div className="mt-4">
      <p className="mb-3 min-h-4 text-xs font-medium">{shown === null ? "Belum ada jam produktif" : describe(shown)}</p>
      <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-y-1.5">
        <div aria-hidden="true" className="grid grid-rows-7 gap-1 text-[11px] text-muted-foreground">{dayNames.map((name) => <span key={name} className="flex items-center">{name}</span>)}</div>
        <Cells label="Porsi produktif menurut hari dan jam" count={84} active={active} onActive={setActive} stepY={12} className="grid grid-cols-12 gap-1">
          {(cell) => grid.map((value, index) => (
            <span
              key={index}
              {...cell(index, describe(index))}
              className={`h-7 rounded-[3px] ${value === null ? "border border-dashed border-muted-foreground/45" : ""} ${shown === index ? "outline-2 outline-foreground" : ""}`}
              style={{ background: value === null ? undefined : shade(value) }}
            />
          ))}
        </Cells>
        <span />
        <div aria-hidden="true" className="grid grid-cols-12 gap-1 text-[11px] tabular-nums text-muted-foreground">{Array.from({ length: 12 }, (_, index) => <span key={index}>{index % 2 ? "" : String(index * 2).padStart(2, "0")}</span>)}</div>
      </div>
    </div>
  );
}

function TypicalDay({ period, range, today, blocks, categories }: Props) {
  const [mode, setMode] = useState<"change" | "weekend">("change");
  const [active, setActive] = useState<number | null>(null);

  const ribbons = useMemo(() => {
    const rows = mode === "change"
      ? compareRanges(period, range, today).map((row) => ({ label: row.label, segments: typicalDay(blocks, row.range, () => true) }))
      : [
          { label: "Kerja", segments: typicalDay(blocks, range, (date) => weekday(date) < 5) },
          { label: "Libur", segments: typicalDay(blocks, range, (date) => weekday(date) >= 5) },
        ];
    return rows.map((row, index) => ({ ...row, base: rows.slice(0, index).reduce((sum, item) => sum + (item.segments?.length ?? 0), 0) }));
  }, [mode, period, range, today, blocks]);

  const flat = ribbons.flatMap((row) => (row.segments ?? []).map((segment) => ({ row: row.label, ...segment })));
  const used = [...new Set(flat.map((segment) => segment.cat))].filter((cat) => cat !== null);
  const describe = (index: number) => {
    const segment = flat[index];
    return `${segment.row}: ${segment.cat === null ? "Belum dicatat" : categories[segment.cat].name} ${minuteLabel(segment.start)}–${minuteLabel(segment.end)}`;
  };

  return (
    <div className="mt-4">
      <Toggle label="Pembanding" value={mode} onChange={(value) => { setMode(value); setActive(null); }} options={[{ value: "change", label: "Perubahan" }, { value: "weekend", label: "Kerja & libur" }]} />
      <p className="mb-2 mt-4 min-h-4 text-xs font-medium">{active === null ? "" : describe(active)}</p>
      <Cells label="Hari tipikal dalam 24 jam" count={flat.length} active={active} onActive={setActive} className="space-y-3">
        {(cell) => ribbons.map((row) => (
          <div key={row.label} role="presentation">
            <p aria-hidden="true" className="mb-1 text-xs text-muted-foreground">{row.label}</p>
            {row.segments ? (
              <div role="presentation" className="flex h-11 gap-[2px]">
                {row.segments.map((segment, index) => (
                  <span
                    key={segment.start}
                    {...cell(row.base + index, describe(row.base + index))}
                    className={`min-w-0 rounded-[3px] ${segment.cat === null ? "border border-dashed border-muted-foreground/50" : ""} ${active === row.base + index ? "outline-2 outline-foreground" : ""}`}
                    style={{ flex: `${segment.end - segment.start} 1 0%`, background: segment.cat === null ? undefined : categories[segment.cat].color }}
                  />
                ))}
              </div>
            ) : <p className="grid h-11 place-items-center rounded-md border border-dashed border-muted-foreground/50 text-xs text-muted-foreground">Belum cukup data</p>}
          </div>
        ))}
      </Cells>
      <div aria-hidden="true" className="mt-1.5 flex justify-between text-[11px] tabular-nums text-muted-foreground">{["00", "06", "12", "18", "24"].map((hour) => <span key={hour}>{hour}</span>)}</div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">{used.map((cat) => <span key={cat} className="inline-flex items-center gap-1.5"><Dot color={categories[cat].color} />{categories[cat].name}</span>)}</div>
    </div>
  );
}
