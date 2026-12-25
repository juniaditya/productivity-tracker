"use client";

import { CalendarCheck2, ChevronLeft, ChevronRight, Minus, Plus, Target, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CategoryDetail } from "@/components/insight/category-detail";
import { Card, Ring, Toggle, dateLabel } from "@/components/insight/chart-parts";
import { Composition } from "@/components/insight/composition";
import { RewardCard } from "@/components/insight/reward-card";
import { TimePattern } from "@/components/insight/time-pattern";
import { YearMap } from "@/components/insight/year-map";
import { shiftDateKey } from "@/lib/date";
import { formatHours } from "@/lib/format";
import { type InsightBlock, type Period, type Range, monthRangeOf, presetRange, previousRange, summarize, targetOn } from "@/lib/insight";
import type { Category, DailyTarget } from "@/lib/types";

export type InsightCategory = Pick<Category, "id" | "name" | "color" | "classification">;

type Props = {
  today: string;
  minDate: string;
  categories: InsightCategory[];
  blocks: InsightBlock[];
  targets: DailyTarget[];
  rewards: boolean;
  unlocked: string[];
};

const periods: Array<{ value: Period; label: string }> = [
  { value: "week", label: "Minggu" },
  { value: "month", label: "Bulan" },
  { value: "year", label: "Tahun" },
  { value: "custom", label: "Custom" },
];
const STORAGE_KEY = "focus-ledger:insight-custom";

function rangeError(range: Range, minDate: string, today: string) {
  if (!range.start || !range.end) return "Isi kedua tanggal.";
  if (range.end < range.start) return "Tanggal selesai sebelum mulai.";
  if (range.start < minDate) return `Paling awal ${dateLabel(minDate, { day: "numeric", month: "short", year: "numeric" })}.`;
  if (range.end > today) return "Paling akhir hari ini.";
  return null;
}

function readSavedRange(minDate: string, today: string): Range {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Range | null;
    if (saved && typeof saved.start === "string" && typeof saved.end === "string" && !rangeError(saved, minDate, today)) return { start: saved.start, end: saved.end };
  } catch {
    // Unreadable storage only loses the remembered dates.
  }
  return { start: monthRangeOf(today, -3).start, end: today };
}

function rangeLabel(period: Period, range: Range) {
  if (period === "year") return range.start.slice(0, 4);
  if (period === "month") return dateLabel(range.start, { month: "long", year: "numeric" });
  return `${dateLabel(range.start)} – ${dateLabel(range.end, { day: "numeric", month: "short", year: "numeric" })}`;
}

