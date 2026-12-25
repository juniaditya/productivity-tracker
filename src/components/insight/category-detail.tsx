"use client";

import { Clock3, Loader2, Minus, RotateCw, Trophy, TrendingDown, TrendingUp, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Cells, Dot, Ring } from "@/components/insight/chart-parts";
import { bucketTitle, showLabel } from "@/components/insight/composition";
import type { InsightCategory } from "@/components/insight/insight-view";
import { formatHours, minuteLabel } from "@/lib/format";
import { type InsightBlock, type Period, type Range, bucketsFor, categoryTotals, focusFor, inRange, lastWeeks, longestSession, recordedDays, titleTotals, usualHour } from "@/lib/insight";
import { createClient } from "@/lib/supabase/client";
import { readPages } from "@/lib/supabase/read-pages";

type TitleState = { status: "loading" | "error" } | { status: "ready"; titles: ReturnType<typeof titleTotals> };

export function CategoryDetail({ cat, period, range, previous, today, blocks, categories, classes, onClose }: {
  cat: number;
  period: Period;
  range: Range;
  previous: Range;
  today: string;
  blocks: InsightBlock[];
  categories: InsightCategory[];
  classes: InsightCategory["classification"][];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [titles, setTitles] = useState<TitleState>({ status: "loading" });
  const category = categories[cat];
  const end = range.end < today ? range.end : today;

  useEffect(() => { dialog.current?.showModal(); }, []);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    readPages<{ title: string | null; start_minute: number; end_minute: number }>((from, to) =>
      supabase
        .from("time_blocks")
        .select("title,start_minute,end_minute")
        .eq("category_id", category.id)
        .gte("activity_date", range.start)
        .lte("activity_date", end)
        .order("activity_date")
        .order("start_minute")
        .order("id")
        .range(from, to),
    ).then(
      (rows) => { if (!cancelled) setTitles({ status: "ready", titles: titleTotals(rows, category.name) }); },
      () => { if (!cancelled) setTitles({ status: "error" }); },
    );
    return () => { cancelled = true; };
  }, [category.id, category.name, range.start, end, attempt]);

  const data = useMemo(() => {
    const inside = inRange(blocks, range);
    const own = inside.filter((block) => block.cat === cat);
    const before = inRange(blocks, previous);
    const total = categoryTotals(own).get(cat) ?? 0;
    const bars = bucketsFor(period, range).map((bucket) => ({ bucket, minutes: categoryTotals(inRange(own, bucket)).get(cat) ?? 0 }));
    return {
      total,
      delta: recordedDays(before) >= 3 ? total - (categoryTotals(before).get(cat) ?? 0) : null,
      bars,
      highest: Math.max(1, ...bars.map((bar) => bar.minutes)),
      usual: usualHour(own),
      longest: longestSession(own),
      focus: classes[cat] === "productive" ? focusFor(inside, cat, classes) : null,
      weeks: lastWeeks(end).map((week) => ({ week, ...focusFor(inRange(blocks, week), cat, classes) })),
    };
  }, [blocks, classes, cat, period, range, previous, end]);

  const DeltaIcon = !data.delta ? Minus : data.delta > 0 ? TrendingUp : TrendingDown;
  const showFocus = data.focus !== null && data.focus.distracted > 0;
  const focused = data.focus ? data.focus.total - data.focus.distracted : 0;
  const focusPercent = data.focus?.total ? Math.round((focused / data.focus.total) * 100) : 0;
  const highestWeek = Math.max(1, ...data.weeks.map((week) => week.total));

  return (
    <dialog
      ref={dialog}
      aria-labelledby="category-detail-title"
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
      className="m-0 mt-auto max-h-[88svh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 sm:m-auto sm:max-w-xl sm:rounded-2xl"
    >
      <div className="space-y-6 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="category-detail-title" className="flex items-center gap-2 text-sm font-medium"><Dot color={category.color} />{category.name}</h2>
            <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{formatHours(data.total)}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><DeltaIcon className="size-4" aria-hidden="true" />{data.delta === null ? "–" : `${data.delta > 0 ? "+" : ""}${formatHours(data.delta)}`} vs sebelumnya</p>
          </div>
          <button type="button" aria-label="Tutup" onClick={() => dialog.current?.close()} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"><X className="size-5" aria-hidden="true" /></button>
        </div>

        <div>
          <p className="mb-2 min-h-4 text-xs font-medium">{active === null ? "" : `${bucketTitle(data.bars[active].bucket)}: ${formatHours(data.bars[active].minutes)}`}</p>
          <Cells label={`Jam ${category.name}`} count={data.bars.length} active={active} onActive={setActive} className="flex h-32 gap-0.5 sm:gap-1">
            {(cell) => data.bars.map((bar, index) => (
              <div key={bar.bucket.start} {...cell(index, `${bucketTitle(bar.bucket)}: ${formatHours(bar.minutes)}`)} className={`flex min-w-0 flex-1 flex-col rounded-sm ${active === index ? "bg-muted" : ""}`}>
                <div className="mx-auto flex w-full max-w-7 flex-1 items-end border-b border-border"><span className="w-full rounded-t-[3px]" style={{ height: `${(bar.minutes / data.highest) * 100}%`, background: category.color }} /></div>
                <span aria-hidden="true" className="mt-1 flex h-4 justify-center whitespace-nowrap text-[11px] text-muted-foreground">{showLabel(index, data.bars.length) ? bar.bucket.label : ""}</span>
              </div>
            ))}
          </Cells>
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <span className="inline-flex items-center gap-2"><Clock3 className="size-5 text-muted-foreground" aria-hidden="true" /><span className="sr-only">Jam biasa</span>{minuteLabel(data.usual)}–{minuteLabel(data.usual + 120)}</span>
          <span className="inline-flex items-center gap-2"><Trophy className="size-5 text-muted-foreground" aria-hidden="true" />Sesi terlama {formatHours(data.longest)}</span>
        </div>

        {titles.status === "loading" ? <p className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Memuat judul</p> : null}
        {titles.status === "error" ? <button type="button" onClick={() => { setTitles({ status: "loading" }); setAttempt((value) => value + 1); }} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted"><RotateCw className="size-4" aria-hidden="true" />Judul gagal dimuat, coba lagi</button> : null}
        {titles.status === "ready" && titles.titles.length ? (
          <ul aria-label="Rincian judul" className="space-y-2.5">
            {titles.titles.map((item) => (
              <li key={item.title} className="flex items-center gap-3 text-sm">
                <span className="w-28 truncate sm:w-40" title={item.title}>{item.title}</span>
                <span aria-hidden="true" className="h-2.5 flex-1 rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${(item.minutes / Math.max(...titles.titles.map((title) => title.minutes))) * 100}%`, background: category.color }} /></span>
                <span className="w-14 text-right tabular-nums text-muted-foreground">{formatHours(item.minutes)}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {showFocus && data.focus ? (
          <section aria-label="Gangguan fokus" className="flex flex-wrap items-center gap-6 border-t border-border pt-5">
            <Ring size={104} percent={focusPercent} color={category.color} rest="var(--chart-distraction)" label={`${focusPercent} persen fokus`}><p className="text-xl font-semibold tabular-nums">{focusPercent}%</p></Ring>
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2"><Dot color={category.color} />Fokus <span className="tabular-nums text-muted-foreground">{formatHours(focused)}</span></p>
              <p className="flex items-center gap-2"><Dot color="var(--chart-distraction)" />Terganggu <span className="tabular-nums text-muted-foreground">{formatHours(data.focus.distracted)}</span></p>
            </div>
            <div role="img" aria-label={`Delapan minggu terakhir: ${data.weeks.map((week) => `${formatHours(week.total - week.distracted)} fokus dan ${formatHours(week.distracted)} terganggu`).join("; ")}`} className="flex h-24 min-w-48 flex-1 items-end gap-1.5">
              {data.weeks.map((week) => (
                <span key={week.week.start} title={`${bucketTitle(week.week)}: fokus ${formatHours(week.total - week.distracted)}, terganggu ${formatHours(week.distracted)}`} className="flex h-full max-w-6 flex-1 flex-col justify-end gap-[2px]">
                  {week.distracted ? <span className="rounded-t-[3px]" style={{ height: `${(week.distracted / highestWeek) * 95}%`, background: "var(--chart-distraction)" }} /> : null}
                  <span style={{ height: `${((week.total - week.distracted) / highestWeek) * 95}%`, background: category.color }} />
                </span>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </dialog>
  );
}