export function InsightView({ today, minDate, categories, blocks, targets, rewards, unlocked }: Props) {
  const [period, setPeriod] = useState<Period>("month");
  const [anchor, setAnchor] = useState(today);
  const [custom, setCustom] = useState<Range>({ start: today, end: today });
  const [draft, setDraft] = useState<Range>(custom);
  const [openCategory, setOpenCategory] = useState<number | null>(null);

  const classes = useMemo(() => categories.map((category) => category.classification), [categories]);
  const range = useMemo(() => (period === "custom" ? custom : presetRange(period, anchor)), [period, anchor, custom]);
  const previous = useMemo(() => previousRange(period, range, today), [period, range, today]);
  const score = useMemo(() => summarize(blocks, classes, range, today), [blocks, classes, range, today]);
  const before = useMemo(() => summarize(blocks, classes, previous, today), [blocks, classes, previous, today]);
  const delta = score.percent !== null && before.percent !== null && before.recorded >= 3 ? score.percent - before.percent : null;
  // A past period keeps the target it had then.
  const target = targetOn(targets, range.end < today ? range.end : today);
  const draftError = period === "custom" ? rangeError(draft, minDate, today) : null;

  function changePeriod(next: Period) {
    setPeriod(next);
    setAnchor(today);
    if (next === "custom") {
      const saved = readSavedRange(minDate, today);
      setCustom(saved);
      setDraft(saved);
    }
  }

  function changeDraft(next: Range) {
    setDraft(next);
    if (rangeError(next, minDate, today)) return;
    setCustom(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The range still applies for this visit.
    }
  }

  if (!blocks.length) {
    return (
      <div className="grid min-h-[80svh] place-items-center px-4 text-center">
        <div>
          <h1 className="sr-only">Insight</h1>
          <div aria-hidden="true" className="mx-auto grid w-56 grid-cols-8 gap-1.5">
            {Array.from({ length: 32 }, (_, index) => <span key={index} className="aspect-square rounded-[4px] border border-dashed border-muted-foreground/50" />)}
          </div>
          <p className="mt-5 font-medium">Belum ada catatan</p>
          <Link href="/timeline" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"><Plus className="size-4" aria-hidden="true" /> Catat</Link>
        </div>
      </div>
    );
  }

  const DeltaIcon = !delta ? Minus : delta > 0 ? TrendingUp : TrendingDown;
  const arrow = "grid size-11 place-items-center rounded-lg border border-border hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40";
  const dateInput = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <h1 className="sr-only">Insight</h1>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <Toggle full label="Periode" options={periods} value={period} onChange={changePeriod} />
        {period === "custom" ? (
          <div>
            <div className="flex items-center gap-2">
              <label className="min-w-0 flex-1 sm:flex-none"><span className="sr-only">Dari</span><input type="date" value={draft.start} min={minDate} max={today} aria-invalid={Boolean(draftError)} aria-describedby="custom-error" onChange={(event) => changeDraft({ ...draft, start: event.target.value })} className={dateInput} /></label>
              <span aria-hidden="true" className="text-muted-foreground">–</span>
              <label className="min-w-0 flex-1 sm:flex-none"><span className="sr-only">Sampai</span><input type="date" value={draft.end} min={minDate} max={today} aria-invalid={Boolean(draftError)} aria-describedby="custom-error" onChange={(event) => changeDraft({ ...draft, end: event.target.value })} className={dateInput} /></label>
            </div>
            <p id="custom-error" aria-live="polite" className={draftError ? "mt-1.5 text-sm text-rose-700 dark:text-rose-300" : "sr-only"}>{draftError}</p>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <button type="button" aria-label="Periode sebelumnya" disabled={range.start <= minDate} onClick={() => setAnchor(shiftDateKey(range.start, -1))} className={arrow}><ChevronLeft className="size-5" aria-hidden="true" /></button>
            <span aria-live="polite" className="min-w-40 text-center text-sm font-semibold">{rangeLabel(period, range)}</span>
            <button type="button" aria-label="Periode berikutnya" disabled={range.end >= today} onClick={() => setAnchor(shiftDateKey(range.end, 1))} className={arrow}><ChevronRight className="size-5" aria-hidden="true" /></button>
          </div>
        )}
      </div>

      <Card label="Skor produktif">
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-10">
          <Ring size={168} percent={score.percent ?? 0} dashed={score.sparse} label={score.percent === null ? "Belum ada skor" : `${score.percent} persen produktif${score.sparse ? ", data belum lengkap" : ""}`}>
            {score.percent === null ? <p className="px-6 text-sm text-muted-foreground">{score.recorded ? "Hanya istirahat" : "Belum dicatat"}</p> : <><p className="text-4xl font-semibold tabular-nums tracking-tight">{score.percent}%</p><p className="text-xs text-muted-foreground">produktif</p></>}
          </Ring>
          <div className="grid w-full gap-5">
            <div className="flex items-center gap-3">
              <Target className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="flex-1">
                <div className="flex items-baseline justify-between gap-3"><p className="text-xl font-semibold tabular-nums sm:text-2xl">{formatHours(score.average)}<span className="text-sm font-normal text-muted-foreground">/hari</span></p><p className="text-xs text-muted-foreground">target {formatHours(target)}</p></div>
                <div aria-hidden="true" className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${Math.min(100, (score.average / target) * 100)}%`, background: "var(--chart-productive)" }} /></div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
              <div className="flex items-center gap-3"><DeltaIcon className="size-6 text-muted-foreground" aria-hidden="true" /><div><p className="text-xl font-semibold tabular-nums">{delta === null ? "–" : `${delta > 0 ? "+" : ""}${delta} poin`}</p><p className="text-xs text-muted-foreground">vs sebelumnya</p></div></div>
              <div className="flex items-center gap-3"><CalendarCheck2 className="size-6 text-muted-foreground" aria-hidden="true" /><div><p className="text-xl font-semibold tabular-nums">{score.recorded}/{score.elapsed}</p><p className="text-xs text-muted-foreground">hari tercatat</p></div></div>
              {score.sparse ? <span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-300">Data belum lengkap</span> : null}
            </div>
          </div>
        </div>
      </Card>

      <Composition key={`c-${range.start}-${range.end}`} period={period} range={range} today={today} blocks={blocks} categories={categories} classes={classes} onOpen={setOpenCategory} />
      <YearMap key={`y-${range.end}`} range={range} today={today} blocks={blocks} classes={classes} />
      <div className={`grid gap-4 ${rewards ? "xl:grid-cols-2" : ""}`}>
        <TimePattern key={`t-${range.start}-${range.end}`} period={period} range={range} today={today} blocks={blocks} categories={categories} classes={classes} />
        {rewards ? <RewardCard blocks={blocks} classes={classes} today={today} targets={targets} unlocked={unlocked} /> : null}
      </div>

      {openCategory !== null ? <CategoryDetail key={openCategory} cat={openCategory} period={period} range={range} previous={previous} today={today} blocks={blocks} categories={categories} classes={classes} onClose={() => setOpenCategory(null)} /> : null}
    </div>
  );
}
